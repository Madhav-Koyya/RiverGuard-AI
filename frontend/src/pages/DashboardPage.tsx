import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  FileDown,
  Pause,
  Play,
  RotateCcw,
  StepForward,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, IS_API_CONFIGURED } from '../services/api';
import type {
  AIExplanationResponse,
  AlertItem,
  DownstreamPredictionResponse,
  SensorReading,
  SimulationState,
  Station,
  Town,
} from '../types';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { RiverMapView, type SelectedMapItem } from '../components/RiverMapView';
import { INDIAN_RIVERS, type RiverDefinition } from '../data/indianRivers';

const DEMO_BASIN: RiverDefinition = {
  id: 'demo-aurelia',
  name: 'Aurelia River (Simulated Demo)',
  basin: 'Aurelia Demo Basin',
  states: ['Simulated Demo Region'],
  lengthKm: 110,
  isDemo: true,
  geometrySource: 'Simulated Demo Coordinates',
  bounds: [
    [29.78, 78.12],
    [30.15, 78.74],
  ],
  segments: [],
};

const ALL_RIVERS: RiverDefinition[] = [DEMO_BASIN, ...INDIAN_RIVERS];

const SEVERITY_BADGE: Record<string, string> = {
  normal: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
  low: 'bg-sky-500/10 text-sky-300 border-sky-500/25',
  moderate: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  high: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
  critical: 'bg-red-500/15 text-red-400 border-red-500/35',
  unknown: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
};

export function DashboardPage({ onDataRefresh }: { onDataRefresh?: () => void }) {
  const [stations, setStations] = useState<Station[]>([]);
  const [towns, setTowns] = useState<Town[]>([]);
  const [simState, setSimState] = useState<SimulationState | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [downstream, setDownstream] = useState<DownstreamPredictionResponse | null>(null);
  const [aiExplain, setAiExplain] = useState<AIExplanationResponse | null>(null);
  const [selectedStationId, setSelectedStationId] = useState<string>('ST-03');
  const [selectedRiverId, setSelectedRiverId] = useState<string>('demo-aurelia');
  const [selectedMapItem, setSelectedMapItem] = useState<SelectedMapItem>({
    type: 'station',
    id: 'ST-03',
  });
  const [stationHistory, setStationHistory] = useState<SensorReading[]>([]);

  const activeRiver = useMemo(
    () => ALL_RIVERS.find((r) => r.id === selectedRiverId) || DEMO_BASIN,
    [selectedRiverId]
  );

  // Simulation controls
  const [originStation, setOriginStation] = useState('ST-03');
  const [eventType, setEventType] = useState('chemical_spill');
  const [severity, setSeverity] = useState('critical');
  const [chartMode, setChartMode] = useState<'oxygen_turb' | 'ph_temp' | 'conductivity'>('oxygen_turb');
  const [showAllStations, setShowAllStations] = useState(false);

  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async (riverIdToLoad = selectedRiverId) => {
    try {
      setError(null);
      const [stRes, twRes, simRes, alRes, expRes] = await Promise.all([
        api.getStations(riverIdToLoad),
        api.getTowns(riverIdToLoad),
        api.getSimulationState(riverIdToLoad),
        api.getAlerts(undefined, riverIdToLoad),
        api.getAIExplanation(riverIdToLoad),
      ]);
      setStations(stRes);
      setTowns(twRes);
      setSimState(simRes);
      setAlerts(alRes);
      setAiExplain(expRes);

      if (stRes.length > 0) {
        const defaultPick = stRes[Math.min(2, stRes.length - 1)].id;
        setOriginStation((prev) =>
          stRes.some((s) => s.id === prev) ? prev : defaultPick
        );
        setSelectedStationId((prev) =>
          stRes.some((s) => s.id === prev) ? prev : defaultPick
        );
        setSelectedMapItem((prev) =>
          prev.type === 'station' && stRes.some((s) => s.id === prev.id)
            ? prev
            : prev.type === 'town' && twRes.some((t) => t.id === prev.id)
            ? prev
            : { type: 'station', id: defaultPick }
        );
      }

      if (simRes.active_events.length > 0) {
        const downRes = await api.getDownstreamPrediction({ river_id: riverIdToLoad });
        setDownstream(downRes);
      } else {
        setDownstream(null);
      }
      onDataRefresh?.();
    } catch (err) {
      setStations([]);
      setTowns([]);
      setAlerts([]);
      setDownstream(null);
      setAiExplain(null);
      setError(
        err instanceof Error
          ? `Failed to load demo dataset for ${riverIdToLoad}: ${err.message}`
          : 'Unable to reach RiverGuard API'
      );
    } finally {
      setLoading(false);
    }
  }, [selectedRiverId, onDataRefresh]);

  const handleRiverChange = (newRiverId: string) => {
    // Clear old river data immediately before loading the new river
    setStations([]);
    setTowns([]);
    setAlerts([]);
    setDownstream(null);
    setAiExplain(null);
    setStationHistory([]);
    setSelectedRiverId(newRiverId);
  };

  const loadHistory = useCallback(async (stationId: string) => {
    if (!stationId) return;
    try {
      const hist = await api.getStationHistory(stationId, 20);
      setStationHistory(hist);
    } catch {
      setStationHistory([]);
    }
  }, []);

  useEffect(() => {
    loadAll(selectedRiverId);
  }, [selectedRiverId, loadAll]);

  useEffect(() => {
    if (stations.some((s) => s.id === selectedStationId)) {
      loadHistory(selectedStationId);
    }
  }, [selectedStationId, stations, loadHistory, simState?.current_tick]);

  useEffect(() => {
    if (!simState?.is_running) return;
    const timer = setInterval(async () => {
      try {
        await api.controlSimulation('step', 42, selectedRiverId);
        await loadAll(selectedRiverId);
      } catch {
        // ignore transient polling error
      }
    }, 3500);
    return () => clearInterval(timer);
  }, [simState?.is_running, selectedRiverId, loadAll]);

  const handleControl = async (action: 'start' | 'pause' | 'step' | 'reset') => {
    setActionBusy(true);
    try {
      await api.controlSimulation(action, 42, selectedRiverId);
      await loadAll(selectedRiverId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation control failed');
    } finally {
      setActionBusy(false);
    }
  };

  const handleTriggerPollution = async () => {
    setActionBusy(true);
    try {
      await api.triggerPollutionEvent({
        origin_station_id: originStation,
        event_type: eventType,
        severity,
      });
      setSelectedStationId(originStation);
      setSelectedMapItem({ type: 'station', id: originStation });
      await loadAll(selectedRiverId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to trigger pollution event');
    } finally {
      setActionBusy(false);
    }
  };

  const unresolvedAlerts = useMemo(
    () => alerts.filter((a) => a.status !== 'Resolved'),
    [alerts]
  );

  const summary = useMemo(() => {
    const total = stations.length;
    const activeAlerts = unresolvedAlerts.length;
    const townsAtRisk = towns.filter((t) =>
      ['moderate', 'high', 'critical'].includes(t.risk_level)
    ).length;
    const hasCritical =
      stations.some((s) => s.status === 'critical') ||
      unresolvedAlerts.some((a) => a.risk_level === 'critical');
    const hasWarning =
      stations.some((s) => s.status === 'moderate' || s.status === 'high') ||
      unresolvedAlerts.length > 0;

    const statusLabel = hasCritical ? 'Critical' : hasWarning ? 'Warning' : 'Normal';
    const statusColor = hasCritical
      ? 'text-red-400'
      : hasWarning
      ? 'text-amber-400'
      : 'text-emerald-400';

    return { total, activeAlerts, townsAtRisk, statusLabel, statusColor };
  }, [stations, towns, unresolvedAlerts]);

  const latestAlert = unresolvedAlerts[0] || null;

  const visibleStations = useMemo(() => {
    if (showAllStations) return stations;
    const flagged = stations.filter(
      (s) => s.status !== 'normal' || s.latest_reading?.anomaly_detected
    );
    return flagged.length > 0 ? flagged : stations.slice(0, 5);
  }, [stations, showAllStations]);

  const chartData = useMemo(
    () =>
      stationHistory.map((r) => ({
        tick: `T${r.simulation_tick}`,
        DO: r.dissolved_oxygen,
        Turbidity: r.turbidity,
        pH: r.ph,
        Temp: r.temperature,
        Cond: r.conductivity,
      })),
    [stationHistory]
  );

  if (loading) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-20 rounded-xl bg-slate-900/60 animate-pulse" />
          ))}
        </div>
        <div className="h-[520px] rounded-xl bg-slate-900/60 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-6">
      {error && (
        <div className="rounded-xl border border-red-500/35 bg-red-950/30 px-4 py-3 text-xs text-red-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
            <span>Backend Connection Issue: {error}</span>
          </div>
          <button
            onClick={() => loadAll(selectedRiverId)}
            className="rounded-md border border-red-500/30 px-2.5 py-1 font-medium hover:bg-red-500/15"
          >
            Retry
          </button>
        </div>
      )}

      {/* TOP SUMMARY: 4 Focused KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="glass-panel rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-400">Active Pollution Alerts</div>
          <div className={`mt-1.5 text-2xl font-semibold ${summary.activeAlerts > 0 ? 'text-red-400' : 'text-white'}`}>
            <AnimatedCounter value={summary.activeAlerts} />
          </div>
        </div>

        <div className="glass-panel rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-400">Monitoring Stations Online</div>
          <div className="mt-1.5 text-2xl font-semibold text-white">
            <AnimatedCounter value={summary.total} />{' '}
            <span className="text-sm font-normal text-slate-500">/ {summary.total}</span>
          </div>
        </div>

        <div className="glass-panel rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-400">Towns Potentially at Risk</div>
          <div className={`mt-1.5 text-2xl font-semibold ${summary.townsAtRisk > 0 ? 'text-amber-400' : 'text-white'}`}>
            <AnimatedCounter value={summary.townsAtRisk} />
          </div>
        </div>

        <div className="glass-panel rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-400">Water-Quality Status</div>
          <div className={`mt-1.5 text-2xl font-semibold ${summary.statusColor}`}>
            {summary.statusLabel}
          </div>
        </div>
      </div>

      {/* COMPACT SIMULATION CONTROLS */}
      <div className="glass-panel rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono text-slate-400 mr-1">
            SIM TICK {simState?.current_tick ?? 0}
          </span>
          <button
            disabled={actionBusy}
            onClick={() => handleControl(simState?.is_running ? 'pause' : 'start')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/40 hover:text-cyan-300 transition-colors"
          >
            {simState?.is_running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {simState?.is_running ? 'Pause' : 'Start Live'}
          </button>
          <button
            disabled={actionBusy}
            onClick={() => handleControl('step')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
          >
            <StepForward className="h-3.5 w-3.5" /> Step +1h
          </button>
          <button
            disabled={actionBusy}
            onClick={() => handleControl('reset')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={originStation}
            onChange={(e) => setOriginStation(e.target.value)}
            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500/40 focus:outline-none"
          >
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id} · {s.name}
              </option>
            ))}
          </select>
          <select
            value={eventType}
            onChange={(e) => setEventType(e.target.value)}
            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500/40 focus:outline-none"
          >
            <option value="chemical_spill">Chemical Spill</option>
            <option value="sewage_overflow">Sewage Overflow</option>
            <option value="agricultural_runoff">Agricultural Runoff</option>
            <option value="thermal_discharge">Thermal Discharge</option>
          </select>
          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500/40 focus:outline-none"
          >
            <option value="moderate">Moderate</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
          <button
            disabled={actionBusy}
            onClick={handleTriggerPollution}
            className="rounded-lg bg-cyan-500/15 border border-cyan-500/40 px-3.5 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25 transition-colors"
          >
            Simulate Pollution Event
          </button>
        </div>
      </div>

      {/* MAIN SECTION: River Selector + Large Map + Focused Intelligence Side Panel */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 glass-panel rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <label
                htmlFor="river-selector"
                className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
              >
                SELECT RIVER
              </label>
              <select
                id="river-selector"
                value={selectedRiverId}
                onChange={(e) => handleRiverChange(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-cyan-200 focus:border-cyan-500/50 focus:outline-none"
              >
                <optgroup label="Simulated Basins">
                  <option value={DEMO_BASIN.id}>{DEMO_BASIN.name}</option>
                  {INDIAN_RIVERS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[10px] font-mono font-semibold text-cyan-300">
                SIMULATED DEMO DATA
              </span>
              <span className="text-[11px] text-slate-400">
                {stations.length} stations · {towns.length} towns ·{' '}
                {simState?.is_running ? 'Live Running' : 'Paused'} (T{simState?.current_tick ?? 0})
              </span>
            </div>
          </div>

          <RiverMapView
            stations={stations}
            towns={towns}
            downstream={downstream}
            activeEvents={simState?.active_events || []}
            selectedRiver={activeRiver}
            selectedItem={selectedMapItem}
            onSelectStation={(id) => {
              setSelectedStationId(id);
              setSelectedMapItem({ type: 'station', id });
            }}
            onSelectTown={(id) => setSelectedMapItem({ type: 'town', id })}
          />
        </div>

        {/* SIDE PANEL */}
        <div className="lg:col-span-4 space-y-4">
          {/* River Information Panel */}
          <div className="glass-panel rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                River Information
              </h2>
              <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-cyan-300">
                SIMULATED DEMO DATA
              </span>
            </div>
            <div className="text-sm font-semibold text-white">{activeRiver.name}</div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs pt-1">
              <div>
                <span className="block text-[10px] text-slate-500">River Basin</span>
                <span className="text-slate-200">{activeRiver.basin}</span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-500">Simulation Status</span>
                <span className="text-slate-200">
                  {simState?.is_running ? 'Running' : 'Paused'} · {summary.statusLabel}
                </span>
              </div>
              <div className="col-span-2">
                <span className="block text-[10px] text-slate-500">States / Region</span>
                <span className="text-slate-300">{activeRiver.states.join(', ')}</span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-500">Monitoring Stations</span>
                <span className="font-mono text-slate-200">{stations.length} (Demo)</span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-500">Downstream Towns</span>
                <span className="font-mono text-slate-200">{towns.length} · Alerts: {summary.activeAlerts}</span>
              </div>
            </div>
          </div>
          {/* 1. Latest Pollution Alert */}
          <div className={`rounded-xl p-4 space-y-2.5 ${latestAlert ? 'glass-panel-danger' : 'glass-panel'}`}>
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Latest Pollution Alert
              </h2>
              {latestAlert ? (
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${SEVERITY_BADGE[latestAlert.risk_level] || SEVERITY_BADGE.moderate}`}>
                  {latestAlert.risk_level}
                </span>
              ) : (
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${SEVERITY_BADGE.normal}`}>
                  Normal
                </span>
              )}
            </div>

            {latestAlert ? (
              <div className="space-y-2 text-xs">
                <div className="font-medium text-white">
                  {latestAlert.affected_town_name} — {latestAlert.pollution_source}
                </div>
                <div className="text-slate-300">
                  Est. Arrival: <span className="font-mono text-white">{latestAlert.estimated_arrival_window}</span>
                </div>
                <div className="text-slate-400 leading-relaxed">
                  {latestAlert.recommended_action}
                </div>
                {aiExplain?.anomaly?.parameter_deviations &&
                  Object.keys(aiExplain.anomaly.parameter_deviations).length > 0 && (
                    <div className="pt-2 border-t border-red-500/20 space-y-0.5 text-[11px] font-mono text-slate-300">
                      {Object.entries(aiExplain.anomaly.parameter_deviations).map(([k, desc]) => (
                        <div key={k}>• {k.replace('_', ' ')}: {desc}</div>
                      ))}
                    </div>
                  )}
                <div className="pt-1">
                  {IS_API_CONFIGURED ? (
                    <a
                      href={api.getIncidentPdfUrl(simState?.active_events[0]?.id)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-cyan-300 hover:underline"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      Export Incident PDF
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                      <FileDown className="h-3.5 w-3.5" />
                      PDF export requires FastAPI backend
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                No active contamination alerts. All downstream town intakes are within normal baseline limits.
              </p>
            )}
          </div>

          {/* 2. AI Risk Classification & Downstream Impact */}
          <div className="glass-panel rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                AI Assessment &amp; Downstream Impact
              </h2>
              <span className="text-[10px] font-mono text-slate-500">IF · RF · Flow</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {aiExplain?.narrative || 'Evaluating latest basin readings...'}
            </p>
            {aiExplain?.downstream_summary && (
              <p className="text-[11px] text-slate-400 border-t border-slate-800 pt-2">
                {aiExplain.downstream_summary}
              </p>
            )}
          </div>

          {/* 3. Selected Station / Town Readings */}
          <div className="glass-panel rounded-xl p-4 space-y-2.5">
            {selectedMapItem.type === 'station' ? (() => {
              const st = stations.find((s) => s.id === selectedMapItem.id) || stations[0];
              if (!st) return null;
              const r = st.latest_reading;
              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Station {st.id} · km {st.river_km}
                      </div>
                      <h3 className="text-sm font-semibold text-white">{st.name}</h3>
                    </div>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${SEVERITY_BADGE[st.status] || SEVERITY_BADGE.normal}`}>
                      {st.status}
                    </span>
                  </div>
                  {r ? (
                    <div className="space-y-2 text-xs">
                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-900/80 p-2.5 font-mono">
                        <div><span className="block text-[10px] text-slate-500">DO</span>{r.dissolved_oxygen}</div>
                        <div><span className="block text-[10px] text-slate-500">Turb</span>{r.turbidity}</div>
                        <div><span className="block text-[10px] text-slate-500">pH</span>{r.ph}</div>
                        <div><span className="block text-[10px] text-slate-500">Temp</span>{r.temperature}°C</div>
                        <div className="col-span-2"><span className="block text-[10px] text-slate-500">Conductivity</span>{r.conductivity} µS/cm</div>
                      </div>
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>Anomaly: {r.anomaly_detected ? `Yes (${r.anomaly_score.toFixed(2)})` : `No (${r.anomaly_score.toFixed(2)})`}</span>
                        <span>Updated: {new Date(r.timestamp).toLocaleTimeString()}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400">No readings recorded.</div>
                  )}
                </>
              );
            })() : (() => {
              const tw = towns.find((t) => t.id === selectedMapItem.id);
              if (!tw) return null;
              const pred = downstream?.affected_towns.find((p) => p.town_id === tw.id);
              const risk = pred ? pred.predicted_risk : tw.risk_level;
              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Town Intake · Pop {tw.population.toLocaleString()}
                      </div>
                      <h3 className="text-sm font-semibold text-white">{tw.name}</h3>
                    </div>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${SEVERITY_BADGE[risk] || SEVERITY_BADGE.normal}`}>
                      {risk}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-900/80 p-2.5 text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Distance:</span>
                      <span className="font-mono text-white">
                        {pred ? `${pred.distance_from_origin_km} km downstream` : `km ${tw.river_km}`}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Est. Arrival:</span>
                      <span className="font-mono text-cyan-300">
                        {pred ? pred.estimated_arrival_window : 'Unavailable (no active plume)'}
                      </span>
                    </div>
                    {tw.risk_reason && (
                      <div className="pt-1 border-t border-slate-800 text-[11px] text-slate-300">
                        {tw.risk_reason}
                      </div>
                    )}
                    {tw.data_status && (
                      <div className="text-[10px] font-mono text-slate-500">
                        Source: {tw.data_status} {tw.governing_station_id ? `(${tw.governing_station_id})` : ''}
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      </div>

      {/* BOTTOM SECTION: Recent Monitoring Activity + Compact Trend Chart */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 glass-panel rounded-xl p-4 space-y-3 overflow-x-auto">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              Recent Monitoring Activity
            </h2>
            <button
              type="button"
              onClick={() => setShowAllStations((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              {showAllStations ? (
                <>Show Priority Only <ChevronUp className="h-3.5 w-3.5" /></>
              ) : (
                <>Show All {stations.length} Stations <ChevronDown className="h-3.5 w-3.5" /></>
              )}
            </button>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3 font-medium">Station</th>
                <th className="py-2 pr-3 font-medium">DO</th>
                <th className="py-2 pr-3 font-medium">Turb</th>
                <th className="py-2 pr-3 font-medium">pH</th>
                <th className="py-2 pr-3 font-medium">Cond</th>
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {visibleStations.map((s) => {
                const r = s.latest_reading;
                return (
                  <tr
                    key={s.id}
                    onClick={() => {
                      setSelectedStationId(s.id);
                      setSelectedMapItem({ type: 'station', id: s.id });
                    }}
                    className={`cursor-pointer transition-colors hover:bg-slate-800/40 ${
                      selectedStationId === s.id ? 'bg-slate-800/50' : ''
                    }`}
                  >
                    <td className="py-2 pr-3 text-slate-200">
                      <span className="font-mono text-cyan-400">{s.id}</span> · {s.name}
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-300">{r?.dissolved_oxygen ?? '—'}</td>
                    <td className="py-2 pr-3 font-mono text-slate-300">{r?.turbidity ?? '—'}</td>
                    <td className="py-2 pr-3 font-mono text-slate-300">{r?.ph ?? '—'}</td>
                    <td className="py-2 pr-3 font-mono text-slate-300">{r?.conductivity ?? '—'}</td>
                    <td className="py-2">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase ${SEVERITY_BADGE[s.status] || SEVERITY_BADGE.normal}`}>
                        {s.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-5 glass-panel rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">
              Trend — {selectedStationId}
            </h2>
            <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
              {[
                { id: 'oxygen_turb', label: 'DO / Turb' },
                { id: 'ph_temp', label: 'pH / Temp' },
                { id: 'conductivity', label: 'Cond' },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => setChartMode(m.id as typeof chartMode)}
                  className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                    chartMode === m.id ? 'bg-slate-800 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="doMinGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="turbMinGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="tick" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1222',
                    borderColor: '#1e293b',
                    fontSize: '12px',
                  }}
                />
                {chartMode === 'oxygen_turb' && (
                  <>
                    <Area type="monotone" dataKey="DO" name="Dissolved O2 (mg/L)" stroke="#22d3ee" fill="url(#doMinGrad)" strokeWidth={1.8} />
                    <Area type="monotone" dataKey="Turbidity" name="Turbidity (NTU)" stroke="#f59e0b" fill="url(#turbMinGrad)" strokeWidth={1.8} />
                  </>
                )}
                {chartMode === 'ph_temp' && (
                  <>
                    <Area type="monotone" dataKey="pH" name="pH Level" stroke="#38bdf8" fill="url(#doMinGrad)" strokeWidth={1.8} />
                    <Area type="monotone" dataKey="Temp" name="Temperature (°C)" stroke="#f59e0b" fill="url(#turbMinGrad)" strokeWidth={1.8} />
                  </>
                )}
                {chartMode === 'conductivity' && (
                  <Area type="monotone" dataKey="Cond" name="Conductivity (µS/cm)" stroke="#22d3ee" fill="url(#doMinGrad)" strokeWidth={1.8} />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
