from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..downstream_model import predict_downstream_propagation
from ..ml_engine import ml_engine
from ..models import PollutionEvent, SensorReading, Station
from ..schemas import (
    AnomalyCheckRequest,
    AnomalyCheckResponse,
    DownstreamPredictionResponse,
    RiskClassificationResponse,
)

router = APIRouter(prefix="/api/ai", tags=["AI & Downstream Prediction"])


@router.post("/anomaly", response_model=AnomalyCheckResponse)
def detect_anomaly(payload: AnomalyCheckRequest):
    res = ml_engine.detect_anomaly(
        dissolved_oxygen=payload.dissolved_oxygen,
        turbidity=payload.turbidity,
        ph=payload.ph,
        temperature=payload.temperature,
        conductivity=payload.conductivity,
        station_id=payload.station_id,
    )
    return AnomalyCheckResponse(**res)


@router.post("/risk", response_model=RiskClassificationResponse)
def classify_risk(payload: AnomalyCheckRequest):
    res = ml_engine.classify_risk(
        dissolved_oxygen=payload.dissolved_oxygen,
        turbidity=payload.turbidity,
        ph=payload.ph,
        temperature=payload.temperature,
        conductivity=payload.conductivity,
    )
    return RiskClassificationResponse(**res)


@router.get("/downstream", response_model=DownstreamPredictionResponse)
def get_downstream_prediction(
    river_id: Optional[str] = Query(default=None),
    origin_station_id: Optional[str] = Query(default=None),
    initial_concentration: Optional[float] = Query(default=None, ge=1.0, le=500.0),
    rainfall_mm_hr: Optional[float] = Query(default=None, ge=0.0, le=200.0),
    dam_release_m3_s: Optional[float] = Query(default=None, ge=5.0, le=1000.0),
    db: Session = Depends(get_db),
):
    target_river_id = river_id or "demo-aurelia"
    if origin_station_id:
        st_lookup = db.query(Station).filter(Station.id == origin_station_id).first()
        if st_lookup:
            target_river_id = st_lookup.river_id

    active_event = (
        db.query(PollutionEvent)
        .filter(PollutionEvent.river_id == target_river_id, PollutionEvent.active == True)
        .order_by(PollutionEvent.started_at.desc())
        .first()
    )

    if origin_station_id:
        station_id = origin_station_id
    elif active_event:
        station_id = active_event.origin_station_id
    else:
        default_st = (
            db.query(Station)
            .filter(Station.river_id == target_river_id)
            .order_by(Station.downstream_order)
            .offset(2)
            .first()
        ) or db.query(Station).filter(Station.river_id == target_river_id).first()
        if not default_st:
            raise HTTPException(status_code=404, detail=f"No stations configured for river '{target_river_id}'")
        station_id = default_st.id

    conc = initial_concentration or (active_event.initial_concentration if active_event else 85.0)
    evt_id = active_event.id if (active_event and not origin_station_id) else None

    try:
        result = predict_downstream_propagation(
            db=db,
            origin_station_id=station_id,
            initial_concentration=conc,
            event_id=evt_id,
            rainfall_override=rainfall_mm_hr,
            dam_release_override=dam_release_m3_s,
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

    return DownstreamPredictionResponse(**result)


@router.get("/explain")
def get_ai_incident_explanation(
    river_id: str = Query(default="demo-aurelia"),
    db: Session = Depends(get_db),
):
    """
    Combines actual Isolation Forest + Random Forest outputs with the downstream
    propagation model to produce a human-readable intelligence briefing for the selected river.
    """
    active_event = (
        db.query(PollutionEvent)
        .filter(PollutionEvent.river_id == river_id, PollutionEvent.active == True)
        .order_by(PollutionEvent.started_at.desc())
        .first()
    )

    if active_event:
        station = db.query(Station).filter(Station.id == active_event.origin_station_id).first()
        latest = (
            db.query(SensorReading)
            .filter(SensorReading.station_id == active_event.origin_station_id)
            .order_by(SensorReading.id.desc())
            .first()
        )
        downstream = predict_downstream_propagation(
            db=db,
            origin_station_id=active_event.origin_station_id,
            initial_concentration=active_event.initial_concentration,
            event_id=active_event.id,
        )
        anomaly = (
            ml_engine.detect_anomaly(
                latest.dissolved_oxygen,
                latest.turbidity,
                latest.ph,
                latest.temperature,
                latest.conductivity,
                latest.station_id,
            )
            if latest
            else None
        )
        risk = (
            ml_engine.classify_risk(
                latest.dissolved_oxygen,
                latest.turbidity,
                latest.ph,
                latest.temperature,
                latest.conductivity,
            )
            if latest
            else None
        )
        at_risk_towns = [t for t in downstream["affected_towns"] if t["predicted_risk"] != "low"]
        first_town_msg = (
            f"The downstream model estimates that {at_risk_towns[0]['town_name']} may be exposed "
            f"within {at_risk_towns[0]['estimated_arrival_window']}."
            if at_risk_towns
            else "No downstream town intakes are projected to exceed moderate risk thresholds."
        )

        narrative = (
            f"An unusual water quality pattern has been detected at {station.name} ({station.id}). "
            f"{anomaly['explanation'] if anomaly else ''} "
            f"Risk classifier assesses {risk['risk_level'].upper()} risk ({risk['confidence']*100:.1f}% confidence). "
            f"{first_town_msg}"
        ).strip()

        return {
            "has_active_incident": True,
            "event_id": active_event.id,
            "station_id": active_event.origin_station_id,
            "narrative": narrative,
            "anomaly": anomaly,
            "risk": risk,
            "downstream_summary": downstream["plain_english_summary"],
            "affected_towns": at_risk_towns,
        }

    # No active incident — summarize baseline for this river
    river_stations = db.query(Station).filter(Station.river_id == river_id).all()
    station_ids = [s.id for s in river_stations]
    anomalous_reading = (
        db.query(SensorReading)
        .filter(
            SensorReading.station_id.in_(station_ids),
            SensorReading.anomaly_detected == True,
        )
        .order_by(SensorReading.id.desc())
        .first()
        if station_ids
        else None
    )
    if anomalous_reading:
        return {
            "has_active_incident": False,
            "event_id": None,
            "station_id": anomalous_reading.station_id,
            "narrative": (
                f"Isolated sensor anomaly observed at {anomalous_reading.station_id} "
                f"(score {anomalous_reading.anomaly_score:.2f}), but no active "
                f"contamination event is confirmed. Continue routine monitoring."
            ),
            "anomaly": None,
            "risk": None,
            "downstream_summary": "No active contamination plume propagating.",
            "affected_towns": [],
        }

    river_label = river_stations[0].river_name if river_stations else river_id
    return {
        "has_active_incident": False,
        "event_id": None,
        "station_id": None,
        "narrative": (
            f"All {len(river_stations)} monitoring stations on {river_label} are operating within "
            f"normal baseline ranges. Isolation Forest and Random Forest models report low contamination risk."
        ),
        "anomaly": None,
        "risk": None,
        "downstream_summary": "No active contamination plume propagating.",
        "affected_towns": [],
    }
