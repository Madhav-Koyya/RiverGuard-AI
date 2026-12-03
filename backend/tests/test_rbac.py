import os
import sys
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.main import app


def _login(client: TestClient, user_id: str) -> dict:
    r = client.post("/api/auth/session", json={"user_id": user_id})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_satellite_observation_rbac():
    with TestClient(app) as client:
        # Unauthenticated write -> 401
        r_unauth = client.post(
            "/api/environment/satellite",
            json={
                "region_name": "Unauth Test",
                "chlorophyll_index": 10.0,
                "turbidity_index": 5.0,
                "surface_temp_c": 20.0,
                "plume_detected": False,
            },
        )
        assert r_unauth.status_code == 401

        # TEST 1: Public Viewer -> read-only, 403 on all writes (even with forged X-Role header)
        viewer_headers = _login(client, "viewer-1")
        forged_headers = {**viewer_headers, "X-Role": "Administrator"}

        r_list = client.get("/api/environment/satellite", headers=viewer_headers)
        assert r_list.status_code == 200
        assert len(r_list.json()) >= 2

        r_search = client.get("/api/environment/satellite?search=Pinecrest", headers=viewer_headers)
        assert r_search.status_code == 200
        assert any("Pinecrest" in row["region_name"] for row in r_search.json())

        assert (
            client.post(
                "/api/environment/satellite",
                json={
                    "region_name": "Public Tamper Attempt",
                    "chlorophyll_index": 50.0,
                    "turbidity_index": 90.0,
                    "surface_temp_c": 25.0,
                    "plume_detected": True,
                },
                headers=forged_headers,
            ).status_code
            == 403
        )
        assert (
            client.patch(
                "/api/environment/satellite/SAT-001",
                json={"plume_detected": True, "region_name": "Hacked"},
                headers=forged_headers,
            ).status_code
            == 403
        )
        assert client.delete("/api/environment/satellite/SAT-001", headers=forged_headers).status_code == 403
        assert client.post("/api/environment/rainfall", json={"rainfall_mm_hr": 50.0}, headers=forged_headers).status_code == 403

        # TEST 2: Satellite Team -> can add & edit own team's observations, cannot edit other team or delete
        alpha_headers = _login(client, "sat-alpha")
        r_create = client.post(
            "/api/environment/satellite",
            json={
                "region_name": "Alpha Team Sector",
                "chlorophyll_index": 18.2,
                "turbidity_index": 29.5,
                "surface_temp_c": 21.4,
                "plume_detected": True,
                "plume_details": "Moderate suspended sediment plume",
                "status": "Under Review",
            },
            headers=alpha_headers,
        )
        assert r_create.status_code == 200
        alpha_obs_id = r_create.json()["id"]
        assert r_create.json()["created_by_team"] == "sat-alpha"

        # Alpha can update its own record
        r_edit_own = client.patch(
            f"/api/environment/satellite/{alpha_obs_id}",
            json={"status": "Verified", "plume_details": "Confirmed optical signature"},
            headers=alpha_headers,
        )
        assert r_edit_own.status_code == 200
        assert r_edit_own.json()["status"] == "Verified"

        # Beta creates its own record; Alpha CANNOT edit Beta team's record
        beta_headers = _login(client, "sat-beta")
        r_beta = client.post(
            "/api/environment/satellite",
            json={
                "region_name": "Beta Team Sector",
                "chlorophyll_index": 15.0,
                "turbidity_index": 12.0,
                "surface_temp_c": 20.5,
                "plume_detected": False,
            },
            headers=beta_headers,
        )
        assert r_beta.status_code == 200
        beta_obs_id = r_beta.json()["id"]

        assert (
            client.patch(
                f"/api/environment/satellite/{beta_obs_id}",
                json={"status": "Flagged"},
                headers=alpha_headers,
            ).status_code
            == 403
        )
        assert (
            client.patch(
                "/api/environment/satellite/SAT-002",
                json={"status": "Flagged"},
                headers=alpha_headers,
            ).status_code
            == 403
        )

        # Alpha CANNOT delete or manage user roles
        assert client.delete(f"/api/environment/satellite/{alpha_obs_id}", headers=alpha_headers).status_code == 403
        assert client.get("/api/auth/users", headers=alpha_headers).status_code == 403

        # TEST 3: Admin -> can edit any team's record, delete records, and manage roles
        admin_headers = _login(client, "admin-1")
        r_admin_edit = client.patch(
            f"/api/environment/satellite/{alpha_obs_id}",
            json={"notes": "Reviewed by HQ Admin"},
            headers=admin_headers,
        )
        assert r_admin_edit.status_code == 200

        r_users = client.get("/api/auth/users", headers=admin_headers)
        assert r_users.status_code == 200
        assert len(r_users.json()) >= 5

        assert client.delete(f"/api/environment/satellite/{alpha_obs_id}", headers=admin_headers).json()["deleted"] is True
        assert client.delete(f"/api/environment/satellite/{beta_obs_id}", headers=admin_headers).json()["deleted"] is True
