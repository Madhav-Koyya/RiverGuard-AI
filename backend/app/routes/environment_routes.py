import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from ..auth import require_roles
from ..data_processing import process_lab_csv
from ..database import get_db
from ..models import EnvironmentalInput, SatelliteObservation, SimulationState, UserAccount
from ..risk_engine import recalculate_all_town_risks
from ..schemas import (
    DamReleaseInputRequest,
    LabUploadResponse,
    RainfallInputRequest,
    SatelliteObservationCreate,
    SatelliteObservationOut,
    SatelliteObservationUpdate,
)
from ..simulation import compute_flow_velocity_m_s

router = APIRouter(prefix="/api/environment", tags=["Environmental Data Integration"])


@router.post("/lab-upload", response_model=LabUploadResponse)
async def upload_lab_csv(
    file: UploadFile = File(...),
    _user: UserAccount = Depends(require_roles("monitoring_officer", "admin")),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid .csv file.")
    content = await file.read()
    try:
        result = process_lab_csv(db, content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    recalculate_all_town_risks(db)
    return LabUploadResponse(**result)


@router.post("/rainfall")
def update_rainfall(
    payload: RainfallInputRequest,
    river_id: str = Query(default="demo-aurelia"),
    _user: UserAccount = Depends(require_roles("monitoring_officer", "admin")),
    db: Session = Depends(get_db),
):
    sim_state = db.query(SimulationState).filter(SimulationState.river_id == river_id).first()
    if not sim_state:
        raise HTTPException(status_code=404, detail=f"Unknown river_id '{river_id}'")
    sim_state.rainfall_mm_hr = payload.rainfall_mm_hr
    velocity = compute_flow_velocity_m_s(payload.rainfall_mm_hr, sim_state.dam_release_m3_s)

    record = EnvironmentalInput(
        rainfall_mm_hr=payload.rainfall_mm_hr,
        dam_release_m3_s=sim_state.dam_release_m3_s,
        base_flow_velocity_m_s=velocity,
        notes=payload.notes or f"Rainfall update ({river_id})",
    )
    db.add(record)
    db.commit()
    return {
        "river_id": river_id,
        "rainfall_mm_hr": sim_state.rainfall_mm_hr,
        "dam_release_m3_s": sim_state.dam_release_m3_s,
        "estimated_flow_velocity_m_s": velocity,
    }


@router.post("/dam-release")
def update_dam_release(
    payload: DamReleaseInputRequest,
    river_id: str = Query(default="demo-aurelia"),
    _user: UserAccount = Depends(require_roles("monitoring_officer", "admin")),
    db: Session = Depends(get_db),
):
    sim_state = db.query(SimulationState).filter(SimulationState.river_id == river_id).first()
    if not sim_state:
        raise HTTPException(status_code=404, detail=f"Unknown river_id '{river_id}'")
    sim_state.dam_release_m3_s = payload.dam_release_m3_s
    velocity = compute_flow_velocity_m_s(sim_state.rainfall_mm_hr, payload.dam_release_m3_s)

    record = EnvironmentalInput(
        rainfall_mm_hr=sim_state.rainfall_mm_hr,
        dam_release_m3_s=payload.dam_release_m3_s,
        base_flow_velocity_m_s=velocity,
        notes=payload.notes or f"Dam release update ({river_id})",
    )
    db.add(record)
    db.commit()
    return {
        "river_id": river_id,
        "rainfall_mm_hr": sim_state.rainfall_mm_hr,
        "dam_release_m3_s": sim_state.dam_release_m3_s,
        "estimated_flow_velocity_m_s": velocity,
    }


@router.get("/satellite", response_model=List[SatelliteObservationOut])
def list_satellite_observations(
    search: Optional[str] = Query(default=None),
    plume_only: Optional[bool] = Query(default=None),
    status_filter: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Read-only endpoint accessible to Public Viewer and all authenticated roles."""
    q = db.query(SatelliteObservation)
    if plume_only is True:
        q = q.filter(SatelliteObservation.plume_detected == True)
    elif plume_only is False:
        q = q.filter(SatelliteObservation.plume_detected == False)
    if status_filter:
        q = q.filter(SatelliteObservation.status == status_filter)
    rows = q.order_by(SatelliteObservation.observed_at.desc()).all()
    if search:
        term = search.strip().lower()
        rows = [
            r
            for r in rows
            if term in r.region_name.lower()
            or term in r.id.lower()
            or term in (r.notes or "").lower()
            or term in (r.plume_details or "").lower()
        ]
    return rows


@router.post("/satellite", response_model=SatelliteObservationOut)
def add_satellite_observation(
    payload: SatelliteObservationCreate,
    current_user: UserAccount = Depends(require_roles("satellite_team", "admin")),
    db: Session = Depends(get_db),
):
    obs = SatelliteObservation(
        id=f"SAT-{uuid.uuid4().hex[:5].upper()}",
        region_name=payload.region_name,
        chlorophyll_index=payload.chlorophyll_index,
        turbidity_index=payload.turbidity_index,
        surface_temp_c=payload.surface_temp_c,
        plume_detected=payload.plume_detected,
        plume_details=payload.plume_details or "",
        status=payload.status,
        notes=payload.notes or "",
        source="demo_satellite_record",
        created_by_user_id=current_user.id,
        created_by_team=current_user.team_id or current_user.id,
    )
    db.add(obs)
    db.commit()
    db.refresh(obs)
    return obs


@router.patch("/satellite/{obs_id}", response_model=SatelliteObservationOut)
def update_satellite_observation(
    obs_id: str,
    payload: SatelliteObservationUpdate,
    current_user: UserAccount = Depends(require_roles("satellite_team", "admin")),
    db: Session = Depends(get_db),
):
    obs = db.query(SatelliteObservation).filter(SatelliteObservation.id == obs_id).first()
    if not obs:
        raise HTTPException(status_code=404, detail=f"Satellite observation '{obs_id}' not found")

    # Satellite Team members may only modify records owned by their own team
    if current_user.role == "satellite_team" and obs.created_by_team != current_user.team_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"Permission denied: Satellite team '{current_user.team_id}' cannot modify "
                f"records owned by team '{obs.created_by_team}'."
            ),
        )

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(obs, field, value)

    db.commit()
    db.refresh(obs)
    return obs


@router.delete("/satellite/{obs_id}")
def delete_satellite_observation(
    obs_id: str,
    _admin: UserAccount = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    obs = db.query(SatelliteObservation).filter(SatelliteObservation.id == obs_id).first()
    if not obs:
        raise HTTPException(status_code=404, detail=f"Satellite observation '{obs_id}' not found")
    db.delete(obs)
    db.commit()
    return {"deleted": True, "id": obs_id}
