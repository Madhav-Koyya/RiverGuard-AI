from datetime import datetime, timedelta, timezone
import math
import uuid
from typing import Dict, List, Optional, Tuple
import numpy as np
from sqlalchemy.orm import Session

from .models import (
    Alert,
    EnvironmentalInput,
    PollutionEvent,
    SatelliteObservation,
    SensorReading,
    SimulationState,
    Station,
    Town,
)
from .ml_engine import ml_engine
from .risk_engine import compute_flow_velocity_m_s, recalculate_all_town_risks
from .river_datasets import INDIAN_RIVER_DATASETS

# Fictional demo river basin: Aurelia River Valley (preserved intact)
DEMO_STATIONS = [
    {"id": "ST-01", "name": "Headwaters Alpine Gauge", "lat": 30.145, "lng": 78.120, "order": 1, "km": 0.0},
    {"id": "ST-02", "name": "Pinecrest Gorge Station", "lat": 30.118, "lng": 78.175, "order": 2, "km": 8.5},
    {"id": "ST-03", "name": "North Industrial Weir", "lat": 30.088, "lng": 78.230, "order": 3, "km": 18.0},
    {"id": "ST-04", "name": "Riverview Upstream", "lat": 30.058, "lng": 78.285, "order": 4, "km": 26.5},
    {"id": "ST-05", "name": "Silverbridge Crossing", "lat": 30.025, "lng": 78.342, "order": 5, "km": 36.0},
    {"id": "ST-06", "name": "Clearwater Intake Monitor", "lat": 29.992, "lng": 78.395, "order": 6, "km": 45.5},
    {"id": "ST-07", "name": "Cedar Valley Confluence", "lat": 29.958, "lng": 78.452, "order": 7, "km": 56.0},
    {"id": "ST-08", "name": "Oakridge Approach", "lat": 29.922, "lng": 78.510, "order": 8, "km": 67.5},
    {"id": "ST-09", "name": "Eastbank Agricultural Reach", "lat": 29.888, "lng": 78.568, "order": 9, "km": 78.0},
    {"id": "ST-10", "name": "Millbrook Dam Tailwater", "lat": 29.855, "lng": 78.622, "order": 10, "km": 89.0},
    {"id": "ST-11", "name": "Delta Marsh Station", "lat": 29.820, "lng": 78.680, "order": 11, "km": 99.5},
    {"id": "ST-12", "name": "Harborvale Estuary Gauge", "lat": 29.785, "lng": 78.738, "order": 12, "km": 110.0},
]

DEMO_TOWNS = [
    {
        "id": "TWN-01",
        "name": "Riverview",
        "lat": 30.068,
        "lng": 78.265,
        "intake_lat": 30.064,
        "intake_lng": 78.268,
        "km": 24.5,
        "population": 28400,
    },
    {
        "id": "TWN-02",
        "name": "Clearwater",
        "lat": 29.998,
        "lng": 78.382,
        "intake_lat": 29.994,
        "intake_lng": 78.386,
        "km": 44.0,
        "population": 64200,
    },
    {
        "id": "TWN-03",
        "name": "Oakridge",
        "lat": 29.930,
        "lng": 78.498,
        "intake_lat": 29.925,
        "intake_lng": 78.502,
        "km": 66.5,
        "population": 112000,
    },
    {
        "id": "TWN-04",
        "name": "Millbrook",
        "lat": 29.862,
        "lng": 78.610,
        "intake_lat": 29.858,
        "intake_lng": 78.614,
        "km": 88.0,
        "population": 47500,
    },
    {
        "id": "TWN-05",
        "name": "Harborvale",
        "lat": 29.798,
        "lng": 78.718,
        "intake_lat": 29.792,
        "intake_lng": 78.724,
        "km": 106.0,
        "population": 185000,
    },
]

DEFAULT_BASELINE = {"do": 8.5, "turb": 4.2, "ph": 7.35, "temp": 18.5, "cond": 240.0, "rain": 2.0, "dam": 45.0}

EVENT_PROFILES = {
    "chemical_spill": {
        "do_delta": -4.2,
        "turb_delta": 65.0,
        "ph_delta": -2.1,
        "temp_delta": 2.5,
        "cond_delta": 920.0,
        "initial_concentration": 100.0,
        "label": "Industrial Chemical Spill",
    },
    "sewage_overflow": {
        "do_delta": -5.1,
        "turb_delta": 95.0,
        "ph_delta": -0.6,
        "temp_delta": 1.8,
        "cond_delta": 480.0,
        "initial_concentration": 90.0,
        "label": "Municipal Sewage Overflow",
    },
    "agricultural_runoff": {
        "do_delta": -2.6,
        "turb_delta": 78.0,
        "ph_delta": 0.8,
        "temp_delta": 1.2,
        "cond_delta": 410.0,
        "initial_concentration": 75.0,
        "label": "Agricultural Nitrate/Sediment Runoff",
    },
    "thermal_discharge": {
        "do_delta": -3.1,
        "turb_delta": 18.0,
        "ph_delta": 0.3,
        "temp_delta": 9.8,
        "cond_delta": 220.0,
        "initial_concentration": 65.0,
        "label": "Power Plant Thermal Discharge",
    },
}

SEVERITY_MULTIPLIER = {
    "moderate": 0.6,
    "high": 1.0,
    "critical": 1.45,
}


def _river_seed_offset(river_id: str) -> int:
    return sum((i + 1) * ord(ch) for i, ch in enumerate(river_id)) % 997


def _get_river_baseline(river_id: str) -> Dict[str, float]:
    if river_id in INDIAN_RIVER_DATASETS:
        return INDIAN_RIVER_DATASETS[river_id]["baseline"]
    return DEFAULT_BASELINE


def _compute_raw_station_values(
    station: Station,
    tick: int,
    sim_state: SimulationState,
    active_events: List[PollutionEvent],
    station_map: Dict[str, Station],
    river_span_km: float,
) -> Tuple[float, float, float, float, float]:
    offset = _river_seed_offset(station.river_id)
    rng = np.random.default_rng(
        sim_state.seed * 1000 + offset * 17 + tick * 31 + station.downstream_order * 7
    )
    base = _get_river_baseline(station.river_id)

    rain_turb_boost = sim_state.rainfall_mm_hr * 0.45
    rain_do_boost = min(sim_state.rainfall_mm_hr * 0.03, 0.4)

    do = float(base["do"] - station.downstream_order * 0.06 + rain_do_boost + rng.normal(0, 0.18))
    turb = float(base["turb"] + station.downstream_order * 0.25 + rain_turb_boost + rng.normal(0, 0.65))
    ph = float(base["ph"] + rng.normal(0, 0.08))
    temp = float(base["temp"] + station.downstream_order * 0.22 + rng.normal(0, 0.35))
    cond = float(base["cond"] + station.downstream_order * 9.0 + rng.normal(0, 12.0))

    velocity_m_s = compute_flow_velocity_m_s(sim_state.rainfall_mm_hr, sim_state.dam_release_m3_s)
    velocity_km_hr = velocity_m_s * 3.6
    # Scale simulated tick hours to the river's span so multi-hundred-km rivers visibly propagate
    hours_per_tick = max(1.0, river_span_km / 110.0)
    dilution_k = 1.35 / max(river_span_km, 100.0)

    for evt in active_events:
        origin_station = station_map.get(evt.origin_station_id)
        if not origin_station or station.river_km < origin_station.river_km:
            continue

        dist_km = station.river_km - origin_station.river_km
        elapsed_hours = max(0.0, (tick - evt.started_tick) * hours_per_tick)
        travel_hours = dist_km / max(velocity_km_hr, 0.5)
        plume_width = 3.5 * hours_per_tick

        time_diff = elapsed_hours - travel_hours
        if -0.5 * hours_per_tick <= time_diff <= 4.5 * hours_per_tick:
            pulse = math.exp(-((time_diff - hours_per_tick) ** 2) / (2.6 * hours_per_tick * hours_per_tick))
            dilution = math.exp(-dilution_k * dist_km)
            sev_mult = SEVERITY_MULTIPLIER.get(evt.severity, 1.0)
            impact = pulse * dilution * sev_mult

            profile = EVENT_PROFILES.get(evt.event_type, EVENT_PROFILES["chemical_spill"])
            do += profile["do_delta"] * impact
            turb += profile["turb_delta"] * impact
            ph += profile["ph_delta"] * impact
            temp += profile["temp_delta"] * impact
            cond += profile["cond_delta"] * impact

    do = round(max(0.3, min(14.0, do)), 2)
    turb = round(max(0.5, min(350.0, turb)), 2)
    ph = round(max(2.5, min(12.0, ph)), 2)
    temp = round(max(5.0, min(42.0, temp)), 2)
    cond = round(max(50.0, min(3000.0, cond)), 1)
    return do, turb, ph, temp, cond


def _seed_river_stations_and_readings(
    db: Session,
    river_id: str,
    river_name: str,
    station_defs: List[Dict],
    town_defs: List[Dict],
    baseline: Dict[str, float],
) -> None:
    if db.query(Station).filter(Station.river_id == river_id).count() == 0:
        for s in station_defs:
            db.add(
                Station(
                    id=s["id"],
                    name=s["name"],
                    latitude=s["lat"],
                    longitude=s["lng"],
                    downstream_order=s["order"],
                    river_km=s["km"],
                    river_id=river_id,
                    river_name=river_name,
                    status="normal",
                    is_demo=True,
                )
            )
        db.commit()

    if db.query(Town).filter(Town.river_id == river_id).count() == 0:
        for t in town_defs:
            db.add(
                Town(
                    id=t["id"],
                    name=t["name"],
                    latitude=t["lat"],
                    longitude=t["lng"],
                    intake_latitude=t["intake_lat"],
                    intake_longitude=t["intake_lng"],
                    river_km=t["km"],
                    river_id=river_id,
                    river_name=river_name,
                    population=t["population"],
                    risk_level="normal",
                )
            )
        db.commit()

    sim_state = db.query(SimulationState).filter(SimulationState.river_id == river_id).first()
    if not sim_state:
        sim_state = SimulationState(
            river_id=river_id,
            is_running=False,
            current_tick=0,
            seed=42,
            rainfall_mm_hr=baseline["rain"],
            dam_release_m3_s=baseline["dam"],
            alert_threshold_risk="moderate",
        )
        db.add(sim_state)
        db.commit()
        db.refresh(sim_state)

    stations = (
        db.query(Station)
        .filter(Station.river_id == river_id)
        .order_by(Station.downstream_order)
        .all()
    )
    station_ids = [s.id for s in stations]
    existing_readings = (
        db.query(SensorReading).filter(SensorReading.station_id.in_(station_ids)).count()
        if station_ids
        else 0
    )

    if existing_readings == 0 and stations:
        station_map = {s.id: s for s in stations}
        river_span_km = max((s.river_km for s in stations), default=110.0)
        now = datetime.now(timezone.utc)

        raw_vectors: List[Tuple[float, float, float, float, float]] = []
        meta: List[Tuple[Station, int, datetime]] = []
        for tick in range(1, 9):
            ts = now - timedelta(hours=(8 - tick))
            for st in stations:
                vec = _compute_raw_station_values(st, tick, sim_state, [], station_map, river_span_km)
                raw_vectors.append(vec)
                meta.append((st, tick, ts))

        ml_results = ml_engine.evaluate_batch(raw_vectors)
        for (st, tick, ts), (do, turb, ph, temp, cond), ml_res in zip(meta, raw_vectors, ml_results):
            db.add(
                SensorReading(
                    station_id=st.id,
                    timestamp=ts,
                    dissolved_oxygen=do,
                    turbidity=turb,
                    ph=ph,
                    temperature=temp,
                    conductivity=cond,
                    source="sensor_sim",
                    anomaly_detected=ml_res["is_anomaly"],
                    anomaly_score=ml_res["anomaly_score"],
                    risk_level=ml_res["risk_level"],
                    simulation_tick=tick,
                )
            )
            if tick == 8:
                st.status = "normal" if ml_res["risk_level"] == "low" else ml_res["risk_level"]

        sim_state.current_tick = 8
        db.commit()


def initialize_demo_data(db: Session) -> None:
    # 1. Preserve Aurelia River (Simulated Demo)
    _seed_river_stations_and_readings(
        db=db,
        river_id="demo-aurelia",
        river_name="Aurelia River (Simulated Demo)",
        station_defs=DEMO_STATIONS,
        town_defs=DEMO_TOWNS,
        baseline=DEFAULT_BASELINE,
    )

    # 2. Seed all 8 Indian rivers idempotently
    for rid, rdata in INDIAN_RIVER_DATASETS.items():
        _seed_river_stations_and_readings(
            db=db,
            river_id=rid,
            river_name=f"{rdata['name']} (Simulated Demo)",
            station_defs=rdata["stations"],
            town_defs=rdata["towns"],
            baseline=rdata["baseline"],
        )

    if db.query(EnvironmentalInput).count() == 0:
        db.add(
            EnvironmentalInput(
                rainfall_mm_hr=2.0,
                dam_release_m3_s=45.0,
                base_flow_velocity_m_s=compute_flow_velocity_m_s(2.0, 45.0),
                notes="Initial baseline basin conditions (DEMO)",
            )
        )
        db.commit()

    if db.query(SatelliteObservation).count() == 0:
        now = datetime.now(timezone.utc)
        samples = [
            SatelliteObservation(
                id="SAT-001",
                observed_at=now - timedelta(hours=6),
                region_name="Upper Pinecrest Reach (km 0-30)",
                chlorophyll_index=12.4,
                turbidity_index=5.1,
                surface_temp_c=18.9,
                plume_detected=False,
                plume_details="No surface plume detected.",
                status="Verified",
                notes="Clear optical pass; normal reflectance.",
                created_by_user_id="sat-alpha",
                created_by_team="sat-alpha",
            ),
            SatelliteObservation(
                id="SAT-002",
                observed_at=now - timedelta(hours=3),
                region_name="Clearwater-Oakridge Corridor (km 35-70)",
                chlorophyll_index=16.8,
                turbidity_index=8.4,
                surface_temp_c=20.2,
                plume_detected=False,
                plume_details="Minor tributary sediment suspension.",
                status="Under Review",
                notes="Minor sediment suspension near tributary.",
                created_by_user_id="sat-beta",
                created_by_team="sat-beta",
            ),
        ]
        db.add_all(samples)
        db.commit()

    recalculate_all_town_risks(db)


def step_simulation(db: Session, river_id: str = "demo-aurelia") -> Dict:
    sim_state = db.query(SimulationState).filter(SimulationState.river_id == river_id).first()
    if not sim_state:
        raise ValueError(f"Unknown river_id for simulation: {river_id}")

    sim_state.current_tick += 1
    tick = sim_state.current_tick

    stations = (
        db.query(Station)
        .filter(Station.river_id == river_id)
        .order_by(Station.downstream_order)
        .all()
    )
    station_map = {s.id: s for s in stations}
    river_span_km = max((s.river_km for s in stations), default=110.0)
    active_events = (
        db.query(PollutionEvent)
        .filter(PollutionEvent.river_id == river_id, PollutionEvent.active == True)
        .all()
    )

    raw_vectors = [
        _compute_raw_station_values(st, tick, sim_state, active_events, station_map, river_span_km)
        for st in stations
    ]
    ml_results = ml_engine.evaluate_batch(raw_vectors)

    now = datetime.now(timezone.utc)
    for st, (do, turb, ph, temp, cond), ml_res in zip(stations, raw_vectors, ml_results):
        reading = SensorReading(
            station_id=st.id,
            timestamp=now,
            dissolved_oxygen=do,
            turbidity=turb,
            ph=ph,
            temperature=temp,
            conductivity=cond,
            source="sensor_sim",
            anomaly_detected=ml_res["is_anomaly"],
            anomaly_score=ml_res["anomaly_score"],
            risk_level=ml_res["risk_level"],
            simulation_tick=tick,
        )
        db.add(reading)
        st.status = "normal" if ml_res["risk_level"] == "low" else ml_res["risk_level"]

    db.commit()
    recalculate_all_town_risks(db, river_id=river_id)
    return {"river_id": river_id, "tick": tick, "readings_count": len(stations)}


def trigger_pollution_event(
    db: Session,
    origin_station_id: str,
    event_type: str,
    severity: str,
    description: str = "",
) -> PollutionEvent:
    origin_station = db.query(Station).filter(Station.id == origin_station_id).first()
    if not origin_station:
        raise ValueError(f"Unknown station: {origin_station_id}")

    river_id = origin_station.river_id
    sim_state = db.query(SimulationState).filter(SimulationState.river_id == river_id).first()
    profile = EVENT_PROFILES.get(event_type, EVENT_PROFILES["chemical_spill"])
    sev_mult = SEVERITY_MULTIPLIER.get(severity, 1.0)

    event_id = f"EVT-{uuid.uuid4().hex[:6].upper()}"
    event = PollutionEvent(
        id=event_id,
        river_id=river_id,
        origin_station_id=origin_station_id,
        event_type=event_type,
        severity=severity,
        initial_concentration=round(profile["initial_concentration"] * sev_mult, 1),
        started_tick=sim_state.current_tick if sim_state else 0,
        active=True,
        description=description or f"Simulated {profile['label']} originating at {origin_station_id} ({origin_station.river_name})",
    )
    db.add(event)
    db.commit()
    db.refresh(event)

    step_simulation(db, river_id=river_id)
    return event


def reset_simulation(db: Session, seed: int = 42, river_id: str = "demo-aurelia") -> None:
    stations = db.query(Station).filter(Station.river_id == river_id).all()
    station_ids = [s.id for s in stations]

    db.query(Alert).filter(Alert.river_id == river_id).delete()
    db.query(PollutionEvent).filter(PollutionEvent.river_id == river_id).delete()
    if station_ids:
        db.query(SensorReading).filter(SensorReading.station_id.in_(station_ids)).delete(synchronize_session=False)
    db.commit()

    baseline = _get_river_baseline(river_id)
    sim_state = db.query(SimulationState).filter(SimulationState.river_id == river_id).first()
    if sim_state:
        sim_state.is_running = False
        sim_state.current_tick = 0
        sim_state.seed = seed
        sim_state.rainfall_mm_hr = baseline["rain"]
        sim_state.dam_release_m3_s = baseline["dam"]

    for t in db.query(Town).filter(Town.river_id == river_id).all():
        t.risk_level = "normal"
        t.risk_reason = "Baseline monitoring normal."
    for s in stations:
        s.status = "normal"
    db.commit()

    initialize_demo_data(db)
