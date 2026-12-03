import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Droplets,
  FileDown,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ShieldAlert,
  StepForward,
  Zap,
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
import { api } from '../services/api';
import type {
  AIExplanationResponse,
  AlertItem,
  DownstreamPredictionResponse,
  PollutionEvent,
  SensorReading,
  SimulationState,
  Station,
  Town,
} from '../types';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { RiverMapView } from '../components/RiverMapView';

const STATUS_BADGE: Record<string, string> = {
  normal: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  low: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  moderate: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/30',
  high: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  critical: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
};

export function DashboardPage({ onDataRefresh }: { onDataRefresh?: () => void }) {
  const [stations, setStations] = useState<Station[]>([]);
  const [towns, setTowns] = useState<Town[]>([]);
  const [simState, setSimState] = useState<SimulationState | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [events, setEvents] = useState<PollutionEvent[]>([]);
  const [downstream, setDownstream] = useState<DownstreamPredictionResponse | null>(null);
  const [aiExplain, setAiExplain] = useState<AIExplanationResponse | null>(null);
  const [selectedStationId, setSelectedStationId] = useState<string>('ST-03');
  const [stationHistory, setStationHistory] = useState<SensorReading[]>([]);

  // Pollution trigger form
  const [originStation, setOriginStation] = useState('ST-03');
  const [eventType, setEventType] = useState('chemical_spill');
  const [severity, setSeverity] = useState('critical');
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      setError(null);
      const [stRes, twRes, simRes, alRes, evRes, expRes] = await Promise.all([
        api.getStations(),
        api.getTowns(),
        api.getSimulationState(),
        api.getAlerts(),
        api.getEvents(),
        api.getAIExplanation(),
      ]);
      setStations(stRes);
      setTowns(twRes);
      setSimState(simRes);
      setAlerts(alRes);
      setEvents(evRes);
      setAiExplain(expRes);

      if (simRes.active_events.length > 0) {
        const downRes = await api.getDownstreamPrediction();
        setDownstream(downRes);
      } else {
        setDownstream(null);
      }
      onDataRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach RiverGuard API');
    } finally {
      setLoading(false);
    }
  }, [onDataRefresh]);

  const loadHistory = useCallback(async (stationId: string) => {
    try {
      const hist = await api.getStationHistory(stationId, 20);
      setStationHistory(hist);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    loadHistory(selectedStationId);
  }, [selectedStationId, loadHistory, simState?.current_tick]);

  // Auto-step simulation when running
  useEffect(() => {
    if (!simState?.is_running) return;
    const timer = setInterval(async () => {
      try {
        await api.controlSimulation('step');
        await loadAll();
      } catch {
        // ignore transient polling error
      }
    }, 3500);
    return () => clearInterval(timer);
  }, [simState?.is_running, loadAll]);

  const handleControl = async (action: 'start' | 'pause' | 'step' | 'reset') => {
    setActionBusy(true);
    try {
      await api.controlSimulation(action, 42);
      await loadAll();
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
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to trigger pollution event');
    } finally {
      setActionBusy(false);
    }
  };

  const metrics = useMemo(() => {
    const total = stations.length;
    const normal = stations.filter((s) => s.status === 'normal').length;
    const anomalies = stations.filter((s) => s.latest_reading?.anomaly_detected).length;
    const activeEventsCount = simState?.active_events.length || 0;
    const townsAtRisk = towns.filter((t) => t.risk_level !== 'low').length;
    const healthPct = total > 0 ? Math.round((normal / total) * 100) : 100;
    return { total, normal, anomalies, activeEventsCount, townsAtRisk, healthPct };
  }, [stations, simState, towns]);

  const activeHighAlerts = useMemo(
    () => alerts.filter((a) => a.status !== 'Resolved' && (a.risk_level === 'critical' || a.risk_level === 'high')),
    [alerts]
  );

  const chartData = useMemo(
    () =>
      stationHistory.map((r) => ({
        tick: `T${r.simulation_tick}`,
        DO: r.dissolved_oxygen,
        Turbidity: r.turbidity,
        pH: r.ph,
        Temp: r.temperature,
        Cond: Math.round(r.conductivity / 10),
      })),
    [stationHistory]
  );

  if (loading) {
    return (
      <div className="mx-auto max-w-[1440px] p-6 space-y-4">
        <div className="h-24 rounded-2xl bg-slate-900/60 animate-pulse" />
        <div className="h-96 rounded-2xl bg-slate-900/60 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-6">
      {/* Connection Error Banner */}
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-rose-400" />
            <span>Backend Connection Issue: {error}. Ensure FastAPI is running on port 8000.</span>
          </div>
          <button
            onClick={loadAll}
            className="rounded-lg bg-rose-500/20 px-3 py-1 text-xs font-semibold hover:bg-rose-500/30"
          >
            Retry
          </button>
        </div>
      )}

      {/* Emergency Alert Banner */}
      <AnimatePresence>
        {activeHighAlerts.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="glass-panel-danger rounded-2xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-xl bg-rose-500/25 p-2.5 text-rose-400 animate-pulse">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-widest text-rose-400">
                    EARLY WARNING EMERGENCY (SIMULATED)
                  </span>
                  <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
                    {activeHighAlerts.length} Active Town Alert(s)
                  </span>
                </div>
                <p className="mt-1 text-sm text-white font-medium">
                  {activeHighAlerts[0].affected_town_name}: {activeHighAlerts[0].risk_level.toUpperCase()} risk — Estimated arrival in{' '}
                  <span className="text-rose-300 font-bold">{activeHighAlerts[0].estimated_arrival_window}</span>.{' '}
                  {activeHighAlerts[0].recommended_action}
                </p>
              </div>
            </div>
            <a
              href={api.getIncidentPdfUrl(simState?.active_events[0]?.id)}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-600 transition"
            >
              <FileDown className="h-4 w-4" />
              Download Incident PDF
            </a>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Total Stations', value: metrics.total, color: 'text-white' },
          { label: 'Normal Stations', value: metrics.normal, color: 'text-emerald-400' },
          { label: 'Anomalies Detected', value: metrics.anomalies, color: metrics.anomalies > 0 ? 'text-amber-400' : 'text-slate-300' },
          { label: 'Active Events', value: metrics.activeEventsCount, color: metrics.activeEventsCount > 0 ? 'text-rose-400' : 'text-slate-300' },
          { label: 'Towns at Risk', value: metrics.townsAtRisk, color: metrics.townsAtRisk > 0 ? 'text-orange-400' : 'text-emerald-400' },
          { label: 'River Health Index', value: metrics.healthPct, suffix: '%', color: metrics.healthPct >= 80 ? 'text-cyan-300' : 'text-rose-400' },
        ].map((kpi) => (
          <div key={kpi.label} className="glass-panel rounded-xl p-4">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              {kpi.label}
            </div>
            <div className={`mt-1 text-2xl font-bold ${kpi.color}`}>
              <AnimatedCounter value={kpi.value} suffix={kpi.suffix || ''} />
            </div>
          </div>
        ))}
      </div>

      {/* Simulation Control & Pollution Event Launcher */}
      <div className="glass-panel rounded-2xl p-4 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/25 px-2.5 py-1 text-xs font-mono text-cyan-300">
            <Radio className={`h-3.5 w-3.5 ${simState?.is_running ? 'animate-ping' : ''}`} />
            DEMO TICK: {simState?.current_tick ?? 0}
          </span>

          {simState?.is_running ? (
            <button
              disabled={actionBusy}
              onClick={() => handleControl('pause')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/30"
            >
              <Pause className="h-3.5 w-3.5" /> Pause
            </button>
          ) : (
            <button
              disabled={actionBusy}
              onClick={() => handleControl('start')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
            >
              <Play className="h-3.5 w-3.5" /> Start Live Sim
            </button>
          )}

          <button
            disabled={actionBusy}
            onClick={() => handleControl('step')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <StepForward className="h-3.5 w-3.5" /> Step +1 Hr
          </button>

          <button
            disabled={actionBusy}
            onClick={() => handleControl('reset')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>

        {/* Trigger Pollution Event */}
        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
          <select
            value={originStation}
            onChange={(e) => setOriginStation(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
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
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="chemical_spill">Chemical Spill</option>
            <option value="sewage_overflow">Sewage Overflow</option>
            <option value="agricultural_runoff">Agricultural Runoff</option>
            <option value="thermal_discharge">Thermal Discharge</option>
          </select>

          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="moderate">Moderate</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>

          <button
            disabled={actionBusy}
            onClick={handleTriggerPollution}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-rose-500 to-orange-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg shadow-rose-500/20 hover:brightness-110"
          >
            <Zap className="h-3.5 w-3.5" /> Simulate Pollution Event
          </button>
        </div>
      </div>

      {/* Map + AI Explanation */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 glass-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              Interactive River Basin Map (DEMO DATA)
            </h2>
            <span className="text-xs text-slate-400">
              Click any station marker to inspect time-series trends
            </span>
          </div>
          <RiverMapView
            stations={stations}
            towns={towns}
            downstream={downstream}
            selectedStationId={selectedStationId}
            onSelectStation={setSelectedStationId}
          />
        </div>

        {/* AI Incident Explanation & Alerts */}
        <div className="lg:col-span-4 space-y-6">
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BrainCircuit className="h-5 w-5 text-cyan-400" />
                <h2 className="text-sm font-semibold text-white">
                  AI Incident Explanation
                </h2>
              </div>
              <span className="text-[10px] font-mono uppercase text-cyan-300">
                IF + RF + Flow
              </span>
            </div>
            <p className="text-sm text-slate-200 leading-relaxed">
              {aiExplain?.narrative || 'Loading AI assessment...'}
            </p>
            {aiExplain?.downstream_summary && (
              <div className="rounded-xl border border-cyan-500/20 bg-slate-900/70 p-3 text-xs text-slate-300">
                {aiExplain.downstream_summary}
              </div>
            )}
          </div>

          {/* Recent Alerts */}
          <div className="glass-panel rounded-2xl p-5 space-y-3 max-h-[260px] overflow-y-auto">
            <h2 className="text-sm font-semibold text-white">
              Recent Early Warnings ({alerts.length})
            </h2>
            {alerts.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-slate-400 py-4">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                No active town exposure alerts.
              </div>
            ) : (
              <div className="space-y-2.5">
                {alerts.slice(0, 6).map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">
                        {a.affected_town_name}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          STATUS_BADGE[a.risk_level] || STATUS_BADGE.low
                        }`}
                      >
                        {a.risk_level}
                      </span>
                    </div>
                    <div className="text-slate-400">
                      Arrival: <span className="text-cyan-300">{a.estimated_arrival_window}</span> · Status: {a.status}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Water Quality Trends Chart + Latest Sensor Readings Table */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Droplets className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-white">
                Water Quality Trends — {selectedStationId}
              </h2>
            </div>
            <select
              value={selectedStationId}
              onChange={(e) => setSelectedStationId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
            >
              {stations.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id}
                </option>
              ))}
            </select>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="doGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="turbGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f97316" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#f97316" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="tick" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1630',
                    borderColor: '#1e293b',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="DO"
                  name="Dissolved O2 (mg/L)"
                  stroke="#22d3ee"
                  fill="url(#doGrad)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="Turbidity"
                  name="Turbidity (NTU)"
                  stroke="#f97316"
                  fill="url(#turbGrad)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Latest Readings Table */}
        <div className="lg:col-span-7 glass-panel rounded-2xl p-5 space-y-3 overflow-x-auto">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              Live Sensor Network Readings (12 Stations · DEMO DATA)
            </h2>
            <span className="text-xs text-slate-400">
              Events logged: {events.length}
            </span>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3">Station</th>
                <th className="py-2 pr-3">DO (mg/L)</th>
                <th className="py-2 pr-3">Turb (NTU)</th>
                <th className="py-2 pr-3">pH</th>
                <th className="py-2 pr-3">Temp (°C)</th>
                <th className="py-2 pr-3">Cond (µS/cm)</th>
                <th className="py-2">AI Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {stations.map((s) => {
                const r = s.latest_reading;
                return (
                  <tr
                    key={s.id}
                    onClick={() => setSelectedStationId(s.id)}
                    className={`cursor-pointer transition hover:bg-slate-800/40 ${
                      selectedStationId === s.id ? 'bg-cyan-500/10' : ''
                    }`}
                  >
                    <td className="py-2 pr-3 font-medium text-white">
                      <span className="font-mono text-cyan-300">{s.id}</span> · {s.name}
                    </td>
                    <td className="py-2 pr-3 font-mono">{r?.dissolved_oxygen ?? '—'}</td>
                    <td className="py-2 pr-3 font-mono">{r?.turbidity ?? '—'}</td>
                    <td className="py-2 pr-3 font-mono">{r?.ph ?? '—'}</td>
                    <td className="py-2 pr-3 font-mono">{r?.temperature ?? '—'}</td>
                    <td className="py-2 pr-3 font-mono">{r?.conductivity ?? '—'}</td>
                    <td className="py-2">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          STATUS_BADGE[s.status] || STATUS_BADGE.normal
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
