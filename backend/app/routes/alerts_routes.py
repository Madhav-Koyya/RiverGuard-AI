from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Alert, SimulationState
from ..schemas import AlertOut, AlertUpdateRequest

router = APIRouter(prefix="/api/alerts", tags=["Early Warning Alerts"])


@router.get("", response_model=List[AlertOut])
def list_alerts(
    status: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(Alert)
    if status:
        q = q.filter(Alert.status == status)
    return q.order_by(Alert.detection_time.desc()).all()


@router.patch("/{alert_id}", response_model=AlertOut)
def update_alert_status(
    alert_id: str,
    payload: AlertUpdateRequest,
    db: Session = Depends(get_db),
):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail=f"Alert {alert_id} not found")
    alert.status = payload.status
    if payload.acknowledged_by:
        alert.acknowledged_by = payload.acknowledged_by
    db.commit()
    db.refresh(alert)
    return alert


@router.post("/threshold")
def set_alert_threshold(risk_level: str = Query(..., pattern="^(moderate|high|critical)$"), db: Session = Depends(get_db)):
    sim_state = db.query(SimulationState).filter(SimulationState.id == 1).first()
    sim_state.alert_threshold_risk = risk_level
    db.commit()
    return {"alert_threshold_risk": sim_state.alert_threshold_risk}
