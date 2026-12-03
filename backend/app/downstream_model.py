import math
from typing import Dict, List, Optional
from sqlalchemy.orm import Session

from .models import SimulationState, Station, Town
from .risk_engine import (
    DEFAULT_THRESHOLDS,
    _compute_dilution_coeff,
    compute_flow_velocity_m_s,
    concentration_to_risk,
)


def _format_arrival_window(min_hrs: float, max_hrs: float) -> str:
    if max_hrs >= 72.0:
        return f"{min_hrs / 24.0:.1f}–{max_hrs / 24.0:.1f} days"
    return f"{min_hrs:.1f}–{max_hrs:.1f} hours"


def predict_downstream_propagation(
    db: Session,
    origin_station_id: str,
    initial_concentration: float = 100.0,
    event_id: Optional[str] = None,
    rainfall_override: Optional[float] = None,
    dam_release_override: Optional[float] = None,
) -> Dict:
    """
    Physically interpretable simplified 1D river-flow advection & exponential dilution model.
    Scoped strictly to the origin station's river_id. Read-only (does not mutate Town records).
    """
    origin_station = db.query(Station).filter(Station.id == origin_station_id).first()
    if not origin_station:
        raise ValueError(f"Unknown origin station: {origin_station_id}")

    river_id = origin_station.river_id
    sim_state = db.query(SimulationState).filter(SimulationState.river_id == river_id).first()
    rainfall = rainfall_override if rainfall_override is not None else (sim_state.rainfall_mm_hr if sim_state else 2.0)
    dam_release = dam_release_override if dam_release_override is not None else (sim_state.dam_release_m3_s if sim_state else 45.0)

    velocity_m_s = compute_flow_velocity_m_s(rainfall, dam_release)
    velocity_km_hr = round(velocity_m_s * 3.6, 2)

    stations = (
        db.query(Station)
        .filter(Station.river_id == river_id)
        .order_by(Station.downstream_order)
        .all()
    )
    river_span_km = max((s.river_km for s in stations), default=110.0)
    dilution_coeff = _compute_dilution_coeff(rainfall, dam_release, DEFAULT_THRESHOLDS, river_span_km)

    downstream_path: List[Dict] = []
    for st in stations:
        if st.river_km < origin_station.river_km:
            continue
        dist_km = round(st.river_km - origin_station.river_km, 2)
        travel_hrs = round(dist_km / max(velocity_km_hr, 0.4), 2)
        dilution_factor = math.exp(-dilution_coeff * dist_km)
        conc = round(initial_concentration * dilution_factor, 2)
        downstream_path.append(
            {
                "station_id": st.id,
                "station_name": st.name,
                "river_km": st.river_km,
                "distance_from_origin_km": dist_km,
                "estimated_arrival_hours": travel_hrs,
                "predicted_concentration": conc,
                "predicted_risk": concentration_to_risk(conc, DEFAULT_THRESHOLDS),
            }
        )

    towns = (
        db.query(Town)
        .filter(Town.river_id == river_id)
        .order_by(Town.river_km)
        .all()
    )
    affected_towns: List[Dict] = []
    for town in towns:
        if town.river_km < origin_station.river_km:
            continue
        dist_km = round(town.river_km - origin_station.river_km, 2)
        travel_hrs = dist_km / max(velocity_km_hr, 0.4)
        min_hrs = round(max(0.2, travel_hrs * 0.82), 1)
        max_hrs = round(max(0.5, travel_hrs * 1.18), 1)
        dilution_factor = round(math.exp(-dilution_coeff * dist_km), 3)
        conc = round(initial_concentration * dilution_factor, 2)
        risk = concentration_to_risk(conc, DEFAULT_THRESHOLDS)

        affected_towns.append(
            {
                "town_id": town.id,
                "town_name": town.name,
                "river_km": town.river_km,
                "distance_from_origin_km": dist_km,
                "population": town.population,
                "estimated_arrival_hours_min": min_hrs,
                "estimated_arrival_hours_max": max_hrs,
                "estimated_arrival_window": _format_arrival_window(min_hrs, max_hrs),
                "predicted_peak_concentration": conc,
                "dilution_factor": dilution_factor,
                "predicted_risk": risk,
                "exposure_confidence_note": "±18% hydraulic travel-time uncertainty (simulated estimate)",
            }
        )

    at_risk = [t for t in affected_towns if t["predicted_risk"] in ("moderate", "high", "critical")]
    if at_risk:
        first_town = at_risk[0]
        summary = (
            f"A contamination plume originating at {origin_station.name} ({origin_station.id}) on "
            f"{origin_station.river_name} is moving downstream at an estimated {velocity_km_hr:.1f} km/h ({velocity_m_s:.2f} m/s). "
            f"The downstream propagation model estimates {len(at_risk)} town(s) face elevated exposure, "
            f"with {first_town['town_name']} expected to be reached in {first_town['estimated_arrival_window']} "
            f"at a predicted peak concentration index of {first_town['predicted_peak_concentration']:.1f} "
            f"({first_town['predicted_risk'].upper()} risk)."
        )
    else:
        summary = (
            f"Under current flow ({velocity_km_hr:.1f} km/h) and dilution conditions on {origin_station.river_name}, "
            f"a release at {origin_station.name} ({origin_station.id}) is projected to dilute below "
            f"moderate risk thresholds before reaching downstream municipal intakes."
        )

    return {
        "event_id": event_id,
        "origin_station_id": origin_station.id,
        "origin_station_name": origin_station.name,
        "origin_river_km": origin_station.river_km,
        "flow_velocity_m_s": velocity_m_s,
        "flow_velocity_km_hr": velocity_km_hr,
        "rainfall_mm_hr": rainfall,
        "dam_release_m3_s": dam_release,
        "downstream_path": downstream_path,
        "affected_towns": affected_towns,
        "plain_english_summary": summary,
    }
