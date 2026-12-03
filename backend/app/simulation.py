from datetime import datetime, timedelta, timezone
import math
import uuid
from typing import Dict, List, Optional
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

# Fictional demo river basin: Aurelia River Valley (geographically consistent demo coordinates)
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


def compute_flow_velocity_m_s(rainfall_mm_hr: float, dam_release_m3_s: float) -> float:
    """
    Physically interpretable simplified velocity formula (m/s):
    Base velocity 0.70 m/s + contribution from dam release + rainfall runoff.
    """
    dam_factor = (dam_release_m3_s / 45.0) * 0.35
    rain_factor = min(rainfall_mm_hr * 0.012, 0.85)
    return round(max(0.35, min(2.8, 0.50 + dam_factor + rain_factor)), 3)


def _generate_station_reading(
    station: Station,
    tick: int,
    sim_state: SimulationState,
    active_events: List[PollutionEvent],
    station_map: Dict[str, Station],
    timestamp: Optional[datetime] = None,
) -> SensorReading:
    rng = np.random.default_rng(sim_state.seed * 1000 + tick * 31 + station.downstream_order * 7)

    # Normal baseline with subtle diurnal / spatial variation
    rain_turb_boost = sim_state.rainfall_mm_hr * 0.65
    rain_do_boost = min(sim_state.rainfall_mm_hr * 0.03, 0.4)

    do = float(8.5 - station.downstream_order * 0.05 + rain_do_boost + rng.normal(0, 0.18))
    turb = float(4.2 + station.downstream_order * 0.22 + rain_turb_boost + rng.normal(0, 0.7))
    ph = float(7.35 + rng.normal(0, 0.08))
    temp = float(18.5 + station.downstream_order * 0.25 + rng.normal(0, 0.35))
    cond = float(240.0 + station.downstream_order * 8.0 + rng.normal(0, 12.0))

    # Apply downstream propagation from any active pollution events
    # Each simulation tick represents 1.0 simulated hour
    velocity_m_s = compute_flow_velocity_m_s(sim_state.rainfall_mm_hr, sim_state.dam_release_m3_s)
    velocity_km_hr = velocity_m_s * 3.6

    for evt in active_events:
        origin_station = station_map.get(evt.origin_station_id)
        if not origin_station:
            continue
        if station.river_km < origin_station.river_km:
            continue

        dist_km = station.river_km - origin_station.river_km
        elapsed_hours = max(0, tick - evt.started_tick)
        travel_hours = dist_km / max(velocity_km_hr, 0.5)

        # Plume pulse width ~ 3.5 hours with longitudinal dispersion & dilution
        time_diff = elapsed_hours - travel_hours
        if -0.5 <= time_diff <= 4.5:
            pulse = math.exp(-((time_diff - 1.0) ** 2) / 2.6)
            dilution = math.exp(-0.011 * dist_km)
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

    anomaly_res = ml_engine.detect_anomaly(do, turb, ph, temp, cond, station.id)
    risk_res = ml_engine.classify_risk(do, turb, ph, temp, cond)

    return SensorReading(
        station_id=station.id,
        timestamp=timestamp or datetime.now(timezone.utc),
        dissolved_oxygen=do,
        turbidity=turb,
        ph=ph,
        temperature=temp,
        conductivity=cond,
        source="sensor_sim",
        anomaly_detected=anomaly_res["is_anomaly"],
        anomaly_score=anomaly_res["anomaly_score"],
        risk_level=risk_res["risk_level"],
        simulation_tick=tick,
    )


def initialize_demo_data(db: Session) -> None:
    if db.query(Station).count() == 0:
        for s in DEMO_STATIONS:
            db.add(
                Station(
                    id=s["id"],
                    name=s["name"],
                    latitude=s["lat"],
                    longitude=s["lng"],
                    downstream_order=s["order"],
                    river_km=s["km"],
                    status="normal",
                    is_demo=True,
                )
            )
        db.commit()

    if db.query(Town).count() == 0:
        for t in DEMO_TOWNS:
            db.add(
                Town(
                    id=t["id"],
                    name=t["name"],
                    latitude=t["lat"],
                    longitude=t["lng"],
                    intake_latitude=t["intake_lat"],
                    intake_longitude=t["intake_lng"],
                    river_km=t["km"],
                    population=t["population"],
                    risk_level="low",
                )
            )
        db.commit()

    sim_state = db.query(SimulationState).filter(SimulationState.id == 1).first()
    if not sim_state:
        sim_state = SimulationState(
            id=1,
            is_running=False,
            current_tick=0,
            seed=42,
            rainfall_mm_hr=2.0,
            dam_release_m3_s=45.0,
            alert_threshold_risk="moderate",
        )
        db.add(sim_state)
        db.commit()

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
                notes="Clear optical pass; normal reflectance.",
            ),
            SatelliteObservation(
                id="SAT-002",
                observed_at=now - timedelta(hours=3),
                region_name="Clearwater-Oakridge Corridor (km 35-70)",
                chlorophyll_index=16.8,
                turbidity_index=8.4,
                surface_temp_c=20.2,
                plume_detected=False,
                notes="Minor sediment suspension near tributary.",
            ),
        ]
        db.add_all(samples)
        db.commit()

    # Seed 8 historical baseline ticks if no readings exist
    if db.query(SensorReading).count() == 0:
        stations = db.query(Station).order_by(Station.downstream_order).all()
        station_map = {s.id: s for s in stations}
        now = datetime.now(timezone.utc)
        for tick in range(1, 9):
            ts = now - timedelta(hours=(8 - tick))
            for st in stations:
                reading = _generate_station_reading(st, tick, sim_state, [], station_map, timestamp=ts)
                db.add(reading)
                st.status = "normal" if reading.risk_level == "low" else reading.risk_level
        sim_state.current_tick = 8
        db.commit()


def step_simulation(db: Session) -> Dict:
    sim_state = db.query(SimulationState).filter(SimulationState.id == 1).first()
    sim_state.current_tick += 1
    tick = sim_state.current_tick

    stations = db.query(Station).order_by(Station.downstream_order).all()
    station_map = {s.id: s for s in stations}
    active_events = db.query(PollutionEvent).filter(PollutionEvent.active == True).all()

    new_readings: List[SensorReading] = []
    for st in stations:
        reading = _generate_station_reading(st, tick, sim_state, active_events, station_map)
        db.add(reading)
        st.status = "normal" if reading.risk_level == "low" else reading.risk_level
        new_readings.append(reading)

    db.commit()
    return {"tick": tick, "readings_count": len(new_readings)}


def trigger_pollution_event(
    db: Session,
    origin_station_id: str,
    event_type: str,
    severity: str,
    description: str = "",
) -> PollutionEvent:
    sim_state = db.query(SimulationState).filter(SimulationState.id == 1).first()
    profile = EVENT_PROFILES.get(event_type, EVENT_PROFILES["chemical_spill"])
    sev_mult = SEVERITY_MULTIPLIER.get(severity, 1.0)

    event_id = f"EVT-{uuid.uuid4().hex[:6].upper()}"
    event = PollutionEvent(
        id=event_id,
        origin_station_id=origin_station_id,
        event_type=event_type,
        severity=severity,
        initial_concentration=round(profile["initial_concentration"] * sev_mult, 1),
        started_tick=sim_state.current_tick,
        active=True,
        description=description or f"Simulated {profile['label']} originating at {origin_station_id}",
    )
    db.add(event)
    db.commit()
    db.refresh(event)

    # Immediately step once so the origin station reflects the event right away
    step_simulation(db)
    return event


def reset_simulation(db: Session, seed: int = 42) -> None:
    db.query(Alert).delete()
    db.query(PollutionEvent).delete()
    db.query(SensorReading).delete()
    db.commit()

    sim_state = db.query(SimulationState).filter(SimulationState.id == 1).first()
    sim_state.is_running = False
    sim_state.current_tick = 0
    sim_state.seed = seed
    sim_state.rainfall_mm_hr = 2.0
    sim_state.dam_release_m3_s = 45.0
    for t in db.query(Town).all():
        t.risk_level = "low"
    for s in db.query(Station).all():
        s.status = "normal"
    db.commit()

    initialize_demo_data(db)
