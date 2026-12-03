import type {
  AIExplanationResponse,
  AlertItem,
  AnomalyCheckResponse,
  DownstreamPredictionResponse,
  LabUploadResponse,
  PollutionEvent,
  RiskClassificationResponse,
  SatelliteObservation,
  SensorReading,
  SimulationState,
  Station,
  Town,
} from '../types';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      ...(options?.body instanceof FormData
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...(options?.headers || {}),
    },
  });

  if (!res.ok) {
    let message = `API Error (${res.status})`;
    try {
      const errData = await res.json();
      if (errData?.detail) {
        message = typeof errData.detail === 'string' ? errData.detail : JSON.stringify(errData.detail);
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    request<{
      status: string;
      service: string;
      timestamp: string;
      ml_models_ready: boolean;
      ml_evaluation: Record<string, number>;
      mode: string;
    }>('/api/health'),

  getStations: () => request<Station[]>('/api/stations'),
  getTowns: () => request<Town[]>('/api/towns'),
  getLatestReadings: () => request<SensorReading[]>('/api/readings/latest'),
  getStationHistory: (stationId: string, limit = 25) =>
    request<SensorReading[]>(`/api/readings/history/${stationId}?limit=${limit}`),

  getSimulationState: () => request<SimulationState>('/api/simulation/state'),
  controlSimulation: (action: 'start' | 'pause' | 'reset' | 'step', seed = 42) =>
    request<SimulationState>('/api/simulation/control', {
      method: 'POST',
      body: JSON.stringify({ action, seed }),
    }),
  triggerPollutionEvent: (payload: {
    origin_station_id: string;
    event_type: string;
    severity: string;
    description?: string;
  }) =>
    request<PollutionEvent>('/api/simulation/pollution-event', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getEvents: () => request<PollutionEvent[]>('/api/simulation/events'),
  resolveEvent: (eventId: string) =>
    request<PollutionEvent>(`/api/simulation/events/${eventId}/resolve`, {
      method: 'POST',
    }),

  checkAnomaly: (payload: {
    dissolved_oxygen: number;
    turbidity: number;
    ph: number;
    temperature: number;
    conductivity: number;
    station_id?: string;
  }) =>
    request<AnomalyCheckResponse>('/api/ai/anomaly', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  classifyRisk: (payload: {
    dissolved_oxygen: number;
    turbidity: number;
    ph: number;
    temperature: number;
    conductivity: number;
  }) =>
    request<RiskClassificationResponse>('/api/ai/risk', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDownstreamPrediction: (params?: {
    origin_station_id?: string;
    initial_concentration?: number;
    rainfall_mm_hr?: number;
    dam_release_m3_s?: number;
  }) => {
    const search = new URLSearchParams();
    if (params?.origin_station_id) search.set('origin_station_id', params.origin_station_id);
    if (params?.initial_concentration) search.set('initial_concentration', String(params.initial_concentration));
    if (params?.rainfall_mm_hr !== undefined) search.set('rainfall_mm_hr', String(params.rainfall_mm_hr));
    if (params?.dam_release_m3_s !== undefined) search.set('dam_release_m3_s', String(params.dam_release_m3_s));
    const qs = search.toString();
    return request<DownstreamPredictionResponse>(`/api/ai/downstream${qs ? `?${qs}` : ''}`);
  },

  getAIExplanation: () => request<AIExplanationResponse>('/api/ai/explain'),

  getAlerts: (status?: string) =>
    request<AlertItem[]>(`/api/alerts${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  updateAlertStatus: (alertId: string, status: 'New' | 'Acknowledged' | 'Resolved', acknowledgedBy = 'Monitoring Officer') =>
    request<AlertItem>(`/api/alerts/${alertId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, acknowledged_by: acknowledgedBy }),
    }),
  setAlertThreshold: (riskLevel: string) =>
    request<{ alert_threshold_risk: string }>(`/api/alerts/threshold?risk_level=${riskLevel}`, {
      method: 'POST',
    }),

  updateRainfall: (rainfall_mm_hr: number, notes = '') =>
    request<{ rainfall_mm_hr: number; dam_release_m3_s: number; estimated_flow_velocity_m_s: number }>(
      '/api/environment/rainfall',
      {
        method: 'POST',
        body: JSON.stringify({ rainfall_mm_hr, notes }),
      }
    ),
  updateDamRelease: (dam_release_m3_s: number, notes = '') =>
    request<{ rainfall_mm_hr: number; dam_release_m3_s: number; estimated_flow_velocity_m_s: number }>(
      '/api/environment/dam-release',
      {
        method: 'POST',
        body: JSON.stringify({ dam_release_m3_s, notes }),
      }
    ),
  uploadLabCsv: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<LabUploadResponse>('/api/environment/lab-upload', {
      method: 'POST',
      body: form,
    });
  },
  getSatelliteObservations: () =>
    request<SatelliteObservation[]>('/api/environment/satellite'),
  addSatelliteObservation: (payload: {
    region_name: string;
    chlorophyll_index: number;
    turbidity_index: number;
    surface_temp_c: number;
    plume_detected: boolean;
    notes?: string;
  }) =>
    request<SatelliteObservation>('/api/environment/satellite', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getIncidentPdfUrl: (eventId?: string) =>
    `${API_BASE_URL}/api/reports/incident-pdf${eventId ? `?event_id=${encodeURIComponent(eventId)}` : ''}`,
};
