import os
import sys
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.database import SessionLocal
from app.main import app
from app.simulation import initialize_demo_data

EXPECTED_RIVERS = {
    "demo-aurelia": (12, 5),
    "ganga": (8, 4),
    "yamuna": (8, 4),
    "godavari": (8, 4),
    "krishna": (8, 4),
    "cauvery": (8, 4),
    "brahmaputra": (8, 4),
    "narmada": (8, 4),
    "mahanadi": (8, 4),
}


def test_all_nine_rivers_isolated_and_simulatable():
    with TestClient(app) as client:
        # Verify idempotency of initialize_demo_data
        db = SessionLocal()
        try:
            initialize_demo_data(db)
        finally:
            db.close()

        for river_id, (exp_stations, exp_towns) in EXPECTED_RIVERS.items():
            # 1-4. Stations, towns, readings, and simulation state load cleanly per river
            stations = client.get(f"/api/stations?river_id={river_id}").json()
            towns = client.get(f"/api/towns?river_id={river_id}").json()
            readings = client.get(f"/api/readings/latest?river_id={river_id}").json()
            sim_state = client.get(f"/api/simulation/state?river_id={river_id}").json()

            assert len(stations) == exp_stations, f"{river_id} station count mismatch"
            assert len(towns) == exp_towns, f"{river_id} town count mismatch"
            assert len(readings) == exp_stations, f"{river_id} latest readings mismatch"
            assert sim_state["river_id"] == river_id

            # Ensure clean reset before testing event
            r_rst = client.post("/api/simulation/control", json={"action": "reset", "seed": 42, "river_id": river_id})
            assert r_rst.status_code == 200
            assert r_rst.json()["current_tick"] == 8

            # 5-9. Trigger pollution event at 2nd station of this river
            origin_st = stations[1]["id"]
            r_evt = client.post(
                "/api/simulation/pollution-event",
                json={"origin_station_id": origin_st, "event_type": "chemical_spill", "severity": "critical"},
            )
            assert r_evt.status_code == 200
            assert r_evt.json()["river_id"] == river_id

            # Check sensor reading & AI anomaly/risk updated at origin station
            st_after = client.get(f"/api/stations?river_id={river_id}").json()
            origin_after = next(s for s in st_after if s["id"] == origin_st)
            assert origin_after["latest_reading"]["anomaly_detected"] is True
            assert origin_after["latest_reading"]["risk_level"] in ("high", "critical")

            # Check downstream prediction scoped to this river
            r_down = client.get(f"/api/ai/downstream?river_id={river_id}")
            assert r_down.status_code == 200
            down = r_down.json()
            assert down["origin_station_id"] == origin_st
            assert len(down["affected_towns"]) >= 1

            # Check alerts generated for this river ONLY
            river_alerts = client.get(f"/api/alerts?river_id={river_id}").json()
            assert len(river_alerts) >= 1
            for a in river_alerts:
                assert a["river_id"] == river_id

            # Verify another river (Aurelia when testing Ganga, or Ganga when testing Aurelia) is NOT polluted!
            other_river = "ganga" if river_id != "ganga" else "demo-aurelia"
            other_events = client.get(f"/api/simulation/events?river_id={other_river}").json()
            assert all(not e["active"] for e in other_events), f"{other_river} leaked active events from {river_id}"

            # Step +1h on this river (8 -> 9 on trigger, 9 -> 10 on step)
            r_step = client.post("/api/simulation/control", json={"action": "step", "river_id": river_id})
            assert r_step.status_code == 200
            assert r_step.json()["current_tick"] == 10

            # 10. Reset this river back to clean baseline
            r_rst2 = client.post("/api/simulation/control", json={"action": "reset", "seed": 42, "river_id": river_id})
            assert r_rst2.status_code == 200
            assert r_rst2.json()["current_tick"] == 8
            assert client.get(f"/api/alerts?river_id={river_id}").json() == []
            for t in client.get(f"/api/towns?river_id={river_id}").json():
                assert t["risk_level"] == "normal"
