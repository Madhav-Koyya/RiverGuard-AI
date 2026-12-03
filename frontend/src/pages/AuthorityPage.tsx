import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle,
  CloudRain,
  Edit3,
  FileDown,
  Lock,
  Plus,
  Satellite,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  Waves,
} from 'lucide-react';
import { api, IS_API_CONFIGURED } from '../services/api';
import type {
  AlertItem,
  AuthUser,
  BackendRole,
  LabUploadResponse,
  PollutionEvent,
  SatelliteObservation,
} from '../types';

export function AuthorityPage({
  currentUser,
  onAccountsRefresh,
  onDataRefresh,
}: {
  currentUser: AuthUser | null;
  onAccountsRefresh?: () => void;
  onDataRefresh?: () => void;
}) {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [events, setEvents] = useState<PollutionEvent[]>([]);
  const [satellites, setSatellites] = useState<SatelliteObservation[]>([]);
  const [usersList, setUsersList] = useState<AuthUser[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [rainfall, setRainfall] = useState(2);
  const [damRelease, setDamRelease] = useState(45);
  const [envFeedback, setEnvFeedback] = useState<string | null>(null);
  const [labResult, setLabResult] = useState<LabUploadResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Satellite filter/search (available to Public Viewer & all roles)
  const [satSearch, setSatSearch] = useState('');
  const [satPlumeFilter, setSatPlumeFilter] = useState<'all' | 'plume' | 'clear'>('all');

  // Satellite add/edit form (only rendered for Satellite Team & Admin)
  const [editingObsId, setEditingObsId] = useState<string | null>(null);
  const [satRegion, setSatRegion] = useState('Lower Oakridge Corridor');
  const [satChlorophyll, setSatChlorophyll] = useState(21.5);
  const [satTurbidity, setSatTurbidity] = useState(48.0);
  const [satTemp, setSatTemp] = useState(22.4);
  const [satPlume, setSatPlume] = useState(true);
  const [satPlumeDetails, setSatPlumeDetails] = useState('Elevated turbidity plume observed');
  const [satStatus, setSatStatus] = useState<'Under Review' | 'Verified' | 'Flagged'>('Under Review');

  const role = currentUser?.role || 'public_viewer';
  const isAdmin = role === 'admin';
  const isOfficerOrAdmin = role === 'monitoring_officer' || role === 'admin';
  const canAddSatellite = role === 'satellite_team' || role === 'admin';

  const canEditObservation = (obs: SatelliteObservation) => {
    if (isAdmin) return true;
    if (role === 'satellite_team' && currentUser?.team_id) {
      return obs.created_by_team === currentUser.team_id;
    }
    return false;
  };

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const plumeParam =
        satPlumeFilter === 'plume' ? true : satPlumeFilter === 'clear' ? false : null;

      const [al, ev, sat, sim] = await Promise.all([
        api.getAlerts(statusFilter || undefined),
        api.getEvents(),
        api.getSatelliteObservations({
          search: satSearch || undefined,
          plume_only: plumeParam,
        }),
        api.getSimulationState(),
      ]);
      setAlerts(al);
      setEvents(ev);
      setSatellites(sat);
      setRainfall(sim.rainfall_mm_hr);
      setDamRelease(sim.dam_release_m3_s);

      if (isAdmin) {
        const users = await api.getUsers();
        setUsersList(users);
      } else {
        setUsersList([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load authority data');
    }
  }, [statusFilter, satSearch, satPlumeFilter, isAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Clear edit state if switching to a role without edit rights
  useEffect(() => {
    if (!canAddSatellite) {
      setEditingObsId(null);
    }
  }, [canAddSatellite]);

  const handleAlertUpdate = async (id: string, status: 'Acknowledged' | 'Resolved') => {
    if (!isOfficerOrAdmin) return;
    try {
      await api.updateAlertStatus(id, status, currentUser?.display_name || 'Monitoring Officer');
      await loadData();
      onDataRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update alert');
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isOfficerOrAdmin) return;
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
    if (!isOfficerOrAdmin) return;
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

  const handleSaveSatellite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAddSatellite) return;
    setError(null);
    try {
      if (editingObsId) {
        await api.updateSatelliteObservation(editingObsId, {
          region_name: satRegion,
          chlorophyll_index: satChlorophyll,
          turbidity_index: satTurbidity,
          surface_temp_c: satTemp,
          plume_detected: satPlume,
          plume_details: satPlumeDetails,
          status: satStatus,
        });
        setEditingObsId(null);
      } else {
        await api.addSatelliteObservation({
          region_name: satRegion,
          chlorophyll_index: satChlorophyll,
          turbidity_index: satTurbidity,
          surface_temp_c: satTemp,
          plume_detected: satPlume,
          plume_details: satPlumeDetails,
          status: satStatus,
          notes: `Submitted by ${currentUser?.display_name || 'Satellite Team'}`,
        });
      }
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save satellite observation');
    }
  };

  const startEditingObservation = (obs: SatelliteObservation) => {
    if (!canEditObservation(obs)) return;
    setEditingObsId(obs.id);
    setSatRegion(obs.region_name);
    setSatChlorophyll(obs.chlorophyll_index);
    setSatTurbidity(obs.turbidity_index);
    setSatTemp(obs.surface_temp_c);
    setSatPlume(obs.plume_detected);
    setSatPlumeDetails(obs.plume_details || '');
    setSatStatus(obs.status);
  };

  const handleDeleteObservation = async (obsId: string) => {
    if (!isAdmin) return;
    setError(null);
    try {
      await api.deleteSatelliteObservation(obsId);
      if (editingObsId === obsId) setEditingObsId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete observation');
    }
  };

  const handleRoleUpdate = async (userId: string, newRole: BackendRole) => {
    if (!isAdmin) return;
    try {
      await api.updateUserRole(userId, newRole);
      await loadData();
      onAccountsRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user role');
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">
            Authority &amp; Environmental Data Console
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Signed-in Account:{' '}
            <span className="text-cyan-300 font-semibold">
              {currentUser?.display_name || 'Public Viewer'}
            </span>{' '}
            · Role:{' '}
            <span className="font-mono text-slate-300">{role}</span>
            {role === 'public_viewer' && ' (Strictly Read-Only)'}
          </p>
        </div>

        {IS_API_CONFIGURED ? (
          <a
            href={api.getIncidentPdfUrl()}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500/15 border border-cyan-500/40 px-4 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25"
          >
            <FileDown className="h-4 w-4" />
            Download Latest PDF Report
          </a>
        ) : (
          <span className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-slate-400">
            <Lock className="h-3.5 w-3.5" />
            PDF Export &amp; RBAC Writes Require Backend
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/35 p-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Early Warning Alert Management */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">
              Early Warning Alert Queue (Simulated Notifications)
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
          <div className="text-xs text-slate-400 py-3">
            No alerts match the current filter.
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
                  {isOfficerOrAdmin && <th className="py-2">Actions</th>}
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
                    {isOfficerOrAdmin && (
                      <td className="py-2.5 flex items-center gap-2">
                        {a.status === 'New' && (
                          <button
                            onClick={() => handleAlertUpdate(a.id, 'Acknowledged')}
                            className="rounded-md bg-cyan-500/20 border border-cyan-500/30 px-2 py-1 text-[11px] font-semibold text-cyan-200"
                          >
                            Acknowledge
                          </button>
                        )}
                        {a.status !== 'Resolved' && (
                          <button
                            onClick={() => handleAlertUpdate(a.id, 'Resolved')}
                            className="rounded-md bg-emerald-500/20 border border-emerald-500/30 px-2 py-1 text-[11px] font-semibold text-emerald-200"
                          >
                            Resolve
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Satellite Observation Records (RBAC Protected) */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Satellite className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">
              Satellite Observation Records (Demo)
            </h2>
            {role === 'public_viewer' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                <Lock className="h-2.5 w-2.5" /> Read-Only
              </span>
            )}
          </div>

          {/* Search & Filter (available to Public Viewer & all roles) */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={satSearch}
                onChange={(e) => setSatSearch(e.target.value)}
                placeholder="Search location or ID..."
                className="rounded-lg border border-slate-700 bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-slate-200 focus:border-cyan-500/50 focus:outline-none"
              />
            </div>
            <select
              value={satPlumeFilter}
              onChange={(e) => setSatPlumeFilter(e.target.value as 'all' | 'plume' | 'clear')}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="all">All Observations</option>
              <option value="plume">Plume Detected Only</option>
              <option value="clear">Clear Only</option>
            </select>
          </div>
        </div>

        {/* Add / Edit Form — ONLY shown to Satellite Team & Admin (never to Public Viewer) */}
        {canAddSatellite && (
          <form
            onSubmit={handleSaveSatellite}
            className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-cyan-300 flex items-center gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                {editingObsId
                  ? `Editing Observation ${editingObsId}`
                  : 'Submit Satellite Observation Record'}
              </span>
              {editingObsId && (
                <button
                  type="button"
                  onClick={() => setEditingObsId(null)}
                  className="text-slate-400 hover:text-white"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="lg:col-span-2">
                <label className="block text-slate-400 mb-1">Observation Location</label>
                <input
                  type="text"
                  required
                  value={satRegion}
                  onChange={(e) => setSatRegion(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Chlorophyll</label>
                <input
                  type="number"
                  step="0.1"
                  value={satChlorophyll}
                  onChange={(e) => setSatChlorophyll(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Turbidity Index</label>
                <input
                  type="number"
                  step="0.1"
                  value={satTurbidity}
                  onChange={(e) => setSatTurbidity(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Surface Temp (°C)</label>
                <input
                  type="number"
                  step="0.1"
                  value={satTemp}
                  onChange={(e) => setSatTemp(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white font-mono"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 items-end">
              <div>
                <label className="block text-slate-400 mb-1">Plume Details</label>
                <input
                  type="text"
                  value={satPlumeDetails}
                  onChange={(e) => setSatPlumeDetails(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Observation Status</label>
                <select
                  value={satStatus}
                  onChange={(e) =>
                    setSatStatus(e.target.value as 'Under Review' | 'Verified' | 'Flagged')
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                >
                  <option value="Under Review">Under Review</option>
                  <option value="Verified">Verified</option>
                  <option value="Flagged">Flagged</option>
                </select>
              </div>
              <div className="flex items-center justify-between gap-3">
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
                  className="rounded-lg bg-cyan-500/20 border border-cyan-500/40 px-3.5 py-1.5 font-semibold text-cyan-200 hover:bg-cyan-500/30"
                >
                  {editingObsId ? 'Save Changes' : 'Add Observation'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Read-Only Table for All Roles (with permitted action buttons only) */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">Location</th>
                <th className="py-2 pr-3">Observed At</th>
                <th className="py-2 pr-3">Chl / Turb / Temp</th>
                <th className="py-2 pr-3">Plume</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Team</th>
                {canAddSatellite && <th className="py-2">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {satellites.map((s) => {
                const canEdit = canEditObservation(s);
                return (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-3 font-mono text-cyan-300">{s.id}</td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-white">{s.region_name}</div>
                      {s.plume_details && (
                        <div className="text-[11px] text-slate-400">{s.plume_details}</div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-400 font-mono text-[11px]">
                      {new Date(s.observed_at).toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-300">
                      {s.chlorophyll_index} / {s.turbidity_index} / {s.surface_temp_c}°C
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={
                          s.plume_detected
                            ? 'text-red-400 font-semibold'
                            : 'text-emerald-400 font-medium'
                        }
                      >
                        {s.plume_detected ? 'PLUME DETECTED' : 'CLEAR'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-200">{s.status}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-400">
                      {s.created_by_team || 'hq'}
                    </td>
                    {canAddSatellite && (
                      <td className="py-2.5 flex items-center gap-2">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => startEditingObservation(s)}
                            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-cyan-200 hover:bg-slate-700"
                          >
                            <Edit3 className="h-3 w-3" /> Edit
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteObservation(s.id)}
                            className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/20"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Lab CSV + Rainfall/Dam Controls (Officer & Admin only) */}
      {isOfficerOrAdmin && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="glass-panel rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Upload className="h-4 w-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-white">Laboratory CSV Upload</h3>
              </div>
              <button onClick={downloadSampleCsv} className="text-[11px] text-cyan-300 hover:underline">
                Sample CSV
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Required columns:{' '}
              <span className="font-mono text-slate-300">
                station_id, dissolved_oxygen, turbidity, ph, temperature, conductivity
              </span>
            </p>
            <input
              type="file"
              accept=".csv"
              onChange={handleCsvUpload}
              className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-500/20 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-cyan-200"
            />
            {labResult && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle className="h-4 w-4" />
                  Accepted: {labResult.accepted_rows} · Rejected: {labResult.rejected_rows}
                </div>
                {labResult.errors.length > 0 && (
                  <div className="text-red-300">{labResult.errors.join(' | ')}</div>
                )}
              </div>
            )}
          </div>

          <div className="glass-panel rounded-xl p-5 space-y-4">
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
                  onChange={(e) => setDamRelease(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </div>
            </div>
            <button
              onClick={handleEnvApply}
              className="w-full rounded-lg bg-cyan-500/20 border border-cyan-400/40 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
            >
              Apply Hydrological Conditions
            </button>
            {envFeedback && (
              <div className="rounded-lg bg-slate-900/80 p-2.5 text-[11px] text-cyan-200">
                {envFeedback}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Admin-Only User Roles & Permissions Management */}
      {isAdmin && (
        <div className="glass-panel rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">
              Administrator Role &amp; Permission Management
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3">Account</th>
                  <th className="py-2 pr-3">Team</th>
                  <th className="py-2 pr-3">Assigned Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2 pr-3 font-medium text-white">
                      {u.display_name} <span className="font-mono text-slate-500">({u.id})</span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-400">{u.team_id || '—'}</td>
                    <td className="py-2 pr-3">
                      <select
                        value={u.role}
                        disabled={u.id === currentUser?.id}
                        onChange={(e) => handleRoleUpdate(u.id, e.target.value as BackendRole)}
                        className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 disabled:opacity-50"
                      >
                        <option value="public_viewer">public_viewer</option>
                        <option value="satellite_team">satellite_team</option>
                        <option value="monitoring_officer">monitoring_officer</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pollution Incident History */}
      <div className="glass-panel rounded-xl p-5 space-y-3">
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
