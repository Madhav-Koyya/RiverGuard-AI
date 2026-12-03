from datetime import datetime, timedelta, timezone
import os
import sys
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.database import SessionLocal
from app.main import app
from app.models import SensorReading, Station, Town
from app.risk_engine import DEFAULT_THRESHOLDS, assess_town_risk, recalculate_all_town_risks


def test_town_risk_scenarios():
    with TestClient(app) as client:
        # 10. Reset simulation -> all 5 Aurelia towns must be NORMAL
        r_reset = client.post("/api/simulation/control", json={"action": "reset", "seed": 42, "river_id": "demo-aurelia"})
        assert r_reset.status_code == 200
        towns = client.get("/api/towns?river_id=demo-aurelia").json()
        assert len(towns) == 5
        for t in towns:
            assert t["risk_level"] == "normal", f"Expected normal after reset, got {t}"

        # Verify read-only GET /api/ai/downstream does NOT mutate DB town risk levels
        r_whatif = client.get("/api/ai/downstream?river_id=demo-aurelia&origin_station_id=ST-01&initial_concentration=150")
        assert r_whatif.status_code == 200
        towns_after_whatif = client.get("/api/towns?river_id=demo-aurelia").json()
        for t in towns_after_whatif:
            assert t["risk_level"] == "normal", "What-if GET /api/ai/downstream must not mutate DB!"

        # 8. Upstream town NOT affected by downstream incident (trigger at ST-06 km 45.5)
        r_evt = client.post(
            "/api/simulation/pollution-event",
            json={"origin_station_id": "ST-06", "event_type": "chemical_spill", "severity": "critical"},
        )
        assert r_evt.status_code == 200
        towns_map = {t["id"]: t for t in client.get("/api/towns?river_id=demo-aurelia").json()}
        # TWN-01 (km 24.5) and TWN-02 (km 44.0) are upstream of ST-06 (km 45.5)
        assert towns_map["TWN-01"]["risk_level"] == "normal"
        assert towns_map["TWN-02"]["risk_level"] == "normal"
        # Downstream towns should be graded (not all blindly critical)
        assert towns_map["TWN-03"]["risk_level"] in ("high", "critical")
        assert towns_map["TWN-05"]["risk_level"] in ("normal", "low", "moderate", "high")

        # Resolve event -> towns return to normal
        evt_id = r_evt.json()["id"]
        r_res = client.post(f"/api/simulation/events/{evt_id}/resolve")
        assert r_res.status_code == 200
        for t in client.get("/api/towns?river_id=demo-aurelia").json():
            assert t["risk_level"] == "normal"

        # Direct unit checks on assess_town_risk for scenarios 1-7
        db = SessionLocal()
        try:
            stations = db.query(Station).order_by(Station.downstream_order).all()
            town_riverview = db.query(Town).filter(Town.id == "TWN-01").first()  # gov station ST-03

            # 2. Minor anomaly (anomaly_detected=True, risk_level="low") -> Town risk = "low"
            minor_reading = SensorReading(
                station_id="ST-03",
                dissolved_oxygen=7.8,
                turbidity=13.5,
                ph=7.4,
                temperature=20.0,
                conductivity=310.0,
                source="sensor_sim",
                anomaly_detected=True,
                anomaly_score=0.58,
                risk_level="low",
                simulation_tick=99,
            )
            db.add(minor_reading)
            db.commit()
            res_minor = assess_town_risk(db, town_riverview, stations, [], 2.0, 45.0, DEFAULT_THRESHOLDS)
            assert res_minor["risk_level"] == "low"

            # 3. Moderate pollution risk -> Town risk = "moderate"
            mod_reading = SensorReading(
                station_id="ST-03",
                dissolved_oxygen=6.0,
                turbidity=24.0,
                ph=7.9,
                temperature=22.0,
                conductivity=520.0,
                source="sensor_sim",
                anomaly_detected=True,
                anomaly_score=0.68,
                risk_level="moderate",
                simulation_tick=100,
            )
            db.add(mod_reading)
            db.commit()
            res_mod = assess_town_risk(db, town_riverview, stations, [], 2.0, 45.0, DEFAULT_THRESHOLDS)
            assert res_mod["risk_level"] == "moderate"

            # 4. High-risk downstream town -> Town risk = "high"
            high_reading = SensorReading(
                station_id="ST-03",
                dissolved_oxygen=4.1,
                turbidity=60.0,
                ph=5.8,
                temperature=25.0,
                conductivity=880.0,
                source="sensor_sim",
                anomaly_detected=True,
                anomaly_score=0.78,
                risk_level="high",
                simulation_tick=101,
            )
            db.add(high_reading)
            db.commit()
            res_high = assess_town_risk(db, town_riverview, stations, [], 2.0, 45.0, DEFAULT_THRESHOLDS)
            assert res_high["risk_level"] == "high"

            # 5. Genuinely critical town -> Town risk = "critical"
            crit_reading = SensorReading(
                station_id="ST-03",
                dissolved_oxygen=1.9,
                turbidity=145.0,
                ph=4.1,
                temperature=29.0,
                conductivity=1620.0,
                source="sensor_sim",
                anomaly_detected=True,
                anomaly_score=0.91,
                risk_level="critical",
                simulation_tick=102,
            )
            db.add(crit_reading)
            db.commit()
            res_crit = assess_town_risk(db, town_riverview, stations, [], 2.0, 45.0, DEFAULT_THRESHOLDS)
            assert res_crit["risk_level"] == "critical"

            # 7. Stale readings (> 6 hours old) -> Town risk = "unknown", data_status = "stale"
            stale_ts = datetime.now(timezone.utc) - timedelta(hours=10)
            res_stale = assess_town_risk(
                db,
                town_riverview,
                stations,
                [],
                2.0,
                45.0,
                DEFAULT_THRESHOLDS,
                now=datetime.now(timezone.utc) + timedelta(hours=10),
            )
            assert res_stale["risk_level"] == "unknown"
            assert res_stale["data_status"] == "stale"

            # 6. Missing sensor data -> Town risk = "unknown", data_status = "missing"
            db.query(SensorReading).filter(SensorReading.station_id == "ST-03").delete()
            db.commit()
            res_missing = assess_town_risk(db, town_riverview, stations, [], 2.0, 45.0, DEFAULT_THRESHOLDS)
            assert res_missing["risk_level"] == "unknown"
            assert res_missing["data_status"] == "missing"
        finally:
            db.close()

        # Reset back to clean baseline
        client.post("/api/simulation/control", json={"action": "reset", "seed": 42})

        # Verify station coordinates, unique IDs, and river filtering
        st_demo = client.get("/api/stations?river_id=demo-aurelia").json()
        assert len(st_demo) == 12
        ids = {s["id"] for s in st_demo}
        coords = {(s["latitude"], s["longitude"]) for s in st_demo}
        assert len(ids) == 12
        assert len(coords) == 12
        for s in st_demo:
            assert s["river_id"] == "demo-aurelia"
            assert s["river_name"] == "Aurelia River (Simulated Demo)"
            assert -90 <= s["latitude"] <= 90 and -180 <= s["longitude"] <= 180
            assert not (s["latitude"] == 0 and s["longitude"] == 0)

        st_ganga = client.get("/api/stations?river_id=ganga").json()
        assert len(st_ganga) == 8
        for s in st_ganga:
            assert s["river_id"] == "ganga"
            assert s["is_demo"] is True
