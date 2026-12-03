from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship
from .database import Base


def utcnow():
    return datetime.now(timezone.utc)


class Station(Base):
    __tablename__ = "stations"

    id = Column(String, primary_key=True, index=True)  # e.g., ST-01
    name = Column(String, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    downstream_order = Column(Integer, nullable=False)
    river_km = Column(Float, nullable=False)
    river_id = Column(String, default="demo-aurelia", nullable=False, index=True)
    river_name = Column(String, default="Aurelia River (Simulated Demo)", nullable=False)
    status = Column(String, default="normal")  # normal, moderate, high, critical, offline, unknown
    is_demo = Column(Boolean, default=True)

    readings = relationship("SensorReading", back_populates="station", cascade="all, delete-orphan")


class Town(Base):
    __tablename__ = "towns"

    id = Column(String, primary_key=True, index=True)  # e.g., TWN-01
    name = Column(String, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    intake_latitude = Column(Float, nullable=False)
    intake_longitude = Column(Float, nullable=False)
    river_km = Column(Float, nullable=False)
    river_id = Column(String, default="demo-aurelia", nullable=False, index=True)
    river_name = Column(String, default="Aurelia River (Simulated Demo)", nullable=False)
    population = Column(Integer, nullable=False)
    risk_level = Column(String, default="normal")  # normal, low, moderate, high, critical, unknown
    risk_reason = Column(Text, default="Baseline monitoring normal.")
    data_status = Column(String, default="simulated_live")  # simulated_live, historical, missing, stale
    governing_station_id = Column(String, nullable=True)
    last_reading_at = Column(DateTime(timezone=True), nullable=True)


class SensorReading(Base):
    __tablename__ = "sensor_readings"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    station_id = Column(String, ForeignKey("stations.id"), nullable=False, index=True)
    timestamp = Column(DateTime(timezone=True), default=utcnow, index=True)
    dissolved_oxygen = Column(Float, nullable=False)   # mg/L (normal ~7.5 - 9.5)
    turbidity = Column(Float, nullable=False)          # NTU (normal ~2.0 - 8.0)
    ph = Column(Float, nullable=False)                 # pH (normal ~6.8 - 8.0)
    temperature = Column(Float, nullable=False)        # °C (normal ~16.0 - 23.0)
    conductivity = Column(Float, nullable=False)       # µS/cm (normal ~180 - 380)
    source = Column(String, default="sensor_sim")      # sensor_sim, lab_csv
    anomaly_detected = Column(Boolean, default=False)
    anomaly_score = Column(Float, default=0.0)
    risk_level = Column(String, default="low")         # low, moderate, high, critical
    simulation_tick = Column(Integer, default=0)

    station = relationship("Station", back_populates="readings")


class PollutionEvent(Base):
    __tablename__ = "pollution_events"

    id = Column(String, primary_key=True, index=True)  # e.g., EVT-0001
    river_id = Column(String, default="demo-aurelia", nullable=False, index=True)
    origin_station_id = Column(String, ForeignKey("stations.id"), nullable=False)
    event_type = Column(String, nullable=False)        # chemical_spill, sewage_overflow, agricultural_runoff, thermal_discharge
    severity = Column(String, nullable=False)          # moderate, high, critical
    initial_concentration = Column(Float, nullable=False)  # mg/L or relative index (e.g., 100.0)
    started_at = Column(DateTime(timezone=True), default=utcnow)
    started_tick = Column(Integer, default=0)
    active = Column(Boolean, default=True)
    description = Column(Text, default="")


class Alert(Base):
    __tablename__ = "alerts"

    id = Column(String, primary_key=True, index=True)  # e.g., ALT-0001
    river_id = Column(String, default="demo-aurelia", nullable=False, index=True)
    event_id = Column(String, ForeignKey("pollution_events.id"), nullable=True, index=True)
    pollution_source = Column(String, nullable=False)
    detection_time = Column(DateTime(timezone=True), default=utcnow)
    affected_town_id = Column(String, ForeignKey("towns.id"), nullable=False)
    affected_town_name = Column(String, nullable=False)
    estimated_arrival_window = Column(String, nullable=False)
    risk_level = Column(String, nullable=False)        # moderate, high, critical
    predicted_water_quality = Column(String, nullable=False)
    recommended_action = Column(Text, nullable=False)
    status = Column(String, default="New")             # New, Acknowledged, Resolved
    acknowledged_by = Column(String, nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class EnvironmentalInput(Base):
    __tablename__ = "environmental_inputs"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    timestamp = Column(DateTime(timezone=True), default=utcnow)
    rainfall_mm_hr = Column(Float, default=0.0)
    dam_release_m3_s = Column(Float, default=45.0)
    base_flow_velocity_m_s = Column(Float, default=0.85)
    notes = Column(String, default="")


class UserAccount(Base):
    __tablename__ = "users"

    id = Column(String, primary_key=True, index=True)
    username = Column(String, unique=True, nullable=False, index=True)
    display_name = Column(String, nullable=False)
    role = Column(String, nullable=False, default="public_viewer")  # public_viewer, satellite_team, monitoring_officer, admin
    team_id = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class SatelliteObservation(Base):
    __tablename__ = "satellite_observations"

    id = Column(String, primary_key=True, index=True)
    observed_at = Column(DateTime(timezone=True), default=utcnow)
    region_name = Column(String, nullable=False)
    chlorophyll_index = Column(Float, nullable=False)
    turbidity_index = Column(Float, nullable=False)
    surface_temp_c = Column(Float, nullable=False)
    plume_detected = Column(Boolean, default=False)
    plume_details = Column(Text, default="")
    status = Column(String, default="Under Review")  # Under Review, Verified, Flagged
    notes = Column(Text, default="")
    source = Column(String, default="demo_satellite_record")
    created_by_user_id = Column(String, default="sat-alpha", nullable=False)
    created_by_team = Column(String, default="sat-alpha", nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class SimulationState(Base):
    __tablename__ = "simulation_state"

    id = Column(Integer, primary_key=True, autoincrement=True)
    river_id = Column(String, default="demo-aurelia", nullable=False, unique=True, index=True)
    is_running = Column(Boolean, default=False)
    current_tick = Column(Integer, default=0)
    seed = Column(Integer, default=42)
    rainfall_mm_hr = Column(Float, default=2.0)
    dam_release_m3_s = Column(Float, default=45.0)
    alert_threshold_risk = Column(String, default="moderate")
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
