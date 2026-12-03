import io
import os
import sys
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.main import app


def test_end_to_end_backend():
    with TestClient(app) as client:
        # 1. Health check
        r = client.get("/api/health")
        assert r.status_code == 200
        data = r.json()
        assert data["status"] == "ok"
        assert data["ml_models_ready"] is True

        # 2. Stations & Towns (Aurelia demo basin)
        r_st = client.get("/api/stations?river_id=demo-aurelia")
        assert r_st.status_code == 200
        stations = r_st.json()
        assert len(stations) == 12
        assert stations[0]["latest_reading"] is not None

        r_tw = client.get("/api/towns?river_id=demo-aurelia")
        assert r_tw.status_code == 200
        assert len(r_tw.json()) == 5

        # 3. Reset simulation for clean state
        r_reset = client.post("/api/simulation/control", json={"action": "reset", "seed": 42})
        assert r_reset.status_code == 200
        assert r_reset.json()["current_tick"] == 8

        # 4. AI Anomaly Detection (normal vs anomalous)
        r_norm = client.post(
            "/api/ai/anomaly",
            json={"dissolved_oxygen": 8.4, "turbidity": 4.5, "ph": 7.3, "temperature": 19.5, "conductivity": 260.0},
        )
        assert r_norm.status_code == 200
        assert r_norm.json()["is_anomaly"] is False

        r_anom = client.post(
            "/api/ai/anomaly",
            json={"dissolved_oxygen": 2.1, "turbidity": 140.0, "ph": 4.2, "temperature": 29.0, "conductivity": 1650.0, "station_id": "ST-03"},
        )
        assert r_anom.status_code == 200
        assert r_anom.json()["is_anomaly"] is True
        assert len(r_anom.json()["abnormal_parameters"]) >= 3

        # 5. AI Risk Classification
        r_risk = client.post(
            "/api/ai/risk",
            json={"dissolved_oxygen": 2.1, "turbidity": 140.0, "ph": 4.2, "temperature": 29.0, "conductivity": 1650.0},
        )
        assert r_risk.status_code == 200
        assert r_risk.json()["risk_level"] in ("high", "critical")

        # 6. Trigger Pollution Event + Downstream Prediction + Alert Generation
        r_evt = client.post(
            "/api/simulation/pollution-event",
            json={"origin_station_id": "ST-03", "event_type": "chemical_spill", "severity": "critical"},
        )
        assert r_evt.status_code == 200
        evt_id = r_evt.json()["id"]

        r_down = client.get("/api/ai/downstream")
        assert r_down.status_code == 200
        down = r_down.json()
        assert down["origin_station_id"] == "ST-03"
        assert len(down["affected_towns"]) > 0

        r_alerts = client.get("/api/alerts")
        assert r_alerts.status_code == 200
        alerts = r_alerts.json()
        assert len(alerts) > 0
        first_alert_id = alerts[0]["id"]

        # Authenticate as admin for protected write endpoints
        r_sess = client.post("/api/auth/session", json={"user_id": "admin-1"})
        assert r_sess.status_code == 200
        admin_headers = {"Authorization": f"Bearer {r_sess.json()['token']}"}

        # Acknowledge alert
        r_ack = client.patch(
            f"/api/alerts/{first_alert_id}",
            json={"status": "Acknowledged", "acknowledged_by": "Chief Officer"},
            headers=admin_headers,
        )
        assert r_ack.status_code == 200
        assert r_ack.json()["status"] == "Acknowledged"

        # 7. Environmental inputs (rainfall & dam release & satellite)
        r_rain = client.post("/api/environment/rainfall", json={"rainfall_mm_hr": 25.0}, headers=admin_headers)
        assert r_rain.status_code == 200
        assert r_rain.json()["rainfall_mm_hr"] == 25.0

        r_dam = client.post("/api/environment/dam-release", json={"dam_release_m3_s": 120.0}, headers=admin_headers)
        assert r_dam.status_code == 200
        assert r_dam.json()["dam_release_m3_s"] == 120.0

        r_sat = client.post(
            "/api/environment/satellite",
            json={
                "region_name": "North Weir Plume Zone",
                "chlorophyll_index": 24.5,
                "turbidity_index": 62.0,
                "surface_temp_c": 23.1,
                "plume_detected": True,
                "notes": "Test satellite pass",
            },
            headers=admin_headers,
        )
        assert r_sat.status_code == 200
        created_sat_id = r_sat.json()["id"]
        client.delete(f"/api/environment/satellite/{created_sat_id}", headers=admin_headers)

        # 8. Lab CSV Upload
        csv_content = (
            "station_id,dissolved_oxygen,turbidity,ph,temperature,conductivity\n"
            "ST-04,7.9,6.2,7.2,20.1,290.0\n"
        )
        r_csv = client.post(
            "/api/environment/lab-upload",
            files={"file": ("lab_test.csv", io.BytesIO(csv_content.encode("utf-8")), "text/csv")},
            headers=admin_headers,
        )
        assert r_csv.status_code == 200
        assert r_csv.json()["accepted_rows"] == 1

        # 9. AI Explain & PDF Report
        r_exp = client.get("/api/ai/explain")
        assert r_exp.status_code == 200
        assert r_exp.json()["has_active_incident"] is True

        r_pdf = client.get(f"/api/reports/incident-pdf?event_id={evt_id}")
        assert r_pdf.status_code == 200
        assert r_pdf.headers["content-type"] == "application/pdf"
        assert r_pdf.content.startswith(b"%PDF")

        # Reset back to clean baseline after test
        client.post("/api/simulation/control", json={"action": "reset", "seed": 42})
