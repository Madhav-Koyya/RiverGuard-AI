from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import math
from typing import Dict, List, Optional, Tuple
from sqlalchemy.orm import Session

from .models import PollutionEvent, SensorReading, SimulationState, Station, Town


RISK_ORDER = {
    "unknown": -1,
    "normal": 0,
    "low": 1,
    "moderate": 2,
    "high": 3,
    "critical": 4,
}


@dataclass
class RiskThresholds:
    stale_reading_hours: float = 6.0
    critical_concentration: float = 75.0
    high_concentration: float = 45.0
    moderate_concentration: float = 20.0
    low_concentration: float = 8.0
    base_dilution_per_km: float = 0.028


DEFAULT_THRESHOLDS = RiskThresholds()


def compute_flow_velocity_m_s(rainfall_mm_hr: float, dam_release_m3_s: float) -> float:
    """
    Physically interpretable simplified velocity formula (m/s):
    Base velocity 0.50 m/s + contribution from dam release + rainfall runoff.
    """
    dam_factor = (dam_release_m3_s / 45.0) * 0.35
    rain_factor = min(rainfall_mm_hr * 0.012, 0.85)
    return round(max(0.35, min(2.8, 0.50 + dam_factor + rain_factor)), 3)


def concentration_to_risk(
    concentration: float,
    thresholds: RiskThresholds = DEFAULT_THRESHOLDS,
) -> str:
    if concentration >= thresholds.critical_concentration:
        return "critical"
    if concentration >= thresholds.high_concentration:
        return "high"
    if concentration >= thresholds.moderate_concentration:
        return "moderate"
    if concentration >= thresholds.low_concentration:
        return "low"
    return "normal"


def _compute_dilution_coeff(
    rainfall_mm_hr: float,
    dam_release_m3_s: float,
    thresholds: RiskThresholds = DEFAULT_THRESHOLDS,
    river_span_km: float = 110.0,
) -> float:
    # Normalize longitudinal decay to the river's total monitored span (~3.0 half-lives over full length)
    span = max(river_span_km, 100.0)
    base_k = 3.0 / span
    return (
        base_k
        + min(rainfall_mm_hr * 0.00015, 0.006) * (110.0 / span)
        + max(0.0, (dam_release_m3_s - 45.0) * 0.00005) * (110.0 / span)
    )


def _find_governing_station(town: Town, stations: List[Station]) -> Optional[Station]:
    """
    Finds the nearest upstream (or co-located) monitoring station for a town.
    Falls back to the closest station if no upstream station exists.
    """
    upstream = [s for s in stations if s.river_km <= town.river_km]
    if upstream:
        return max(upstream, key=lambda s: s.river_km)
    if stations:
        return min(stations, key=lambda s: abs(s.river_km - town.river_km))
    return None


def assess_town_risk(
    db: Session,
    town: Town,
    stations: List[Station],
    active_events: List[PollutionEvent],
    rainfall_mm_hr: float,
    dam_release_m3_s: float,
    thresholds: RiskThresholds = DEFAULT_THRESHOLDS,
    now: Optional[datetime] = None,
) -> Dict:
    """
    Evidence-based per-town risk assessment.
    Evaluates:
      1. Governing station data availability & freshness (missing / stale -> UNKNOWN).
      2. Active upstream pollution events (downstream propagation along river_km).
      3. Governing station's latest AI anomaly & risk classification.
    """
    now = now or datetime.now(timezone.utc)
    gov_station = _find_governing_station(town, stations)

    if not gov_station:
        return {
            "risk_level": "unknown",
            "risk_reason": "No monitoring stations configured upstream of this town.",
            "data_status": "missing",
            "governing_station_id": None,
            "last_reading_at": None,
        }

    latest_reading = (
        db.query(SensorReading)
        .filter(SensorReading.station_id == gov_station.id)
        .order_by(SensorReading.id.desc())
        .first()
    )

    if not latest_reading:
        return {
            "risk_level": "unknown",
            "risk_reason": f"Insufficient data: no sensor readings available at {gov_station.id}.",
            "data_status": "missing",
            "governing_station_id": gov_station.id,
            "last_reading_at": None,
        }

    ts = latest_reading.timestamp
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    age_hours = (now - ts).total_seconds() / 3600.0
    data_status = "simulated_live" if latest_reading.source == "sensor_sim" else "historical"

    if age_hours > thresholds.stale_reading_hours:
        return {
            "risk_level": "unknown",
            "risk_reason": (
                f"Unreliable data: latest reading from {gov_station.id} is {age_hours:.1f}h old "
                f"(exceeds {thresholds.stale_reading_hours:.0f}h freshness limit)."
            ),
            "data_status": "stale",
            "governing_station_id": gov_station.id,
            "last_reading_at": ts,
        }

    # Evaluate active upstream pollution events (never mark upstream towns affected by downstream events)
    station_map = {s.id: s for s in stations}
    river_span = max((s.river_km for s in stations), default=110.0)
    dilution_coeff = _compute_dilution_coeff(rainfall_mm_hr, dam_release_m3_s, thresholds, river_span)
    best_event_risk = "normal"
    best_event_reason = ""

    for evt in active_events:
        origin = station_map.get(evt.origin_station_id)
        if not origin or origin.river_km > town.river_km:
            # Event is downstream of this town -> cannot affect it
            continue
        dist_km = town.river_km - origin.river_km
        conc = evt.initial_concentration * math.exp(-dilution_coeff * dist_km)
        evt_risk = concentration_to_risk(conc, thresholds)
        if RISK_ORDER[evt_risk] > RISK_ORDER[best_event_risk]:
            best_event_risk = evt_risk
            best_event_reason = (
                f"Upstream {evt.event_type.replace('_', ' ')} at {origin.id} "
                f"({dist_km:.1f} km upstream; projected peak index {conc:.1f})."
            )

    # Evaluate governing station's own reading & AI classification
    station_risk = "normal"
    station_reason = ""
    if latest_reading.risk_level in ("moderate", "high", "critical"):
        station_risk = latest_reading.risk_level
        station_reason = (
            f"Governing station {gov_station.id} reports {latest_reading.risk_level.upper()} "
            f"water-quality risk."
        )
    elif latest_reading.anomaly_detected:
        # Isolated sensor anomaly without confirmed high/critical contamination -> LOW (routine observation)
        station_risk = "low"
        station_reason = (
            f"Minor sensor anomaly at {gov_station.id} (score {latest_reading.anomaly_score:.2f}); "
            f"routine observation recommended."
        )

    # Combine upstream event projection and local station evidence
    if RISK_ORDER[best_event_risk] >= RISK_ORDER[station_risk] and best_event_risk != "normal":
        return {
            "risk_level": best_event_risk,
            "risk_reason": best_event_reason,
            "data_status": data_status,
            "governing_station_id": gov_station.id,
            "last_reading_at": ts,
        }

    if station_risk != "normal":
        return {
            "risk_level": station_risk,
            "risk_reason": station_reason,
            "data_status": data_status,
            "governing_station_id": gov_station.id,
            "last_reading_at": ts,
        }

    return {
        "risk_level": "normal",
        "risk_reason": (
            f"All upstream and local indicators at {gov_station.id} are within normal baseline limits."
        ),
        "data_status": data_status,
        "governing_station_id": gov_station.id,
        "last_reading_at": ts,
    }


def recalculate_all_town_risks(
    db: Session,
    river_id: Optional[str] = None,
    thresholds: RiskThresholds = DEFAULT_THRESHOLDS,
) -> List[Town]:
    town_query = db.query(Town)
    if river_id:
        town_query = town_query.filter(Town.river_id == river_id)
    towns = town_query.order_by(Town.river_km).all()

    river_ids = {t.river_id for t in towns}
    for rid in river_ids:
        sim_state = db.query(SimulationState).filter(SimulationState.river_id == rid).first()
        rainfall = sim_state.rainfall_mm_hr if sim_state else 2.0
        dam_release = sim_state.dam_release_m3_s if sim_state else 45.0

        river_stations = (
            db.query(Station)
            .filter(Station.river_id == rid)
            .order_by(Station.downstream_order)
            .all()
        )
        river_towns = [t for t in towns if t.river_id == rid]
        active_events = (
            db.query(PollutionEvent)
            .filter(PollutionEvent.river_id == rid, PollutionEvent.active == True)
            .all()
        )

        for town in river_towns:
            assessment = assess_town_risk(
                db=db,
                town=town,
                stations=river_stations,
                active_events=active_events,
                rainfall_mm_hr=rainfall,
                dam_release_m3_s=dam_release,
                thresholds=thresholds,
            )
            town.risk_level = assessment["risk_level"]
            town.risk_reason = assessment["risk_reason"]
            town.data_status = assessment["data_status"]
            town.governing_station_id = assessment["governing_station_id"]
            town.last_reading_at = assessment["last_reading_at"]

    db.commit()
    return towns
