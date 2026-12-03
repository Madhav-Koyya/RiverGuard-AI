import { demoFallback } from './demoFallback';
import type {
  AIExplanationResponse,
  AlertItem,
  AnomalyCheckResponse,
  AuthUser,
  BackendRole,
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
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? 'http://localhost:8000' : '');

export const IS_API_CONFIGURED = Boolean(API_BASE_URL);

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error('Backend API unavailable (VITE_API_BASE_URL not configured).');
  }
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      ...(options?.body instanceof FormData
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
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

  getStations: (riverId?: string) =>
    !IS_API_CONFIGURED
      ? Promise.resolve(demoFallback.getStations(riverId))
      : request<Station[]>(
          `/api/stations${riverId ? `?river_id=${encodeURIComponent(riverId)}` : ''}`
        ),
  getTowns: (riverId?: string) =>
    !IS_API_CONFIGURED
      ? Promise.resolve(demoFallback.getTowns(riverId))
      : request<Town[]>(
          `/api/towns${riverId ? `?river_id=${encodeURIComponent(riverId)}` : ''}`
        ),
  getLatestReadings: (riverId?: string) =>
    !IS_API_CONFIGURED
      ? Promise.resolve(
          demoFallback
            .getStations(riverId)
            .map((s) => s.latest_reading)
            .filter((r): r is SensorReading => Boolean(r))
        )
      : request<SensorReading[]>(
          `/api/readings/latest${riverId ? `?river_id=${encodeURIComponent(riverId)}` : ''}`
        ),
  getStationHistory: (stationId: string, limit = 25) =>
    !IS_API_CONFIGURED
      ? Promise.resolve(demoFallback.getStationHistory(stationId))
      : request<SensorReading[]>(`/api/readings/history/${stationId}?limit=${limit}`),

  getSimulationState: (riverId = 'demo-aurelia') =>
    !IS_API_CONFIGURED
      ? Promise.resolve(demoFallback.getSimulationState(riverId))
      : request<SimulationState>(`/api/simulation/state?river_id=${encodeURIComponent(riverId)}`),
  controlSimulation: (
    action: 'start' | 'pause' | 'reset' | 'step',
    seed = 42,
    riverId = 'demo-aurelia'
  ) =>
    !IS_API_CONFIGURED
      ? Promise.resolve(demoFallback.controlSimulation(action, riverId))
      : request<SimulationState>('/api/simulation/control', {
          method: 'POST',
          body: JSON.stringify({ action, seed, river_id: riverId }),
        }),
  triggerPollutionEvent: (payload: {
    origin_station_id: string;
    event_type: string;
    severity: string;
    description?: string;
  }) =>
    !IS_API_CONFIGURED
      ? Promise.resolve(
          demoFallback.triggerPollutionEvent(
            payload.origin_station_id,
            payload.event_type,
            payload.severity
          )
        )
      : request<PollutionEvent>('/api/simulation/pollution-event', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
  getEvents: (riverId?: string) =>
    !IS_API_CONFIGURED
      ? Promise.resolve(demoFallback.getSimulationState(riverId).active_events)
      : request<PollutionEvent[]>(
          `/api/simulation/events${riverId ? `?river_id=${encodeURIComponent(riverId)}` : ''}`
        ),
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
    river_id?: string;
    origin_station_id?: string;
    initial_concentration?: number;
    rainfall_mm_hr?: number;
    dam_release_m3_s?: number;
  }) => {
    if (!IS_API_CONFIGURED) {
      return Promise.resolve(demoFallback.getDownstreamPrediction(params));
    }
    const search = new URLSearchParams();
    if (params?.river_id) search.set('river_id', params.river_id);
    if (params?.origin_station_id) search.set('origin_station_id', params.origin_station_id);
    if (params?.initial_concentration) search.set('initial_concentration', String(params.initial_concentration));
    if (params?.rainfall_mm_hr !== undefined) search.set('rainfall_mm_hr', String(params.rainfall_mm_hr));
    if (params?.dam_release_m3_s !== undefined) search.set('dam_release_m3_s', String(params.dam_release_m3_s));
    const qs = search.toString();
    return request<DownstreamPredictionResponse>(`/api/ai/downstream${qs ? `?${qs}` : ''}`);
  },

  getAIExplanation: (riverId = 'demo-aurelia') =>
    !IS_API_CONFIGURED
      ? Promise.resolve(demoFallback.getAIExplanation(riverId))
      : request<AIExplanationResponse>(`/api/ai/explain?river_id=${encodeURIComponent(riverId)}`),

  getAlerts: (status?: string, riverId?: string) => {
    if (!IS_API_CONFIGURED) {
      const list = demoFallback.getAlerts(riverId);
      return Promise.resolve(status ? list.filter((a) => a.status === status) : list);
    }
    const search = new URLSearchParams();
    if (status) search.set('status', status);
    if (riverId) search.set('river_id', riverId);
    const qs = search.toString();
    return request<AlertItem[]>(`/api/alerts${qs ? `?${qs}` : ''}`);
  },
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
  getAccounts: () => request<AuthUser[]>('/api/auth/accounts'),
  createSession: (userId: string) =>
    request<{ token: string; user: AuthUser }>('/api/auth/session', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    }),
  getUsers: () => request<AuthUser[]>('/api/auth/users'),
  updateUserRole: (userId: string, role: BackendRole, teamId?: string | null) =>
    request<AuthUser>(`/api/auth/users/${encodeURIComponent(userId)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role, team_id: teamId }),
    }),

  getSatelliteObservations: (params?: {
    search?: string;
    plume_only?: boolean | null;
    status_filter?: string;
  }) => {
    if (!IS_API_CONFIGURED) {
      let rows = demoFallback.getSatelliteObservations();
      if (params?.plume_only === true) rows = rows.filter((r) => r.plume_detected);
      if (params?.plume_only === false) rows = rows.filter((r) => !r.plume_detected);
      if (params?.status_filter) rows = rows.filter((r) => r.status === params.status_filter);
      if (params?.search) {
        const term = params.search.trim().toLowerCase();
        rows = rows.filter(
          (r) =>
            r.region_name.toLowerCase().includes(term) ||
            r.id.toLowerCase().includes(term) ||
            r.notes.toLowerCase().includes(term)
        );
      }
      return Promise.resolve(rows);
    }
    const search = new URLSearchParams();
    if (params?.search) search.set('search', params.search);
    if (params?.plume_only === true) search.set('plume_only', 'true');
    if (params?.plume_only === false) search.set('plume_only', 'false');
    if (params?.status_filter) search.set('status_filter', params.status_filter);
    const qs = search.toString();
    return request<SatelliteObservation[]>(`/api/environment/satellite${qs ? `?${qs}` : ''}`);
  },
  addSatelliteObservation: (payload: {
    region_name: string;
    chlorophyll_index: number;
    turbidity_index: number;
    surface_temp_c: number;
    plume_detected: boolean;
    plume_details?: string;
    status?: 'Under Review' | 'Verified' | 'Flagged';
    notes?: string;
  }) =>
    request<SatelliteObservation>('/api/environment/satellite', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSatelliteObservation: (
    obsId: string,
    payload: Partial<{
      region_name: string;
      chlorophyll_index: number;
      turbidity_index: number;
      surface_temp_c: number;
      plume_detected: boolean;
      plume_details: string;
      status: 'Under Review' | 'Verified' | 'Flagged';
      notes: string;
    }>
  ) =>
    request<SatelliteObservation>(`/api/environment/satellite/${encodeURIComponent(obsId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteSatelliteObservation: (obsId: string) =>
    request<{ deleted: boolean; id: string }>(
      `/api/environment/satellite/${encodeURIComponent(obsId)}`,
      { method: 'DELETE' }
    ),

  getIncidentPdfUrl: (eventId?: string) =>
    API_BASE_URL
      ? `${API_BASE_URL}/api/reports/incident-pdf${eventId ? `?event_id=${encodeURIComponent(eventId)}` : ''}`
      : '#',
};
