import uuid
from typing import List
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from ..data_processing import process_lab_csv
from ..database import get_db
from ..models import EnvironmentalInput, SatelliteObservation, SimulationState
from ..schemas import (
    DamReleaseInputRequest,
    LabUploadResponse,
    RainfallInputRequest,
    SatelliteObservationCreate,
    SatelliteObservationOut,
)
from ..simulation import compute_flow_velocity_m_s

router = APIRouter(prefix="/api/environment", tags=["Environmental Data Integration"])


@router.post("/lab-upload", response_model=LabUploadResponse)
async def upload_lab_csv(file: UploadFile = File(...), db: Session = Depends(get_db)):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid .csv file.")
    content = await file.read()
    try:
        result = process_lab_csv(db, content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return LabUploadResponse(**result)


@router.post("/rainfall")
def update_rainfall(payload: RainfallInputRequest, db: Session = Depends(get_db)):
    sim_state = db.query(SimulationState).filter(SimulationState.id == 1).first()
    sim_state.rainfall_mm_hr = payload.rainfall_mm_hr
    velocity = compute_flow_velocity_m_s(payload.rainfall_mm_hr, sim_state.dam_release_m3_s)

    record = EnvironmentalInput(
        rainfall_mm_hr=payload.rainfall_mm_hr,
        dam_release_m3_s=sim_state.dam_release_m3_s,
        base_flow_velocity_m_s=velocity,
        notes=payload.notes or "Rainfall update",
    )
    db.add(record)
    db.commit()
    return {
        "rainfall_mm_hr": sim_state.rainfall_mm_hr,
        "dam_release_m3_s": sim_state.dam_release_m3_s,
        "estimated_flow_velocity_m_s": velocity,
    }


@router.post("/dam-release")
def update_dam_release(payload: DamReleaseInputRequest, db: Session = Depends(get_db)):
    sim_state = db.query(SimulationState).filter(SimulationState.id == 1).first()
    sim_state.dam_release_m3_s = payload.dam_release_m3_s
    velocity = compute_flow_velocity_m_s(sim_state.rainfall_mm_hr, payload.dam_release_m3_s)

    record = EnvironmentalInput(
        rainfall_mm_hr=sim_state.rainfall_mm_hr,
        dam_release_m3_s=payload.dam_release_m3_s,
        base_flow_velocity_m_s=velocity,
        notes=payload.notes or "Dam release update",
    )
    db.add(record)
    db.commit()
    return {
        "rainfall_mm_hr": sim_state.rainfall_mm_hr,
        "dam_release_m3_s": sim_state.dam_release_m3_s,
        "estimated_flow_velocity_m_s": velocity,
    }


@router.get("/satellite", response_model=List[SatelliteObservationOut])
def list_satellite_observations(db: Session = Depends(get_db)):
    return db.query(SatelliteObservation).order_by(SatelliteObservation.observed_at.desc()).all()


@router.post("/satellite", response_model=SatelliteObservationOut)
def add_satellite_observation(payload: SatelliteObservationCreate, db: Session = Depends(get_db)):
    obs = SatelliteObservation(
        id=f"SAT-{uuid.uuid4().hex[:5].upper()}",
        region_name=payload.region_name,
        chlorophyll_index=payload.chlorophyll_index,
        turbidity_index=payload.turbidity_index,
        surface_temp_c=payload.surface_temp_c,
        plume_detected=payload.plume_detected,
        notes=payload.notes or "",
        source="demo_satellite_record",
    )
    db.add(obs)
    db.commit()
    db.refresh(obs)
    return obs
