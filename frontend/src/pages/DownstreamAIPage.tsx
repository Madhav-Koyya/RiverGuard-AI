import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { BrainCircuit, Play, Sliders, Waves } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import type {
  AnomalyCheckResponse,
  DownstreamPredictionResponse,
  RiskClassificationResponse,
  Station,
} from '../types';

export function DownstreamAIPage() {
  const [stations, setStations] = useState<Station[]>([]);
  const [originStation, setOriginStation] = useState('ST-03');
  const [concentration, setConcentration] = useState(110);
  const [rainfall, setRainfall] = useState(12);
  const [damRelease, setDamRelease] = useState(65);
  const [prediction, setPrediction] = useState<DownstreamPredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);

  // Live ML Model Tester
  const [doVal, setDoVal] = useState(3.2);
  const [turbVal, setTurbVal] = useState(88);
  const [phVal, setPhVal] = useState(5.4);
  const [tempVal, setTempVal] = useState(26.5);
  const [condVal, setCondVal] = useState(1150);
  const [anomalyRes, setAnomalyRes] = useState<AnomalyCheckResponse | null>(null);
  const [riskRes, setRiskRes] = useState<RiskClassificationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runDownstream = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDownstreamPrediction({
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
  }, [originStation, concentration, rainfall, damRelease]);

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
    api.getStations().then(setStations).catch(() => {});
    runDownstream();
    runMLCheck();
  }, []);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-white">
            AI &amp; Downstream Pollution Prediction Lab
          </h1>
          <p className="text-xs text-slate-400">
            Physically interpretable 1D river-flow advection-dilution model + Scikit-learn Isolation Forest &amp; Random Forest
          </p>
        </div>
        <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-mono text-cyan-300">
          SIMULATED ESTIMATES · DEMO
        </span>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Downstream Propagation Simulator */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-4 glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-cyan-300">
            <Sliders className="h-4 w-4" />
            <h2 className="text-sm font-semibold text-white">
              River-Flow Propagation Parameters
            </h2>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Origin Station</label>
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
                <span>Initial Concentration Index</span>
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
                <span>Basin Rainfall (mm/hr)</span>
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
                <span>Dam Release (m³/s)</span>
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
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-600 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:brightness-110"
          >
            <Play className="h-3.5 w-3.5" />
            {loading ? 'Calculating...' : 'Compute Downstream Propagation'}
          </button>

          {prediction && (
            <div className="rounded-xl border border-cyan-500/20 bg-slate-900/70 p-3 text-xs text-slate-300 space-y-1">
              <div className="font-semibold text-cyan-300">
                Flow Velocity: {prediction.flow_velocity_km_hr} km/h ({prediction.flow_velocity_m_s} m/s)
              </div>
              <p>{prediction.plain_english_summary}</p>
            </div>
          )}
        </div>

        {/* Downstream Concentration Chart & Town Exposure Table */}
        <div className="lg:col-span-8 space-y-6">
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Waves className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-white">
                Predicted Concentration Decay Along Downstream Segments
              </h2>
            </div>
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={prediction?.downstream_path || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="station_id" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b1630',
                      borderColor: '#1e293b',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="predicted_concentration"
                    name="Predicted Conc. Index"
                    fill="#22d3ee"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-5 overflow-x-auto">
            <h2 className="text-sm font-semibold text-white mb-3">
              Downstream Town Intake Exposure Windows (Simulated Estimates)
            </h2>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3">Town</th>
                  <th className="py-2 pr-3">Distance</th>
                  <th className="py-2 pr-3">Est. Arrival Window</th>
                  <th className="py-2 pr-3">Peak Conc.</th>
                  <th className="py-2 pr-3">Dilution</th>
                  <th className="py-2">Predicted Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(prediction?.affected_towns || []).map((t) => (
                  <tr key={t.town_id}>
                    <td className="py-2.5 pr-3 font-semibold text-white">
                      {t.town_name}{' '}
                      <span className="text-slate-500 font-normal">
                        ({t.population.toLocaleString()})
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{t.distance_from_origin_km} km</td>
                    <td className="py-2.5 pr-3 font-mono text-cyan-300">
                      {t.estimated_arrival_window}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{t.predicted_peak_concentration}</td>
                    <td className="py-2.5 pr-3 font-mono">{t.dilution_factor}x</td>
                    <td className="py-2.5">
                      <span className="uppercase font-bold text-xs text-amber-300">
                        {t.predicted_risk}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Live AI Anomaly & Risk Classification Tester */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BrainCircuit className="h-5 w-5 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">
              Interactive AI Model Tester (Model A: Isolation Forest · Model B: Random Forest)
            </h2>
          </div>
          <button
            onClick={runMLCheck}
            className="rounded-lg bg-cyan-500/20 border border-cyan-400/40 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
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
                <span className="font-semibold text-cyan-300">
                  Model A · Isolation Forest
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
                  Model B · Random Forest Classifier
                </span>
                <span className="font-mono uppercase text-amber-300 font-bold">
                  {riskRes.risk_level} ({(riskRes.confidence * 100).toFixed(1)}%)
                </span>
              </div>
              <p className="text-slate-300">{riskRes.distinction_note}</p>
              <div className="text-[11px] text-slate-500">
                Synthetic Test Accuracy: {(riskRes.evaluation_metrics.synthetic_test_accuracy * 100).toFixed(1)}% ·
                Macro F1: {riskRes.evaluation_metrics.synthetic_test_f1_macro} (synthetic data only)
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
