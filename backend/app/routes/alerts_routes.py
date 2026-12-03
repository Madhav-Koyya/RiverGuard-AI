from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..auth import require_roles
from ..database import get_db
from ..models import Alert, SimulationState, UserAccount
from ..schemas import AlertOut, AlertUpdateRequest

router = APIRouter(prefix="/api/alerts", tags=["Early Warning Alerts"])


@router.get("", response_model=List[AlertOut])
def list_alerts(
    status: Optional[str] = Query(default=None),
    river_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(Alert)
    if status:
        q = q.filter(Alert.status == status)
    if river_id:
        q = q.filter(Alert.river_id == river_id)
    return q.order_by(Alert.detection_time.desc()).all()


@router.patch("/{alert_id}", response_model=AlertOut)
def update_alert_status(
    alert_id: str,
    payload: AlertUpdateRequest,
    current_user: UserAccount = Depends(require_roles("monitoring_officer", "admin")),
    db: Session = Depends(get_db),
):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail=f"Alert {alert_id} not found")
    alert.status = payload.status
    alert.acknowledged_by = payload.acknowledged_by or current_user.display_name
    db.commit()
    db.refresh(alert)
    return alert


@router.post("/threshold")
def set_alert_threshold(
    risk_level: str = Query(..., pattern="^(moderate|high|critical)$"),
    river_id: str = Query(default="demo-aurelia"),
    db: Session = Depends(get_db),
):
    sim_state = db.query(SimulationState).filter(SimulationState.river_id == river_id).first()
    if not sim_state:
        raise HTTPException(status_code=404, detail=f"Unknown river_id '{river_id}'")
    sim_state.alert_threshold_risk = risk_level
    db.commit()
    return {"river_id": river_id, "alert_threshold_risk": sim_state.alert_threshold_risk}
