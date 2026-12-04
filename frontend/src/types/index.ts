export type RiskLevel = 'normal' | 'low' | 'moderate' | 'high' | 'critical' | 'unknown';
export type StationStatus = 'normal' | 'low' | 'moderate' | 'high' | 'critical' | 'offline' | 'unknown';
export type BackendRole = 'public_viewer' | 'satellite_team' | 'monitoring_officer' | 'admin';
export type UserRole =
  | 'Administrator'
  | 'Satellite Team Alpha'
  | 'Satellite Team Beta'
  | 'Monitoring Officer'
  | 'Public Viewer';

export interface AuthUser {
  id: string;
  username: string;
  display_name: string;
  role: BackendRole;
  team_id: string | null;
}

export interface SensorReading {
  id: number;
  station_id: string;
  timestamp: string;
  dissolved_oxygen: number;
  turbidity: number;
  ph: number;
  temperature: number;
  conductivity: number;
  source: string;
  anomaly_detected: boolean;
  anomaly_score: number;
  risk_level: RiskLevel;
  simulation_tick: number;
}

export interface Station {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  downstream_order: number;
  river_km: number;
  river_id: string;
  river_name: string;
  status: StationStatus;
  is_demo: boolean;
  latest_reading: SensorReading | null;
}

export interface Town {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  intake_latitude: number;
  intake_longitude: number;
  river_km: number;
  river_id?: string;
  river_name?: string;
  population: number;
  risk_level: RiskLevel;
  risk_reason?: string;
  data_status?: string;
  governing_station_id?: string | null;
  last_reading_at?: string | null;
}

export interface PollutionEvent {
  id: string;
  origin_station_id: string;
  event_type: string;
  severity: string;
  initial_concentration: number;
  started_at: string;
  started_tick: number;
  active: boolean;
  description: string;
}

export interface SimulationState {
  river_id: string;
  is_running: boolean;
  current_tick: number;
  seed: number;
  rainfall_mm_hr: number;
  dam_release_m3_s: number;
  alert_threshold_risk: string;
  active_events: PollutionEvent[];
}

export interface AnomalyCheckResponse {
  is_anomaly: boolean;
  anomaly_score: number;
  abnormal_parameters: string[];
  parameter_deviations: Record<string, string>;
  explanation: string;
  model_name: string;
  is_synthetic_model: boolean;
}

export interface RiskClassificationResponse {
  risk_level: RiskLevel;
  confidence: number;
  probabilities: Record<string, number>;
  distinction_note: string;
  explanation: string;
  model_name: string;
  evaluation_metrics: Record<string, number>;
}

export interface TownExposurePrediction {
  town_id: string;
  town_name: string;
  river_km: number;
  distance_from_origin_km: number;
  population: number;
  estimated_arrival_hours_min: number;
  estimated_arrival_hours_max: number;
  estimated_arrival_window: string;
  predicted_peak_concentration: number;
  dilution_factor: number;
  predicted_risk: RiskLevel;
  exposure_confidence_note: string;
}

export interface DownstreamSegmentPrediction {
  station_id: string;
  station_name: string;
  river_km: number;
  distance_from_origin_km: number;
  estimated_arrival_hours: number;
  predicted_concentration: number;
  predicted_risk: RiskLevel;
}

export interface DownstreamPredictionResponse {
  event_id: string | null;
  origin_station_id: string;
  origin_station_name: string;
  origin_river_km: number;
  flow_velocity_m_s: number;
  flow_velocity_km_hr: number;
  rainfall_mm_hr: number;
  dam_release_m3_s: number;
  downstream_path: DownstreamSegmentPrediction[];
  affected_towns: TownExposurePrediction[];
  plain_english_summary: string;
  simulation_disclaimer: string;
}

export interface AlertItem {
  id: string;
  event_id: string | null;
  pollution_source: string;
  detection_time: string;
  affected_town_id: string;
  affected_town_name: string;
  estimated_arrival_window: string;
  risk_level: RiskLevel;
  predicted_water_quality: string;
  recommended_action: string;
  status: 'New' | 'Acknowledged' | 'Resolved';
  acknowledged_by: string | null;
  updated_at: string;
}

export interface AIExplanationResponse {
  has_active_incident: boolean;
  event_id: string | null;
  station_id: string | null;
  narrative: string;
  anomaly: AnomalyCheckResponse | null;
  risk: RiskClassificationResponse | null;
  downstream_summary: string;
  affected_towns: TownExposurePrediction[];
}

export interface SatelliteObservation {
  id: string;
  observed_at: string;
  region_name: string;
  chlorophyll_index: number;
  turbidity_index: number;
  surface_temp_c: number;
  plume_detected: boolean;
  plume_details: string;
  status: 'Under Review' | 'Verified' | 'Flagged';
  notes: string;
  source: string;
  created_by_user_id: string;
  created_by_team: string | null;
  updated_at?: string | null;
}

export interface LabUploadResponse {
  accepted_rows: number;
  rejected_rows: number;
  errors: string[];
  readings: SensorReading[];
}

export interface IndustrialFacility {
  id: string;
  name: string;
  industry_type: string;
  latitude: number;
  longitude: number;
  river_id: string;
  approx_distance_km: number;
  monitoring_status: 'Demo / Unverified';
  is_demo: boolean;
}
