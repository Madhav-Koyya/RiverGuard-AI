import math
from typing import Dict, List, Optional
from sqlalchemy.orm import Session

from .models import PollutionEvent, SimulationState, Station, Town
from .simulation import compute_flow_velocity_m_s


def _concentration_to_risk(concentration: float) -> str:
    if concentration >= 65.0:
        return "critical"
    if concentration >= 35.0:
        return "high"
    if concentration >= 14.0:
        return "moderate"
    return "low"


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
    Computes:
      - Segment-by-segment downstream arrival time and predicted concentration
      - Town drinking-water intake arrival windows (with ±18% hydraulic uncertainty range)
      - Plain-English authority summary generated directly from model outputs
    """
    sim_state = db.query(SimulationState).filter(SimulationState.id == 1).first()
    rainfall = rainfall_override if rainfall_override is not None else (sim_state.rainfall_mm_hr if sim_state else 2.0)
    dam_release = dam_release_override if dam_release_override is not None else (sim_state.dam_release_m3_s if sim_state else 45.0)

    velocity_m_s = compute_flow_velocity_m_s(rainfall, dam_release)
    velocity_km_hr = round(velocity_m_s * 3.6, 2)

    # Higher rainfall & dam release slightly increase dilution rate
    dilution_coeff = 0.011 + min(rainfall * 0.00015, 0.008) + max(0.0, (dam_release - 45.0) * 0.00005)

    stations = db.query(Station).order_by(Station.downstream_order).all()
    origin_station = next((s for s in stations if s.id == origin_station_id), None)
    if not origin_station:
        raise ValueError(f"Unknown origin station: {origin_station_id}")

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
                "predicted_risk": _concentration_to_risk(conc),
            }
        )

    towns = db.query(Town).order_by(Town.river_km).all()
    affected_towns: List[Dict] = []
    for town in towns:
        if town.river_km < origin_station.river_km:
            town.risk_level = "low"
            continue
        dist_km = round(town.river_km - origin_station.river_km, 2)
        travel_hrs = dist_km / max(velocity_km_hr, 0.4)
        min_hrs = round(max(0.2, travel_hrs * 0.82), 1)
        max_hrs = round(max(0.5, travel_hrs * 1.18), 1)
        dilution_factor = round(math.exp(-dilution_coeff * dist_km), 3)
        conc = round(initial_concentration * dilution_factor, 2)
        risk = _concentration_to_risk(conc)
        town.risk_level = risk

        affected_towns.append(
            {
                "town_id": town.id,
                "town_name": town.name,
                "river_km": town.river_km,
                "distance_from_origin_km": dist_km,
                "population": town.population,
                "estimated_arrival_hours_min": min_hrs,
                "estimated_arrival_hours_max": max_hrs,
                "estimated_arrival_window": f"{min_hrs:.1f}–{max_hrs:.1f} hours",
                "predicted_peak_concentration": conc,
                "dilution_factor": dilution_factor,
                "predicted_risk": risk,
                "exposure_confidence_note": "±18% hydraulic travel-time uncertainty (simulated estimate)",
            }
        )

    db.commit()

    # Build plain-English summary strictly from computed values
    at_risk = [t for t in affected_towns if t["predicted_risk"] in ("moderate", "high", "critical")]
    if at_risk:
        first_town = at_risk[0]
        summary = (
            f"A contamination plume originating at {origin_station.name} ({origin_station.id}) "
            f"is moving downstream at an estimated {velocity_km_hr:.1f} km/h ({velocity_m_s:.2f} m/s). "
            f"The downstream propagation model estimates {len(at_risk)} town(s) face elevated exposure, "
            f"with {first_town['town_name']} expected to be reached in {first_town['estimated_arrival_window']} "
            f"at a predicted peak concentration index of {first_town['predicted_peak_concentration']:.1f} "
            f"({first_town['predicted_risk'].upper()} risk)."
        )
    else:
        summary = (
            f"Under current flow ({velocity_km_hr:.1f} km/h) and dilution conditions, "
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
