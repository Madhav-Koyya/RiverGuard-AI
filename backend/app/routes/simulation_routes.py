from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..alert_manager import evaluate_and_create_alerts
from ..database import get_db
from ..models import PollutionEvent, SimulationState, Station
from ..schemas import (
    PollutionEventOut,
    PollutionEventRequest,
    SimulationControlRequest,
    SimulationStateOut,
)
from ..simulation import reset_simulation, step_simulation, trigger_pollution_event

router = APIRouter(prefix="/api/simulation", tags=["Simulation"])


def _build_state(db: Session) -> SimulationStateOut:
    sim_state = db.query(SimulationState).filter(SimulationState.id == 1).first()
    active_events = (
        db.query(PollutionEvent)
        .filter(PollutionEvent.active == True)
        .order_by(PollutionEvent.started_at.desc())
        .all()
    )
    return SimulationStateOut(
        is_running=sim_state.is_running,
        current_tick=sim_state.current_tick,
        seed=sim_state.seed,
        rainfall_mm_hr=sim_state.rainfall_mm_hr,
        dam_release_m3_s=sim_state.dam_release_m3_s,
        alert_threshold_risk=sim_state.alert_threshold_risk,
        active_events=[PollutionEventOut.model_validate(e) for e in active_events],
    )


@router.get("/state", response_model=SimulationStateOut)
def get_simulation_state(db: Session = Depends(get_db)):
    return _build_state(db)


@router.post("/control", response_model=SimulationStateOut)
def control_simulation(payload: SimulationControlRequest, db: Session = Depends(get_db)):
    sim_state = db.query(SimulationState).filter(SimulationState.id == 1).first()
    if payload.action == "start":
        sim_state.is_running = True
        db.commit()
    elif payload.action == "pause":
        sim_state.is_running = False
        db.commit()
    elif payload.action == "step":
        step_simulation(db)
        evaluate_and_create_alerts(db)
    elif payload.action == "reset":
        reset_simulation(db, seed=payload.seed or 42)
    return _build_state(db)


@router.post("/pollution-event", response_model=PollutionEventOut)
def simulate_pollution_event(payload: PollutionEventRequest, db: Session = Depends(get_db)):
    station = db.query(Station).filter(Station.id == payload.origin_station_id).first()
    if not station:
        raise HTTPException(status_code=404, detail=f"Station {payload.origin_station_id} not found")

    event = trigger_pollution_event(
        db=db,
        origin_station_id=payload.origin_station_id,
        event_type=payload.event_type,
        severity=payload.severity,
        description=payload.description or "",
    )
    evaluate_and_create_alerts(db)
    return event


@router.get("/events", response_model=List[PollutionEventOut])
def list_pollution_events(db: Session = Depends(get_db)):
    return db.query(PollutionEvent).order_by(PollutionEvent.started_at.desc()).all()


@router.post("/events/{event_id}/resolve", response_model=PollutionEventOut)
def resolve_pollution_event(event_id: str, db: Session = Depends(get_db)):
    event = db.query(PollutionEvent).filter(PollutionEvent.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail=f"Event {event_id} not found")
    event.active = False
    db.commit()
    db.refresh(event)
    return event
