from datetime import datetime
from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class SensorReadingOut(BaseModel):
    id: int
    station_id: str
    timestamp: datetime
    dissolved_oxygen: float
    turbidity: float
    ph: float
    temperature: float
    conductivity: float
    source: str
    anomaly_detected: bool
    anomaly_score: float
    risk_level: str
    simulation_tick: int

    model_config = {"from_attributes": True}


class StationOut(BaseModel):
    id: str
    name: str
    latitude: float
    longitude: float
    downstream_order: int
    river_km: float
    river_id: str = "demo-aurelia"
    river_name: str = "Aurelia River (Simulated Demo)"
    status: str
    is_demo: bool
    latest_reading: Optional[SensorReadingOut] = None

    model_config = {"from_attributes": True}


class TownOut(BaseModel):
    id: str
    name: str
    latitude: float
    longitude: float
    intake_latitude: float
    intake_longitude: float
    river_km: float
    river_id: str = "demo-aurelia"
    river_name: str = "Aurelia River (Simulated Demo)"
    population: int
    risk_level: str
    risk_reason: str = ""
    data_status: str = "simulated_live"
    governing_station_id: Optional[str] = None
    last_reading_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class SimulationControlRequest(BaseModel):
    action: str = Field(..., pattern="^(start|pause|reset|step)$")
    seed: Optional[int] = 42
    river_id: Optional[str] = "demo-aurelia"


class PollutionEventRequest(BaseModel):
    origin_station_id: str = Field(..., description="Station ID where pollution originates, e.g. ST-03")
    river_id: Optional[str] = None
    event_type: str = Field(
        default="chemical_spill",
        pattern="^(chemical_spill|sewage_overflow|agricultural_runoff|thermal_discharge)$",
    )
    severity: str = Field(default="high", pattern="^(moderate|high|critical)$")
    description: Optional[str] = ""


class PollutionEventOut(BaseModel):
    id: str
    river_id: str = "demo-aurelia"
    origin_station_id: str
    event_type: str
    severity: str
    initial_concentration: float
    started_at: datetime
    started_tick: int
    active: bool
    description: str

    model_config = {"from_attributes": True}


class SimulationStateOut(BaseModel):
    river_id: str = "demo-aurelia"
    is_running: bool
    current_tick: int
    seed: int
    rainfall_mm_hr: float
    dam_release_m3_s: float
    alert_threshold_risk: str
    active_events: List[PollutionEventOut] = []


class AnomalyCheckRequest(BaseModel):
    dissolved_oxygen: float = Field(..., ge=0.0, le=20.0)
    turbidity: float = Field(..., ge=0.0, le=500.0)
    ph: float = Field(..., ge=0.0, le=14.0)
    temperature: float = Field(..., ge=-5.0, le=60.0)
    conductivity: float = Field(..., ge=0.0, le=5000.0)
    station_id: Optional[str] = None


class AnomalyCheckResponse(BaseModel):
    is_anomaly: bool
    anomaly_score: float
    abnormal_parameters: List[str]
    parameter_deviations: Dict[str, str]
    explanation: str
    model_name: str = "IsolationForest (scikit-learn)"
    is_synthetic_model: bool = True


class RiskClassificationResponse(BaseModel):
    risk_level: str
    confidence: float
    probabilities: Dict[str, float]
    distinction_note: str
    explanation: str
    model_name: str = "RandomForestClassifier (scikit-learn)"
    evaluation_metrics: Dict[str, float]


class TownExposurePrediction(BaseModel):
    town_id: str
    town_name: str
    river_km: float
    distance_from_origin_km: float
    population: int
    estimated_arrival_hours_min: float
    estimated_arrival_hours_max: float
    estimated_arrival_window: str
    predicted_peak_concentration: float
    dilution_factor: float
    predicted_risk: str
    exposure_confidence_note: str


class DownstreamSegmentPrediction(BaseModel):
    station_id: str
    station_name: str
    river_km: float
    distance_from_origin_km: float
    estimated_arrival_hours: float
    predicted_concentration: float
    predicted_risk: str


class DownstreamPredictionResponse(BaseModel):
    event_id: Optional[str] = None
    origin_station_id: str
    origin_station_name: str
    origin_river_km: float
    flow_velocity_m_s: float
    flow_velocity_km_hr: float
    rainfall_mm_hr: float
    dam_release_m3_s: float
    downstream_path: List[DownstreamSegmentPrediction]
    affected_towns: List[TownExposurePrediction]
    plain_english_summary: str
    simulation_disclaimer: str = "SIMULATED ESTIMATE — Simplified 1D advection-dispersion river-flow model for demo purposes."


class AlertOut(BaseModel):
    id: str
    river_id: str = "demo-aurelia"
    event_id: Optional[str]
    pollution_source: str
    detection_time: datetime
    affected_town_id: str
    affected_town_name: str
    estimated_arrival_window: str
    risk_level: str
    predicted_water_quality: str
    recommended_action: str
    status: str
    acknowledged_by: Optional[str] = None
    updated_at: datetime

    model_config = {"from_attributes": True}


class AlertUpdateRequest(BaseModel):
    status: str = Field(..., pattern="^(New|Acknowledged|Resolved)$")
    acknowledged_by: Optional[str] = "Monitoring Officer"


class RainfallInputRequest(BaseModel):
    rainfall_mm_hr: float = Field(..., ge=0.0, le=200.0)
    notes: Optional[str] = ""


class DamReleaseInputRequest(BaseModel):
    dam_release_m3_s: float = Field(..., ge=5.0, le=1000.0)
    notes: Optional[str] = ""


class UserAccountOut(BaseModel):
    id: str
    username: str
    display_name: str
    role: str
    team_id: Optional[str] = None

    model_config = {"from_attributes": True}


class SessionRequest(BaseModel):
    user_id: str


class SessionResponse(BaseModel):
    token: str
    user: UserAccountOut


class UserRoleUpdateRequest(BaseModel):
    role: str = Field(..., pattern="^(public_viewer|satellite_team|monitoring_officer|admin)$")
    team_id: Optional[str] = None


class SatelliteObservationCreate(BaseModel):
    region_name: str = Field(..., min_length=2, max_length=100)
    chlorophyll_index: float = Field(..., ge=0.0, le=100.0)
    turbidity_index: float = Field(..., ge=0.0, le=200.0)
    surface_temp_c: float = Field(..., ge=0.0, le=45.0)
    plume_detected: bool = False
    plume_details: Optional[str] = ""
    status: str = Field(default="Under Review", pattern="^(Under Review|Verified|Flagged)$")
    notes: Optional[str] = ""


class SatelliteObservationUpdate(BaseModel):
    region_name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    chlorophyll_index: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    turbidity_index: Optional[float] = Field(default=None, ge=0.0, le=200.0)
    surface_temp_c: Optional[float] = Field(default=None, ge=0.0, le=45.0)
    plume_detected: Optional[bool] = None
    plume_details: Optional[str] = None
    status: Optional[str] = Field(default=None, pattern="^(Under Review|Verified|Flagged)$")
    notes: Optional[str] = None


class SatelliteObservationOut(BaseModel):
    id: str
    observed_at: datetime
    region_name: str
    chlorophyll_index: float
    turbidity_index: float
    surface_temp_c: float
    plume_detected: bool
    plume_details: str = ""
    status: str = "Under Review"
    notes: str
    source: str
    created_by_user_id: str = "sat-alpha"
    created_by_team: Optional[str] = "sat-alpha"
    updated_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class LabUploadResponse(BaseModel):
    accepted_rows: int
    rejected_rows: int
    errors: List[str]
    readings: List[SensorReadingOut]
