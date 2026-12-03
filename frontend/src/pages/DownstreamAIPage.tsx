import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  Droplets,
  Play,
  Sliders,
  Waves,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, IS_API_CONFIGURED } from '../services/api';
import { INDIAN_RIVERS, type RiverDefinition } from '../data/indianRivers';
import { RiverMapView } from '../components/RiverMapView';
import type {
  AnomalyCheckResponse,
  DownstreamPredictionResponse,
  RiskClassificationResponse,
  Station,
  Town,
} from '../types';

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

const RISK_PILL: Record<string, string> = {
  normal: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
  low: 'bg-sky-500/10 text-sky-300 border-sky-500/25',
  moderate: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  high: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
  critical: 'bg-red-500/15 text-red-400 border-red-500/35',
  unknown: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
};

export function DownstreamAIPage() {
  const [selectedRiverId, setSelectedRiverId] = useState<string>('demo-aurelia');
  const [stations, setStations] = useState<Station[]>([]);
  const [towns, setTowns] = useState<Town[]>([]);
  const [originStation, setOriginStation] = useState('ST-03');
  const [concentration, setConcentration] = useState(110);
  const [rainfall, setRainfall] = useState(12);
  const [damRelease, setDamRelease] = useState(65);
  const [prediction, setPrediction] = useState<DownstreamPredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [showJudgeGuide, setShowJudgeGuide] = useState(false);

  // Live ML Model Tester
  const [doVal, setDoVal] = useState(3.2);
  const [turbVal, setTurbVal] = useState(88);
  const [phVal, setPhVal] = useState(5.4);
  const [tempVal, setTempVal] = useState(26.5);
  const [condVal, setCondVal] = useState(1150);
  const [anomalyRes, setAnomalyRes] = useState<AnomalyCheckResponse | null>(null);
  const [riskRes, setRiskRes] = useState<RiskClassificationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeRiver = useMemo(
    () => ALL_RIVERS.find((r) => r.id === selectedRiverId) || DEMO_BASIN,
    [selectedRiverId]
  );

  const loadRiverData = useCallback(async (riverId: string) => {
    setError(null);
    setStations([]);
    setTowns([]);
    setPrediction(null);
    try {
      const [st, tw, sim] = await Promise.all([
        api.getStations(riverId),
        api.getTowns(riverId),
        api.getSimulationState(riverId),
      ]);
      setStations(st);
      setTowns(tw);
      setRainfall(sim.rainfall_mm_hr);
      setDamRelease(sim.dam_release_m3_s);
      if (st.length > 0) {
        const pick = st[Math.min(2, st.length - 1)].id;
        setOriginStation(pick);
        const res = await api.getDownstreamPrediction({
          river_id: riverId,
          origin_station_id: pick,
          initial_concentration: concentration,
          rainfall_mm_hr: sim.rainfall_mm_hr,
          dam_release_m3_s: sim.dam_release_m3_s,
        });
        setPrediction(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load river downstream model');
    }
  }, []);

  const runDownstream = useCallback(async () => {
    if (!originStation) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDownstreamPrediction({
        river_id: selectedRiverId,
        origin_station_id: originStation,
        initial_concentration: concentration,
        rainfall_mm_hr: rainfall,
        dam_release_m3_s: damRelease,
      });
      setPrediction(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Downstream prediction failed');
    } finally {
      setLoading(false);
    }
  }, [selectedRiverId, originStation, concentration, rainfall, damRelease]);

  const runMLCheck = async () => {
    try {
      const payload = {
        dissolved_oxygen: doVal,
        turbidity: turbVal,
        ph: phVal,
        temperature: tempVal,
        conductivity: condVal,
        station_id: originStation,
      };
      const [anom, risk] = await Promise.all([
        api.checkAnomaly(payload),
        api.classifyRisk(payload),
      ]);
      setAnomalyRes(anom);
      setRiskRes(risk);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ML evaluation failed');
    }
  };

  useEffect(() => {
    loadRiverData(selectedRiverId);
    if (IS_API_CONFIGURED) {
      runMLCheck();
    }
  }, [selectedRiverId]);

  const syntheticEvents = useMemo(
    () =>
      stations.some((s) => s.id === originStation)
        ? [
            {
              id: 'PREVIEW',
              origin_station_id: originStation,
              event_type: 'what_if_preview',
              severity: 'high',
              initial_concentration: concentration,
              started_at: new Date().toISOString(),
              started_tick: 0,
              active: true,
              description: 'What-if downstream travel preview',
            },
          ]
        : [],
    [stations, originStation, concentration]
  );

  const fourSteps = [
    {
      step: 'STEP 1 – Detect Pollution',
      desc: 'Our monitoring stations identify unusual changes in water quality.',
    },
    {
      step: 'STEP 2 – Understand River Flow',
      desc: "The system checks the river's flow direction and speed, along with available rainfall and dam-release information.",
    },
    {
      step: 'STEP 3 – Predict Affected Towns',
      desc: 'The system estimates which towns are connected downstream and could receive the polluted water.',
    },
    {
      step: 'STEP 4 – Estimate Arrival Time',
      desc: 'It estimates how long the water may take to reach each town, helping authorities prepare earlier.',
    },
  ];

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-6">
      {/* Plain-English Hero Header */}
      <div className="glass-panel rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1.5 max-w-3xl">
            <h1 className="text-2xl font-bold text-white">
              Where Could Pollution Travel Next?
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              When pollution enters a river, it moves with the flowing water. RiverGuard estimates
              which downstream towns could be affected and approximately how much time authorities
              may have to prepare.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="downstream-river-select" className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              SELECT RIVER
            </label>
            <select
              id="downstream-river-select"
              value={selectedRiverId}
              onChange={(e) => setSelectedRiverId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-cyan-200 focus:border-cyan-500/50 focus:outline-none"
            >
              <option value={DEMO_BASIN.id}>{DEMO_BASIN.name}</option>
              {INDIAN_RIVERS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 4 Simple Steps */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 pt-2">
          {fourSteps.map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-1"
            >
              <div className="text-xs font-semibold text-cyan-300">{item.step}</div>
              <p className="text-xs text-slate-300 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Visual Downstream Map + Controls */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 glass-panel rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">
              Downstream Path &amp; Affected Towns Map
            </h2>
            <span className="text-[11px] text-cyan-300 font-mono">
              SIMULATED DEMO DATA · {activeRiver.name} · Origin: {originStation}
            </span>
          </div>
          <RiverMapView
            stations={stations}
            towns={towns}
            downstream={prediction}
            activeEvents={syntheticEvents}
            selectedRiver={activeRiver}
            onSelectStation={(id) => setOriginStation(id)}
            heightClass="h-[380px] sm:h-[460px]"
          />
        </div>

        {/* River-Flow & Release Controls */}
        <div className="lg:col-span-4 glass-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-cyan-300">
              <Sliders className="h-4 w-4" />
              <h2 className="text-sm font-semibold text-white">
                River-Flow Scenario Inputs
              </h2>
            </div>
            <span className="text-[10px] font-mono text-cyan-300">SIMULATED</span>
          </div>

          {stations.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-xs text-slate-400">
              Loading monitoring stations for {activeRiver.name}...
            </div>
          ) : (
            <>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">Pollution Detection Station</label>
                  <select
                    value={originStation}
                    onChange={(e) => setOriginStation(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100"
                  >
                    {stations.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id} — {s.name} (km {s.river_km})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="flex justify-between text-slate-400 mb-1">
                    <span>Release Strength (Index)</span>
                    <span className="font-mono text-cyan-300">{concentration}</span>
                  </label>
                  <input
                    type="range"
                    min={20}
                    max={200}
                    value={concentration}
                    onChange={(e) => setConcentration(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </div>

                <div>
                  <label className="flex justify-between text-slate-400 mb-1">
                    <span>Rainfall (mm/hr)</span>
                    <span className="font-mono text-cyan-300">{rainfall} mm/hr</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={rainfall}
                    onChange={(e) => setRainfall(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </div>

                <div>
                  <label className="flex justify-between text-slate-400 mb-1">
                    <span>Dam Discharge (m³/s)</span>
                    <span className="font-mono text-cyan-300">{damRelease} m³/s</span>
                  </label>
                  <input
                    type="range"
                    min={10}
                    max={300}
                    value={damRelease}
                    onChange={(e) => setDamRelease(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </div>
              </div>

              <button
                onClick={runDownstream}
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500/20 border border-cyan-500/40 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
              >
                <Play className="h-3.5 w-3.5" />
                {loading ? 'Recalculating...' : 'Update Downstream Estimate'}
              </button>

              {prediction && (
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-300 space-y-2">
                  <div className="grid grid-cols-3 gap-2 text-center border-b border-slate-800 pb-2">
                    <div>
                      <div className="text-[10px] text-slate-400">River Speed</div>
                      <div className="font-mono font-semibold text-cyan-300">
                        {prediction.flow_velocity_km_hr} km/h
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Rainfall</div>
                      <div className="font-mono font-semibold text-slate-200">
                        {prediction.rainfall_mm_hr} mm/h
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Dam Flow</div>
                      <div className="font-mono font-semibold text-slate-200">
                        {prediction.dam_release_m3_s} m³/s
                      </div>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed">{prediction.plain_english_summary}</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Simple Downstream Impact Panel */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 glass-panel rounded-xl p-5 overflow-x-auto space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Downstream Impact Panel
              </h2>
              <p className="text-[11px] text-slate-400">
                Data used: Station connectivity, flow speed, rainfall, dam discharge · Uncertainty: ±18% travel-time range
              </p>
            </div>
          </div>

          {!prediction ? (
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-400">
              Unable to estimate downstream town arrival times for {activeRiver.name}.
            </div>
          ) : prediction.affected_towns.length === 0 ? (
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-400">
              No towns are located downstream of {prediction.origin_station_id}.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3 font-medium">Town</th>
                  <th className="py-2 pr-3 font-medium">Estimated arrival</th>
                  <th className="py-2 pr-3 font-medium">Risk</th>
                  <th className="py-2 font-medium">Why</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {prediction.affected_towns.map((t) => {
                  const isThreat = ['moderate', 'high', 'critical'].includes(t.predicted_risk);
                  return (
                    <tr key={t.town_id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-white">{t.town_name}</div>
                        <div className="text-[10px] text-slate-500">
                          {t.distance_from_origin_km} km downstream · Pop {t.population.toLocaleString()}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-cyan-300">
                        <div>{t.estimated_arrival_window}</div>
                        <div className="text-[10px] text-slate-500">±18% uncertainty</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            RISK_PILL[t.predicted_risk] || RISK_PILL.normal
                          }`}
                        >
                          {t.predicted_risk}
                        </span>
                      </td>
                      <td className="py-2.5 text-[11px] text-slate-300 max-w-xs">
                        {isThreat
                          ? `Potential risk because ${t.town_name} is located ${t.distance_from_origin_km} km downstream of ${prediction.origin_station_id} (est. peak index ${t.predicted_peak_concentration}).`
                          : `Located ${t.distance_from_origin_km} km downstream, but river dilution (${t.dilution_factor}x) is projected to keep concentration low.`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Route Concentration Decay Chart */}
        <div className="lg:col-span-5 glass-panel rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Waves className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">
              Monitoring Stations Along Route
            </h2>
          </div>
          {!prediction ? (
            <div className="h-[220px] flex items-center justify-center text-xs text-slate-500">
              Unable to estimate route decay.
            </div>
          ) : (
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={prediction.downstream_path}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="station_id" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b1222',
                      borderColor: '#1e293b',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="predicted_concentration"
                    name="Projected Conc. Index"
                    fill="#22d3ee"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Transparent Separation of Models */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Transparent System Components (What Is AI vs. Physics)
            </h2>
            <p className="text-xs text-slate-400">
              RiverGuard separates machine learning detection from hydrological flow physics.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 space-y-1">
            <div className="font-semibold text-cyan-300">1. AI Anomaly Detection</div>
            <div className="text-[11px] text-slate-400 font-mono">IsolationForest</div>
            <p className="text-slate-300">Identifies unusual sensor readings compared to normal river baseline.</p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 space-y-1">
            <div className="font-semibold text-sky-300">2. Water-Quality Classification</div>
            <div className="text-[11px] text-slate-400 font-mono">RandomForestClassifier</div>
            <p className="text-slate-300">Assesses water-quality risk (Low, Moderate, High, Critical) from 5 parameters.</p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 space-y-1">
            <div className="font-semibold text-emerald-300">3. River-Flow Calculation</div>
            <div className="text-[11px] text-slate-400 font-mono">Hydraulic Velocity Formula</div>
            <p className="text-slate-300">Estimates how fast water travels using rainfall and dam release rates.</p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 space-y-1">
            <div className="font-semibold text-amber-300">4. Downstream Impact Prediction</div>
            <div className="text-[11px] text-slate-400 font-mono">1D Advection–Dilution</div>
            <p className="text-slate-300">Estimates which downstream towns could be affected, concentration decay, and arrival windows.</p>
          </div>
        </div>
      </div>

      {/* Expandable Section for Judges */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowJudgeGuide((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-slate-900/40 transition-colors"
        >
          <div className="flex items-center gap-2">
            <Droplets className="h-4 w-4 text-cyan-400" />
            <span className="text-sm font-semibold text-white">
              How does Downstream Prediction work?
            </span>
          </div>
          {showJudgeGuide ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {showJudgeGuide && (
          <div className="px-5 pb-5 pt-1 space-y-4 border-t border-slate-800 text-xs text-slate-300">
            <div className="flex flex-wrap items-center gap-2 pt-3">
              {[
                '1. Station flags anomaly',
                '2. Check river flow speed',
                '3. Follow downstream path',
                '4. Compute town arrival ±18%',
              ].map((node, idx) => (
                <div key={node} className="flex items-center gap-2">
                  <span className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 font-medium text-cyan-200">
                    {node}
                  </span>
                  {idx < 3 && <ArrowRight className="h-3.5 w-3.5 text-slate-500" />}
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5 space-y-1.5 leading-relaxed">
              <div className="font-semibold text-white">
                Live Example ({activeRiver.name}):
              </div>
              {prediction && prediction.affected_towns.length > 0 ? (
                <p>
                  Suppose pollution is detected at <span className="text-cyan-300 font-mono">{prediction.origin_station_id}</span>{' '}
                  (km {prediction.origin_river_km}). With {prediction.rainfall_mm_hr} mm/hr rainfall and{' '}
                  {prediction.dam_release_m3_s} m³/s dam discharge, the river flows at{' '}
                  <span className="text-cyan-300 font-mono">{prediction.flow_velocity_km_hr} km/h</span>.
                  Since <span className="text-white font-semibold">{prediction.affected_towns[0].town_name}</span> is{' '}
                  {prediction.affected_towns[0].distance_from_origin_km} km downstream, water takes roughly{' '}
                  <span className="text-cyan-300 font-mono">{prediction.affected_towns[0].estimated_arrival_window}</span>{' '}
                  to reach its intake, giving authorities advance notice to switch water supply.
                </p>
              ) : (
                <p>
                  No monitoring stations are currently configured for {activeRiver.name}, so no arrival
                  time can be calculated. Switch to Aurelia River (Simulated Demo) to see a live worked example.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Live AI Anomaly & Water-Quality Classifier Tester */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BrainCircuit className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">
              Test AI Sensor Models Directly
            </h2>
            {!IS_API_CONFIGURED && (
              <span className="text-[11px] text-amber-300">
                (Requires connected FastAPI backend)
              </span>
            )}
          </div>
          <button
            onClick={runMLCheck}
            className="rounded-lg bg-cyan-500/15 border border-cyan-500/40 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
          >
            Evaluate Sensor Vector
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          {[
            { label: 'Dissolved O₂ (mg/L)', val: doVal, set: setDoVal, step: 0.1 },
            { label: 'Turbidity (NTU)', val: turbVal, set: setTurbVal, step: 1 },
            { label: 'pH', val: phVal, set: setPhVal, step: 0.1 },
            { label: 'Temp (°C)', val: tempVal, set: setTempVal, step: 0.5 },
            { label: 'Conductivity (µS/cm)', val: condVal, set: setCondVal, step: 10 },
          ].map((f) => (
            <div key={f.label}>
              <label className="block text-slate-400 mb-1">{f.label}</label>
              <input
                type="number"
                step={f.step}
                value={f.val}
                onChange={(e) => f.set(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-white"
              />
            </div>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {anomalyRes && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-cyan-300 flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5" /> AI Anomaly Detection (Isolation Forest)
                </span>
                <span className="font-mono text-white">
                  Score: {anomalyRes.anomaly_score} ({anomalyRes.is_anomaly ? 'ANOMALY' : 'NORMAL'})
                </span>
              </div>
              <p className="text-slate-300">{anomalyRes.explanation}</p>
            </div>
          )}

          {riskRes && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sky-300">
                  Water-Quality Classification (Random Forest)
                </span>
                <span className="font-mono uppercase text-amber-300 font-bold">
                  {riskRes.risk_level} ({(riskRes.confidence * 100).toFixed(1)}%)
                </span>
              </div>
              <p className="text-slate-300">{riskRes.distinction_note}</p>
              <div className="text-[11px] text-slate-500">
                Synthetic Test Accuracy: {(riskRes.evaluation_metrics.synthetic_test_accuracy * 100).toFixed(1)}% ·
                Macro F1: {riskRes.evaluation_metrics.synthetic_test_f1_macro} (synthetic training data)
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
