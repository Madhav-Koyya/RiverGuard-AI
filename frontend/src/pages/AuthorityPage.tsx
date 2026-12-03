import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle,
  CloudRain,
  FileDown,
  Satellite,
  ShieldCheck,
  Upload,
  Waves,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  AlertItem,
  LabUploadResponse,
  PollutionEvent,
  SatelliteObservation,
  UserRole,
} from '../types';

export function AuthorityPage({
  role,
  onDataRefresh,
}: {
  role: UserRole;
  onDataRefresh?: () => void;
}) {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [events, setEvents] = useState<PollutionEvent[]>([]);
  const [satellites, setSatellites] = useState<SatelliteObservation[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [rainfall, setRainfall] = useState(2);
  const [damRelease, setDamRelease] = useState(45);
  const [envFeedback, setEnvFeedback] = useState<string | null>(null);
  const [labResult, setLabResult] = useState<LabUploadResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Satellite form
  const [satRegion, setSatRegion] = useState('Lower Oakridge Corridor');
  const [satChlorophyll, setSatChlorophyll] = useState(21.5);
  const [satTurbidity, setSatTurbidity] = useState(48.0);
  const [satTemp, setSatTemp] = useState(22.4);
  const [satPlume, setSatPlume] = useState(true);

  const canModify = role === 'Administrator' || role === 'Monitoring Officer';

  const loadData = useCallback(async () => {
    try {
      const [al, ev, sat, sim] = await Promise.all([
        api.getAlerts(statusFilter || undefined),
        api.getEvents(),
        api.getSatelliteObservations(),
        api.getSimulationState(),
      ]);
      setAlerts(al);
      setEvents(ev);
      setSatellites(sat);
      setRainfall(sim.rainfall_mm_hr);
      setDamRelease(sim.dam_release_m3_s);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load authority data');
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAlertUpdate = async (id: string, status: 'Acknowledged' | 'Resolved') => {
    if (!canModify) return;
    try {
      await api.updateAlertStatus(id, status, role);
      await loadData();
      onDataRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update alert');
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const res = await api.uploadLabCsv(file);
      setLabResult(res);
      onDataRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV upload failed');
    }
  };

  const downloadSampleCsv = () => {
    const csv =
      'station_id,dissolved_oxygen,turbidity,ph,temperature,conductivity\n' +
      'ST-03,4.1,68.5,5.8,24.2,920\n' +
      'ST-06,8.2,5.1,7.3,19.8,275\n';
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'riverguard_sample_lab.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleEnvApply = async () => {
    try {
      const r1 = await api.updateRainfall(rainfall);
      const r2 = await api.updateDamRelease(damRelease);
      setEnvFeedback(
        `Updated basin conditions: Rainfall ${r1.rainfall_mm_hr} mm/hr, Dam Release ${r2.dam_release_m3_s} m³/s → Est. Flow Velocity ${r2.estimated_flow_velocity_m_s} m/s`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update environmental inputs');
    }
  };

  const handleAddSatellite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.addSatelliteObservation({
        region_name: satRegion,
        chlorophyll_index: satChlorophyll,
        turbidity_index: satTurbidity,
        surface_temp_c: satTemp,
        plume_detected: satPlume,
        notes: 'Added via Authority Console (Demo)',
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log satellite observation');
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">
            Authority Management &amp; Environmental Data Console
          </h1>
          <p className="text-xs text-slate-400">
            Active Role: <span className="text-cyan-300 font-semibold">{role}</span>{' '}
            {!canModify && '(Read-only mode — switch to Administrator or Monitoring Officer to acknowledge alerts)'}
          </p>
        </div>

        <a
          href={api.getIncidentPdfUrl()}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-600 px-4 py-2 text-xs font-semibold text-slate-950 hover:brightness-110"
        >
          <FileDown className="h-4 w-4" />
          Download Latest PDF Report
        </a>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Early Warning Alert Management */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">
              Early Warning Alert Queue (Simulated Community Notifications)
            </h2>
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="">All Statuses</option>
            <option value="New">New</option>
            <option value="Acknowledged">Acknowledged</option>
            <option value="Resolved">Resolved</option>
          </select>
        </div>

        {alerts.length === 0 ? (
          <div className="text-xs text-slate-400 py-4">
            No alerts match the current filter. Trigger a pollution event on the Command Centre to generate downstream town warnings.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3">Alert ID</th>
                  <th className="py-2 pr-3">Town</th>
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2 pr-3">Arrival Window</th>
                  <th className="py-2 pr-3">Risk</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {alerts.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 pr-3 font-mono text-cyan-300">{a.id}</td>
                    <td className="py-2.5 pr-3 font-semibold text-white">{a.affected_town_name}</td>
                    <td className="py-2.5 pr-3 text-slate-300">{a.pollution_source}</td>
                    <td className="py-2.5 pr-3 font-mono">{a.estimated_arrival_window}</td>
                    <td className="py-2.5 pr-3 uppercase font-bold text-amber-300">{a.risk_level}</td>
                    <td className="py-2.5 pr-3">{a.status}</td>
                    <td className="py-2.5 flex items-center gap-2">
                      {a.status === 'New' && (
                        <button
                          disabled={!canModify}
                          onClick={() => handleAlertUpdate(a.id, 'Acknowledged')}
                          className="rounded-md bg-cyan-500/20 border border-cyan-500/30 px-2 py-1 text-[11px] font-semibold text-cyan-200 disabled:opacity-40"
                        >
                          Acknowledge
                        </button>
                      )}
                      {a.status !== 'Resolved' && (
                        <button
                          disabled={!canModify}
                          onClick={() => handleAlertUpdate(a.id, 'Resolved')}
                          className="rounded-md bg-emerald-500/20 border border-emerald-500/30 px-2 py-1 text-[11px] font-semibold text-emerald-200 disabled:opacity-40"
                        >
                          Resolve
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Environmental Data Integration Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* A. Lab CSV Upload */}
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-white">
                Laboratory CSV Upload
              </h3>
            </div>
            <button
              onClick={downloadSampleCsv}
              className="text-[11px] text-cyan-300 hover:underline"
            >
              Sample CSV
            </button>
          </div>
          <p className="text-xs text-slate-400">
            Required columns: <span className="font-mono text-slate-300">station_id, dissolved_oxygen, turbidity, ph, temperature, conductivity</span>
          </p>
          <input
            type="file"
            accept=".csv"
            disabled={!canModify}
            onChange={handleCsvUpload}
            className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-500/20 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-cyan-200 hover:file:bg-cyan-500/30"
          />
          {labResult && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <CheckCircle className="h-4 w-4" />
                Accepted: {labResult.accepted_rows} · Rejected: {labResult.rejected_rows}
              </div>
              {labResult.errors.length > 0 && (
                <div className="text-rose-300">{labResult.errors.join(' | ')}</div>
              )}
            </div>
          )}
        </div>

        {/* B & C. Rainfall & Dam Release */}
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <CloudRain className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">
              Rainfall &amp; Dam Release Controls
            </h3>
          </div>
          <div className="space-y-3 text-xs">
            <div>
              <label className="flex justify-between text-slate-400 mb-1">
                <span>Rainfall Intensity</span>
                <span className="font-mono text-cyan-300">{rainfall} mm/hr</span>
              </label>
              <input
                type="range"
                min={0}
                max={120}
                value={rainfall}
                disabled={!canModify}
                onChange={(e) => setRainfall(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </div>
            <div>
              <label className="flex justify-between text-slate-400 mb-1">
                <span>Dam Release Rate</span>
                <span className="font-mono text-cyan-300">{damRelease} m³/s</span>
              </label>
              <input
                type="range"
                min={10}
                max={350}
                value={damRelease}
                disabled={!canModify}
                onChange={(e) => setDamRelease(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </div>
          </div>
          <button
            disabled={!canModify}
            onClick={handleEnvApply}
            className="w-full rounded-xl bg-cyan-500/20 border border-cyan-400/40 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
          >
            Apply Hydrological Conditions
          </button>
          {envFeedback && (
            <div className="rounded-lg bg-slate-900/80 p-2.5 text-[11px] text-cyan-200">
              {envFeedback}
            </div>
          )}
        </div>

        {/* D. Satellite Observations */}
        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Satellite className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">
              Satellite Observation Records (Demo)
            </h3>
          </div>
          <form onSubmit={handleAddSatellite} className="space-y-2 text-xs">
            <input
              type="text"
              value={satRegion}
              onChange={(e) => setSatRegion(e.target.value)}
              placeholder="Region name"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                step="0.1"
                value={satChlorophyll}
                onChange={(e) => setSatChlorophyll(Number(e.target.value))}
                title="Chlorophyll"
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-white"
              />
              <input
                type="number"
                step="0.1"
                value={satTurbidity}
                onChange={(e) => setSatTurbidity(Number(e.target.value))}
                title="Turbidity Index"
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-white"
              />
              <input
                type="number"
                step="0.1"
                value={satTemp}
                onChange={(e) => setSatTemp(Number(e.target.value))}
                title="Surface Temp °C"
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-white"
              />
            </div>
            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-1.5 text-slate-300">
                <input
                  type="checkbox"
                  checked={satPlume}
                  onChange={(e) => setSatPlume(e.target.checked)}
                />
                Plume Detected
              </label>
              <button
                type="submit"
                disabled={!canModify}
                className="rounded-lg bg-slate-800 border border-slate-700 px-3 py-1 text-xs font-semibold text-cyan-200 hover:bg-slate-700 disabled:opacity-40"
              >
                Log Pass
              </button>
            </div>
          </form>

          <div className="max-h-[120px] overflow-y-auto space-y-1.5 pt-2 border-t border-slate-800">
            {satellites.map((s) => (
              <div key={s.id} className="text-[11px] flex justify-between text-slate-300">
                <span className="truncate pr-2">{s.region_name}</span>
                <span className={s.plume_detected ? 'text-rose-400 font-semibold' : 'text-emerald-400'}>
                  {s.plume_detected ? 'PLUME' : 'CLEAR'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Pollution Incident History */}
      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Waves className="h-4 w-4 text-cyan-400" />
          <h2 className="text-sm font-semibold text-white">
            Pollution Incident History ({events.length})
          </h2>
        </div>
        {events.length === 0 ? (
          <p className="text-xs text-slate-400">No pollution incidents recorded yet.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {events.map((evt) => (
              <div
                key={evt.id}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 text-xs flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-semibold text-white">
                    {evt.id} · {evt.event_type.replace('_', ' ').toUpperCase()} ({evt.severity.toUpperCase()})
                  </div>
                  <div className="text-slate-400 mt-0.5">
                    Origin: {evt.origin_station_id} · Tick {evt.started_tick} · {evt.active ? 'ACTIVE' : 'RESOLVED'}
                  </div>
                </div>
                <a
                  href={api.getIncidentPdfUrl(evt.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
                >
                  PDF
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
