import uuid
from typing import Dict, List
from sqlalchemy.orm import Session

from .downstream_model import predict_downstream_propagation
from .models import Alert, PollutionEvent, SimulationState

RISK_ORDER = {"low": 0, "moderate": 1, "high": 2, "critical": 3}

RECOMMENDED_ACTIONS = {
    "moderate": "Increase intake water sampling frequency and prepare activated-carbon filtration.",
    "high": "Switch municipal supply to auxiliary reservoir storage and issue precautionary advisory.",
    "critical": "CLOSE river drinking-water intake immediately, activate emergency reserves, and dispatch hazmat team.",
}


def evaluate_and_create_alerts(db: Session) -> List[Alert]:
    """
    Checks active pollution events against downstream town exposure predictions
    and creates deduplicated early-warning alerts for towns meeting or exceeding
    the configured risk threshold.
    """
    sim_state = db.query(SimulationState).filter(SimulationState.id == 1).first()
    threshold_risk = sim_state.alert_threshold_risk if sim_state else "moderate"
    threshold_val = RISK_ORDER.get(threshold_risk, 1)

    active_events = db.query(PollutionEvent).filter(PollutionEvent.active == True).all()
    created_alerts: List[Alert] = []

    for evt in active_events:
        prediction = predict_downstream_propagation(
            db=db,
            origin_station_id=evt.origin_station_id,
            initial_concentration=evt.initial_concentration,
            event_id=evt.id,
        )

        for town_pred in prediction["affected_towns"]:
            town_risk = town_pred["predicted_risk"]
            if RISK_ORDER.get(town_risk, 0) < threshold_val:
                continue

            # Deduplicate: avoid creating duplicate alert for same event + town
            existing = (
                db.query(Alert)
                .filter(
                    Alert.event_id == evt.id,
                    Alert.affected_town_id == town_pred["town_id"],
                    Alert.status != "Resolved",
                )
                .first()
            )
            if existing:
                continue

            alert = Alert(
                id=f"ALT-{uuid.uuid4().hex[:6].upper()}",
                event_id=evt.id,
                pollution_source=f"{evt.origin_station_id} ({evt.event_type.replace('_', ' ').title()})",
                affected_town_id=town_pred["town_id"],
                affected_town_name=town_pred["town_name"],
                estimated_arrival_window=town_pred["estimated_arrival_window"],
                risk_level=town_risk,
                predicted_water_quality=f"Peak concentration index {town_pred['predicted_peak_concentration']:.1f} (dilution {town_pred['dilution_factor']:.2f}x)",
                recommended_action=RECOMMENDED_ACTIONS.get(town_risk, RECOMMENDED_ACTIONS["moderate"]),
                status="New",
            )
            db.add(alert)
            created_alerts.append(alert)

    if created_alerts:
        db.commit()
        for a in created_alerts:
            db.refresh(a)

    return created_alerts
