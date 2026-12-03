import csv
import io
from typing import Dict, List
from sqlalchemy.orm import Session

from .ml_engine import ml_engine
from .models import SensorReading, SimulationState, Station

REQUIRED_LAB_COLUMNS = {
    "station_id",
    "dissolved_oxygen",
    "turbidity",
    "ph",
    "temperature",
    "conductivity",
}


def process_lab_csv(db: Session, csv_bytes: bytes) -> Dict:
    try:
        text = csv_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ValueError("CSV file must be UTF-8 encoded.")

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise ValueError("CSV file is empty or missing header row.")

    headers = {h.strip().lower() for h in reader.fieldnames if h}
    missing = REQUIRED_LAB_COLUMNS - headers
    if missing:
        raise ValueError(f"Missing required CSV columns: {', '.join(sorted(missing))}")

    valid_stations = {s.id: s for s in db.query(Station).all()}
    sim_states = {ss.river_id: ss for ss in db.query(SimulationState).all()}

    accepted: List[SensorReading] = []
    errors: List[str] = []

    for row_idx, raw_row in enumerate(reader, start=2):
        row = {k.strip().lower(): (v.strip() if v is not None else "") for k, v in raw_row.items() if k}
        station_id = row.get("station_id", "").upper()
        if station_id not in valid_stations:
            errors.append(f"Row {row_idx}: Unknown station_id '{station_id}'.")
            continue
        station_obj = valid_stations[station_id]
        ss = sim_states.get(station_obj.river_id)
        current_tick = ss.current_tick if ss else 0

        try:
            do = float(row["dissolved_oxygen"])
            turb = float(row["turbidity"])
            ph = float(row["ph"])
            temp = float(row["temperature"])
            cond = float(row["conductivity"])
        except ValueError:
            errors.append(f"Row {row_idx}: Non-numeric sensor value.")
            continue

        if not (0.0 <= do <= 20.0 and 0.0 <= turb <= 500.0 and 0.0 <= ph <= 14.0 and -5.0 <= temp <= 60.0 and 0.0 <= cond <= 5000.0):
            errors.append(f"Row {row_idx}: Sensor values out of physically valid range.")
            continue

        anomaly_res = ml_engine.detect_anomaly(do, turb, ph, temp, cond, station_id)
        risk_res = ml_engine.classify_risk(do, turb, ph, temp, cond)

        reading = SensorReading(
            station_id=station_id,
            dissolved_oxygen=round(do, 2),
            turbidity=round(turb, 2),
            ph=round(ph, 2),
            temperature=round(temp, 2),
            conductivity=round(cond, 1),
            source="lab_csv",
            anomaly_detected=anomaly_res["is_anomaly"],
            anomaly_score=anomaly_res["anomaly_score"],
            risk_level=risk_res["risk_level"],
            simulation_tick=current_tick,
        )
        db.add(reading)
        valid_stations[station_id].status = "normal" if risk_res["risk_level"] == "low" else risk_res["risk_level"]
        accepted.append(reading)

    if accepted:
        db.commit()
        for r in accepted:
            db.refresh(r)

    return {
        "accepted_rows": len(accepted),
        "rejected_rows": len(errors),
        "errors": errors,
        "readings": accepted,
    }
