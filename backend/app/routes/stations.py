from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import SensorReading, Station, Town
from ..schemas import SensorReadingOut, StationOut, TownOut

router = APIRouter(prefix="/api", tags=["Stations & Towns"])


@router.get("/stations", response_model=List[StationOut])
def get_stations(
    river_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(Station)
    if river_id:
        q = q.filter(Station.river_id == river_id)
    stations = q.order_by(Station.downstream_order).all()
    result: List[StationOut] = []
    for st in stations:
        latest = (
            db.query(SensorReading)
            .filter(SensorReading.station_id == st.id)
            .order_by(SensorReading.id.desc())
            .first()
        )
        st_out = StationOut.model_validate(st)
        if latest:
            st_out.latest_reading = SensorReadingOut.model_validate(latest)
        result.append(st_out)
    return result


@router.get("/towns", response_model=List[TownOut])
def get_towns(
    river_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(Town)
    if river_id:
        q = q.filter(Town.river_id == river_id)
    return q.order_by(Town.river_km).all()


@router.get("/readings/latest", response_model=List[SensorReadingOut])
def get_latest_readings(
    river_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(Station)
    if river_id:
        q = q.filter(Station.river_id == river_id)
    stations = q.order_by(Station.downstream_order).all()
    readings: List[SensorReading] = []
    for st in stations:
        latest = (
            db.query(SensorReading)
            .filter(SensorReading.station_id == st.id)
            .order_by(SensorReading.id.desc())
            .first()
        )
        if latest:
            readings.append(latest)
    return readings


@router.get("/readings/history/{station_id}", response_model=List[SensorReadingOut])
def get_station_history(
    station_id: str,
    limit: int = Query(default=30, ge=1, le=200),
    db: Session = Depends(get_db),
):
    station = db.query(Station).filter(Station.id == station_id).first()
    if not station:
        raise HTTPException(status_code=404, detail=f"Station {station_id} not found")
    rows = (
        db.query(SensorReading)
        .filter(SensorReading.station_id == station_id)
        .order_by(SensorReading.id.desc())
        .limit(limit)
        .all()
    )
    return list(reversed(rows))
