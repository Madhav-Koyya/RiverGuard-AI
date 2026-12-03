import rawSeed from '../data/demoRiverSeed.json';
import type {
  AIExplanationResponse,
  AlertItem,
  DownstreamPredictionResponse,
  PollutionEvent,
  RiskLevel,
  SatelliteObservation,
  SensorReading,
  SimulationState,
  Station,
  StationStatus,
  Town,
} from '../types';

interface SeedStation {
  id: string;
  name: string;
  lat: number;
  lng: number;
  order: number;
  km: number;
}

interface SeedTown {
  id: string;
  name: string;
  lat: number;
  lng: number;
  intake_lat: number;
  intake_lng: number;
  km: number;
  population: number;
}

interface SeedRiver {
  name: string;
  baseline: {
    do: number;
    turb: number;
    ph: number;
    temp: number;
    cond: number;
    rain: number;
    dam: number;
  };
  stations: SeedStation[];
  towns: SeedTown[];
}

const SEED = rawSeed as Record<string, SeedRiver>;

const EVENT_DELTAS: Record<
  string,
  { do: number; turb: number; ph: number; temp: number; cond: number; conc: number; label: string }
> = {
  chemical_spill: {
    do: -4.2,
    turb: 65,
    ph: -2.1,
    temp: 2.5,
    cond: 920,
    conc: 100,
    label: 'Industrial Chemical Spill',
  },
  sewage_overflow: {
    do: -5.1,
    turb: 95,
    ph: -0.6,
    temp: 1.8,
    cond: 480,
    conc: 90,
    label: 'Municipal Sewage Overflow',
  },
  agricultural_runoff: {
    do: -2.6,
    turb: 78,
    ph: 0.8,
    temp: 1.2,
    cond: 410,
    conc: 75,
    label: 'Agricultural Runoff',
  },
  thermal_discharge: {
    do: -3.1,
    turb: 18,
    ph: 0.3,
    temp: 9.8,
    cond: 220,
    conc: 65,
    label: 'Thermal Discharge',
  },
};

const SEVERITY_MULT: Record<string, number> = {
  moderate: 0.6,
  high: 1.0,
  critical: 1.45,
};

function deterministicNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1; // -1..1
}

function computeVelocity(rain: number, dam: number): number {
  const damFactor = (dam / 45.0) * 0.35;
  const rainFactor = Math.min(rain * 0.012, 0.85);
  return Number(Math.max(0.35, Math.min(2.8, 0.5 + damFactor + rainFactor)).toFixed(3));
}

function concToRisk(conc: number): RiskLevel {
  if (conc >= 75) return 'critical';
  if (conc >= 45) return 'high';
  if (conc >= 20) return 'moderate';
  if (conc >= 8) return 'low';
  return 'normal';
}

interface OfflineRiverRuntime {
  tick: number;
  isRunning: boolean;
  events: PollutionEvent[];
  alerts: AlertItem[];
}

const runtimeByRiver: Record<string, OfflineRiverRuntime> = {};

function getRuntime(riverId: string): OfflineRiverRuntime {
  if (!runtimeByRiver[riverId]) {
    runtimeByRiver[riverId] = {
      tick: 8,
      isRunning: false,
      events: [],
      alerts: [],
    };
  }
  return runtimeByRiver[riverId];
}

function computeReadingForTick(
  riverId: string,
  st: SeedStation,
  tick: number,
  events: PollutionEvent[],
  stations: SeedStation[]
): SensorReading {
  const cfg = SEED[riverId] || SEED['demo-aurelia'];
  const b = cfg.baseline;
  const n = deterministicNoise(tick * 31 + st.order * 7 + riverId.length * 13);

  let dO = b.do - st.order * 0.06 + n * 0.16;
  let turb = b.turb + st.order * 0.25 + Math.abs(n) * 0.8;
  let ph = b.ph + n * 0.06;
  let temp = b.temp + st.order * 0.2 + n * 0.3;
  let cond = b.cond + st.order * 8 + n * 10;

  const spanKm = Math.max(...stations.map((s) => s.km), 110);
  const velKmHr = computeVelocity(b.rain, b.dam) * 3.6;
  const hoursPerTick = Math.max(1, spanKm / 110);
  const dilutionK = 1.35 / Math.max(spanKm, 100);

  for (const evt of events) {
    if (!evt.active) continue;
    const origin = stations.find((s) => s.id === evt.origin_station_id);
    if (!origin || st.km < origin.km) continue;
    const dist = st.km - origin.km;
    const elapsed = Math.max(0, (tick - evt.started_tick) * hoursPerTick);
    const travel = dist / Math.max(velKmHr, 0.5);
    const diff = elapsed - travel;
    if (diff >= -0.5 * hoursPerTick && diff <= 4.5 * hoursPerTick) {
      const pulse = Math.exp(-((diff - hoursPerTick) ** 2) / (2.6 * hoursPerTick * hoursPerTick));
      const dilution = Math.exp(-dilutionK * dist);
      const sev = SEVERITY_MULT[evt.severity] ?? 1.0;
      const impact = pulse * dilution * sev;
      const p = EVENT_DELTAS[evt.event_type] || EVENT_DELTAS.chemical_spill;
      dO += p.do * impact;
      turb += p.turb * impact;
      ph += p.ph * impact;
      temp += p.temp * impact;
      cond += p.cond * impact;
    }
  }

  dO = Number(Math.max(0.3, Math.min(14, dO)).toFixed(2));
  turb = Number(Math.max(0.5, Math.min(350, turb)).toFixed(2));
  ph = Number(Math.max(2.5, Math.min(12, ph)).toFixed(2));
  temp = Number(Math.max(5, Math.min(42, temp)).toFixed(2));
  cond = Number(Math.max(50, Math.min(3000, cond)).toFixed(1));

  const outOfRange =
    (dO < 6.8 ? 1 : 0) +
    (turb > 12 ? 1 : 0) +
    (ph < 6.6 || ph > 8.2 ? 1 : 0) +
    (cond > 420 ? 1 : 0);

  let risk: RiskLevel = 'low';
  if (dO < 3.2 || turb > 85 || cond > 1100 || ph < 5.0) risk = 'critical';
  else if (dO < 5.0 || turb > 40 || cond > 650 || ph < 5.8) risk = 'high';
  else if (outOfRange >= 2 || turb > 18) risk = 'moderate';

  return {
    id: tick * 100 + st.order,
    station_id: st.id,
    timestamp: new Date(Date.now() - Math.max(0, 8 - tick) * 3600000).toISOString(),
    dissolved_oxygen: dO,
    turbidity: turb,
    ph,
    temperature: temp,
    conductivity: cond,
    source: 'sensor_sim',
    anomaly_detected: outOfRange >= 2,
    anomaly_score: Number(Math.min(0.95, 0.32 + outOfRange * 0.14).toFixed(2)),
    risk_level: risk,
    simulation_tick: tick,
  };
}

export const demoFallback = {
  getStations(riverId = 'demo-aurelia'): Station[] {
    const cfg = SEED[riverId] || SEED['demo-aurelia'];
    const rt = getRuntime(riverId);
    return cfg.stations.map((s) => {
      const reading = computeReadingForTick(riverId, s, rt.tick, rt.events, cfg.stations);
      const status: StationStatus =
        reading.risk_level === 'low' ? 'normal' : reading.risk_level;
      return {
        id: s.id,
        name: s.name,
        latitude: s.lat,
        longitude: s.lng,
        downstream_order: s.order,
        river_km: s.km,
        river_id: riverId,
        river_name: cfg.name,
        status,
        is_demo: true,
        latest_reading: reading,
      };
    });
  },

  getTowns(riverId = 'demo-aurelia'): Town[] {
    const cfg = SEED[riverId] || SEED['demo-aurelia'];
    const rt = getRuntime(riverId);
    const activeEvt = rt.events.find((e) => e.active);
    const originSt = activeEvt
      ? cfg.stations.find((s) => s.id === activeEvt.origin_station_id)
      : null;
    const spanKm = Math.max(...cfg.stations.map((s) => s.km), 110);
    const k = 3.0 / Math.max(spanKm, 100);

    return cfg.towns.map((t) => {
      const gov =
        cfg.stations.filter((s) => s.km <= t.km).slice(-1)[0] || cfg.stations[0];
      let risk: RiskLevel = 'normal';
      let reason = `Baseline demo monitoring at ${gov.id} within normal limits (Static Demo Mode).`;

      if (activeEvt && originSt && t.km >= originSt.km) {
        const dist = t.km - originSt.km;
        const conc = activeEvt.initial_concentration * Math.exp(-k * dist);
        risk = concToRisk(conc);
        if (risk !== 'normal') {
          reason = `Simulated ${activeEvt.event_type.replace('_', ' ')} at ${originSt.id} (${dist.toFixed(1)} km upstream).`;
        }
      }

      return {
        id: t.id,
        name: t.name,
        latitude: t.lat,
        longitude: t.lng,
        intake_latitude: t.intake_lat,
        intake_longitude: t.intake_lng,
        river_km: t.km,
        river_id: riverId,
        river_name: cfg.name,
        population: t.population,
        risk_level: risk,
        risk_reason: reason,
        data_status: 'simulated_demo_offline',
        governing_station_id: gov.id,
        last_reading_at: new Date().toISOString(),
      };
    });
  },

  getStationHistory(stationId: string): SensorReading[] {
    const entry = Object.entries(SEED).find(([, cfg]) =>
      cfg.stations.some((s) => s.id === stationId)
    );
    const riverId = entry ? entry[0] : 'demo-aurelia';
    const cfg = SEED[riverId];
    const st = cfg.stations.find((s) => s.id === stationId) || cfg.stations[0];
    const rt = getRuntime(riverId);
    const startTick = Math.max(1, rt.tick - 10);
    const rows: SensorReading[] = [];
    for (let t = startTick; t <= rt.tick; t++) {
      rows.push(computeReadingForTick(riverId, st, t, rt.events, cfg.stations));
    }
    return rows;
  },

  getSimulationState(riverId = 'demo-aurelia'): SimulationState {
    const cfg = SEED[riverId] || SEED['demo-aurelia'];
    const rt = getRuntime(riverId);
    return {
      river_id: riverId,
      is_running: rt.isRunning,
      current_tick: rt.tick,
      seed: 42,
      rainfall_mm_hr: cfg.baseline.rain,
      dam_release_m3_s: cfg.baseline.dam,
      alert_threshold_risk: 'moderate',
      active_events: rt.events.filter((e) => e.active),
    };
  },

  controlSimulation(
    action: 'start' | 'pause' | 'reset' | 'step',
    riverId = 'demo-aurelia'
  ): SimulationState {
    const rt = getRuntime(riverId);
    if (action === 'start') rt.isRunning = true;
    else if (action === 'pause') rt.isRunning = false;
    else if (action === 'step') rt.tick += 1;
    else if (action === 'reset') {
      rt.tick = 8;
      rt.isRunning = false;
      rt.events = [];
      rt.alerts = [];
    }
    return this.getSimulationState(riverId);
  },

  triggerPollutionEvent(
    originStationId: string,
    eventType: string,
    severity: string
  ): PollutionEvent {
    const entry = Object.entries(SEED).find(([, cfg]) =>
      cfg.stations.some((s) => s.id === originStationId)
    );
    const riverId = entry ? entry[0] : 'demo-aurelia';
    const cfg = SEED[riverId];
    const rt = getRuntime(riverId);
    const profile = EVENT_DELTAS[eventType] || EVENT_DELTAS.chemical_spill;
    const mult = SEVERITY_MULT[severity] ?? 1.0;

    const evt: PollutionEvent = {
      id: `DEMO-EVT-${rt.tick}`,
      origin_station_id: originStationId,
      event_type: eventType,
      severity,
      initial_concentration: Number((profile.conc * mult).toFixed(1)),
      started_at: new Date().toISOString(),
      started_tick: rt.tick,
      active: true,
      description: `Simulated ${profile.label} at ${originStationId} (${cfg.name})`,
    };
    rt.events = [evt];
    rt.tick += 1;

    const pred = this.getDownstreamPrediction({
      river_id: riverId,
      origin_station_id: originStationId,
      initial_concentration: evt.initial_concentration,
    });
    rt.alerts = pred.affected_towns
      .filter((t) => ['moderate', 'high', 'critical'].includes(t.predicted_risk))
      .map((t, idx) => ({
        id: `DEMO-ALT-${idx + 1}`,
        event_id: evt.id,
        pollution_source: `${originStationId} (${profile.label})`,
        detection_time: new Date().toISOString(),
        affected_town_id: t.town_id,
        affected_town_name: t.town_name,
        estimated_arrival_window: t.estimated_arrival_window,
        risk_level: t.predicted_risk,
        predicted_water_quality: `Simulated peak index ${t.predicted_peak_concentration}`,
        recommended_action:
          'Demo alert — connect hosted FastAPI backend for persistent authority workflows.',
        status: 'New' as const,
        acknowledged_by: null,
        updated_at: new Date().toISOString(),
      }));

    return evt;
  },

  getAlerts(riverId = 'demo-aurelia'): AlertItem[] {
    return getRuntime(riverId).alerts;
  },

  getDownstreamPrediction(params?: {
    river_id?: string;
    origin_station_id?: string;
    initial_concentration?: number;
    rainfall_mm_hr?: number;
    dam_release_m3_s?: number;
  }): DownstreamPredictionResponse {
    const riverId = params?.river_id || 'demo-aurelia';
    const cfg = SEED[riverId] || SEED['demo-aurelia'];
    const rt = getRuntime(riverId);
    const activeEvt = rt.events.find((e) => e.active);
    const originId =
      params?.origin_station_id ||
      activeEvt?.origin_station_id ||
      cfg.stations[Math.min(2, cfg.stations.length - 1)].id;
    const origin = cfg.stations.find((s) => s.id === originId) || cfg.stations[0];
    const conc0 = params?.initial_concentration || activeEvt?.initial_concentration || 85;
    const rain = params?.rainfall_mm_hr ?? cfg.baseline.rain;
    const dam = params?.dam_release_m3_s ?? cfg.baseline.dam;
    const vMs = computeVelocity(rain, dam);
    const vKmHr = Number((vMs * 3.6).toFixed(2));
    const spanKm = Math.max(...cfg.stations.map((s) => s.km), 110);
    const k = 3.0 / Math.max(spanKm, 100);

    const path = cfg.stations
      .filter((s) => s.km >= origin.km)
      .map((s) => {
        const dist = Number((s.km - origin.km).toFixed(2));
        const conc = Number((conc0 * Math.exp(-k * dist)).toFixed(2));
        return {
          station_id: s.id,
          station_name: s.name,
          river_km: s.km,
          distance_from_origin_km: dist,
          estimated_arrival_hours: Number((dist / Math.max(vKmHr, 0.4)).toFixed(2)),
          predicted_concentration: conc,
          predicted_risk: concToRisk(conc),
        };
      });

    const affectedTowns = cfg.towns
      .filter((t) => t.km >= origin.km)
      .map((t) => {
        const dist = Number((t.km - origin.km).toFixed(2));
        const hrs = dist / Math.max(vKmHr, 0.4);
        const minH = Number(Math.max(0.2, hrs * 0.82).toFixed(1));
        const maxH = Number(Math.max(0.5, hrs * 1.18).toFixed(1));
        const dil = Number(Math.exp(-k * dist).toFixed(3));
        const conc = Number((conc0 * dil).toFixed(2));
        const windowStr =
          maxH >= 72
            ? `${(minH / 24).toFixed(1)}–${(maxH / 24).toFixed(1)} days`
            : `${minH.toFixed(1)}–${maxH.toFixed(1)} hours`;
        return {
          town_id: t.id,
          town_name: t.name,
          river_km: t.km,
          distance_from_origin_km: dist,
          population: t.population,
          estimated_arrival_hours_min: minH,
          estimated_arrival_hours_max: maxH,
          estimated_arrival_window: windowStr,
          predicted_peak_concentration: conc,
          dilution_factor: dil,
          predicted_risk: concToRisk(conc),
          exposure_confidence_note: '±18% hydraulic uncertainty (Static Demo Estimate)',
        };
      });

    const atRisk = affectedTowns.filter((t) =>
      ['moderate', 'high', 'critical'].includes(t.predicted_risk)
    );
    const summary = atRisk.length
      ? `Static demo estimate from ${origin.id} (${cfg.name}): flow speed ${vKmHr} km/h projects ${atRisk[0].town_name} arrival in ${atRisk[0].estimated_arrival_window} (${atRisk[0].predicted_risk.toUpperCase()} risk).`
      : `Under current flow (${vKmHr} km/h), simulated release at ${origin.id} dilutes below moderate thresholds before reaching downstream intakes.`;

    return {
      event_id: activeEvt?.id || null,
      origin_station_id: origin.id,
      origin_station_name: origin.name,
      origin_river_km: origin.km,
      flow_velocity_m_s: vMs,
      flow_velocity_km_hr: vKmHr,
      rainfall_mm_hr: rain,
      dam_release_m3_s: dam,
      downstream_path: path,
      affected_towns: affectedTowns,
      plain_english_summary: summary,
      simulation_disclaimer:
        'STATIC DEMO ESTIMATE — FastAPI backend is not connected; live ML models require a hosted backend.',
    };
  },

  getAIExplanation(riverId = 'demo-aurelia'): AIExplanationResponse {
    const cfg = SEED[riverId] || SEED['demo-aurelia'];
    const rt = getRuntime(riverId);
    const activeEvt = rt.events.find((e) => e.active);
    if (activeEvt) {
      const pred = this.getDownstreamPrediction({ river_id: riverId });
      return {
        has_active_incident: true,
        event_id: activeEvt.id,
        station_id: activeEvt.origin_station_id,
        narrative: `Simulated pollution event active at ${activeEvt.origin_station_id} (${cfg.name}). Connect the FastAPI backend for live Isolation Forest and Random Forest inference.`,
        anomaly: null,
        risk: null,
        downstream_summary: pred.plain_english_summary,
        affected_towns: pred.affected_towns.filter((t) => t.predicted_risk !== 'normal'),
      };
    }
    return {
      has_active_incident: false,
      event_id: null,
      station_id: null,
      narrative: `Displaying static simulated baseline for ${cfg.name} (${cfg.stations.length} stations, ${cfg.towns.length} towns). Connect the FastAPI backend for live ML inference.`,
      anomaly: null,
      risk: null,
      downstream_summary: 'No active contamination plume propagating in static demo.',
      affected_towns: [],
    };
  },

  getSatelliteObservations(): SatelliteObservation[] {
    return [
      {
        id: 'SAT-001',
        observed_at: new Date(Date.now() - 6 * 3600000).toISOString(),
        region_name: 'Upper Pinecrest Reach (km 0-30)',
        chlorophyll_index: 12.4,
        turbidity_index: 5.1,
        surface_temp_c: 18.9,
        plume_detected: false,
        plume_details: 'No surface plume detected.',
        status: 'Verified',
        notes: 'Static demo seed record — clear optical pass.',
        source: 'demo_satellite_record',
        created_by_user_id: 'sat-alpha',
        created_by_team: 'sat-alpha',
      },
      {
        id: 'SAT-002',
        observed_at: new Date(Date.now() - 3 * 3600000).toISOString(),
        region_name: 'Clearwater-Oakridge Corridor (km 35-70)',
        chlorophyll_index: 16.8,
        turbidity_index: 8.4,
        surface_temp_c: 20.2,
        plume_detected: false,
        plume_details: 'Minor tributary sediment suspension.',
        status: 'Under Review',
        notes: 'Static demo seed record — minor sediment suspension.',
        source: 'demo_satellite_record',
        created_by_user_id: 'sat-beta',
        created_by_team: 'sat-beta',
      },
    ];
  },
};
