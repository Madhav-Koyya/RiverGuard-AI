import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
} from 'react-leaflet';
import {
  AlertTriangle,
  Compass,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Satellite,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  DownstreamPredictionResponse,
  IndustrialFacility,
  PollutionEvent,
  Station,
  Town,
} from '../types';
import type { RiverDefinition } from '../data/indianRivers';
import { DEMO_INDUSTRIAL_FACILITIES } from '../data/demoFactories';

export interface SelectedMapItem {
  type: 'station' | 'town';
  id: string;
}

interface RiverMapViewProps {
  stations: Station[];
  towns: Town[];
  factories?: IndustrialFacility[];
  downstream?: DownstreamPredictionResponse | null;
  activeEvents?: PollutionEvent[];
  selectedRiver?: RiverDefinition | null;
  selectedItem?: SelectedMapItem | null;
  onSelectStation?: (stationId: string) => void;
  onSelectTown?: (townId: string) => void;
  heightClass?: string;
}

type BasemapMode = 'satellite' | 'street';

const DEFAULT_CENTER: [number, number] = [29.96, 78.43];
const DEFAULT_ZOOM = 10;

const ESRI_SATELLITE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_LABELS_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
const OSM_STREET_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

function MapController({
  stations,
  towns,
  factories,
  selectedRiver,
  isFullscreen,
  viewAction,
}: {
  stations: Station[];
  towns: Town[];
  factories: IndustrialFacility[];
  selectedRiver?: RiverDefinition | null;
  isFullscreen: boolean;
  viewAction: { type: 'reset' | 'fit' | 'zoomIn' | 'zoomOut'; nonce: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(container);
    const timer = setTimeout(() => map.invalidateSize(), 200);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [map, isFullscreen]);

  // Smoothly move & zoom map whenever the selected river changes
  useEffect(() => {
    if (selectedRiver && !selectedRiver.isDemo) {
      map.flyToBounds(selectedRiver.bounds, {
        padding: [36, 36],
        duration: 1.1,
      });
    } else {
      map.flyTo(DEFAULT_CENTER, DEFAULT_ZOOM, { duration: 1.0 });
    }
  }, [selectedRiver, map]);

  useEffect(() => {
    if (!viewAction) return;
    if (viewAction.type === 'reset') {
      if (selectedRiver && !selectedRiver.isDemo) {
        map.flyToBounds(selectedRiver.bounds, { padding: [36, 36], duration: 0.8 });
      } else {
        map.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate: true });
      }
    } else if (viewAction.type === 'zoomIn') {
      map.zoomIn();
    } else if (viewAction.type === 'zoomOut') {
      map.zoomOut();
    } else if (viewAction.type === 'fit') {
      if (selectedRiver && !selectedRiver.isDemo) {
        map.fitBounds(selectedRiver.bounds, { padding: [36, 36], animate: true });
      } else {
        const points: [number, number][] = [
          ...stations.map((s) => [s.latitude, s.longitude] as [number, number]),
          ...towns.map((t) => [t.intake_latitude, t.intake_longitude] as [number, number]),
          ...factories.map((f) => [f.latitude, f.longitude] as [number, number]),
        ];
        if (points.length > 0) {
          const bounds = L.latLngBounds(points);
          map.fitBounds(bounds, { padding: [40, 40], animate: true });
        }
      }
    }
  }, [viewAction, map, stations, towns, factories, selectedRiver]);

  return null;
}

function isValidCoordinate(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

function getStationVisual(st: Station, isIncidentOrigin: boolean) {
  if (isIncidentOrigin || st.status === 'critical') {
    return { color: '#ef4444', label: 'Critical / Pollution Incident' };
  }
  if (st.status === 'high') {
    return { color: '#f97316', label: 'High Risk' };
  }
  if (!st.latest_reading || st.status === 'offline' || st.status === 'unknown') {
    return { color: '#64748b', label: 'Offline / Unavailable' };
  }
  if (st.status === 'moderate' || st.latest_reading.anomaly_detected) {
    return { color: '#eab308', label: 'Warning / Unusual Reading' };
  }
  return { color: '#10b981', label: 'Normal Monitoring' };
}

function formatDataSource(st: Station): string {
  if (!st.latest_reading) return 'Unavailable';
  if (st.latest_reading.source === 'lab_csv') return 'Historical (Lab CSV)';
  if (st.is_demo || st.latest_reading.source === 'sensor_sim') return 'Simulated';
  return 'Live';
}

function createStationMarkerIcon(
  color: string,
  isSelected: boolean,
  isIncidentOrigin: boolean,
  isLab: boolean,
  dimmed: boolean
) {
  const size = isIncidentOrigin ? 28 : isSelected ? 22 : 18;
  const opacity = dimmed ? 0.5 : 1;
  const ringClass = isIncidentOrigin ? 'rg-pulse-ring' : '';
  const border = isSelected ? '3px solid #22d3ee' : '2.5px solid #ffffff';
  const symbol = isIncidentOrigin ? '!' : isLab ? 'L' : '';

  return L.divIcon({
    className: 'rg-station-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div class="${ringClass}" style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:${border};opacity:${opacity};display:flex;align-items:center;justify-content:center;color:#ffffff;font-size:11px;font-weight:800;box-shadow:0 2px 10px rgba(0,0,0,0.75);">${symbol}</div>`,
  });
}

function createTownMarkerIcon(
  isAtRisk: boolean,
  riskLevel: string,
  isSelected: boolean,
  arrivalLabel?: string
) {
  const color = isAtRisk
    ? riskLevel === 'critical'
      ? '#ef4444'
      : '#f97316'
    : '#475569';
  const border = isSelected ? '2.5px solid #22d3ee' : '2px solid #ffffff';
  const badgeHtml =
    isAtRisk && arrivalLabel
      ? `<div style="position:absolute;top:-23px;left:50%;transform:translateX(-50%);white-space:nowrap;background:rgba(15,23,42,0.95);color:#fdba74;border:1px solid #f97316;border-radius:4px;padding:1px 6px;font-size:10px;font-weight:700;box-shadow:0 2px 8px rgba(0,0,0,0.7);">${arrivalLabel}</div>`
      : '';

  return L.divIcon({
    className: 'rg-town-marker',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `<div style="position:relative;width:22px;height:22px;border-radius:6px;background:${color};border:${border};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 10px rgba(0,0,0,0.75);color:#fff;font-size:10px;font-weight:800;">T${badgeHtml}</div>`,
  });
}

function createFlowArrowIcon(angleDeg: number, isAffected: boolean) {
  const color = isAffected ? '#f87171' : '#38bdf8';
  return L.divIcon({
    className: 'rg-flow-arrow',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    html: `<div style="transform:rotate(${angleDeg}deg);color:${color};font-size:15px;font-weight:900;text-shadow:0 1px 4px rgba(0,0,0,0.95);">➤</div>`,
  });
}

function createFactoryMarkerIcon(isSelected: boolean) {
  const stroke = isSelected ? '#22d3ee' : '#f3e8ff';
  const strokeWidth = isSelected ? 2.4 : 1.7;
  return L.divIcon({
    className: 'rg-factory-marker',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: `<div style="width:26px;height:26px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 2px 6px rgba(0,0,0,0.8));">
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" xmlns="http://www.w3.org/2000/svg">
        <polygon points="13,1.5 23,7.2 23,18.8 13,24.5 3,18.8 3,7.2" fill="#7c3aed" stroke="${stroke}" stroke-width="${strokeWidth}"/>
        <path d="M7.5 18.5V12.5L11 14.5V12.5L14.5 14.5V10.5H18.5V18.5H7.5ZM8.8 9.8H10.5V11.8H8.8V9.8ZM15.7 7.8H17.4V9.8H15.7V7.8Z" fill="#ffffff"/>
      </svg>
    </div>`,
  });
}

export function RiverMapView({
  stations,
  towns,
  factories = DEMO_INDUSTRIAL_FACILITIES,
  downstream,
  activeEvents = [],
  selectedRiver,
  selectedItem,
  onSelectStation,
  onSelectTown,
  heightClass = 'h-[440px] sm:h-[520px] lg:h-[560px]',
}: RiverMapViewProps) {
  const [basemap, setBasemap] = useState<BasemapMode>('satellite');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [tilesLoading, setTilesLoading] = useState(true);
  const [tileErrorCount, setTileErrorCount] = useState(0);
  const [tileKey, setTileKey] = useState(0);
  const tileLoadCountRef = useRef(0);

  // Layer visibility controls (keep important layers on by default; flow arrows optional)
  const [showStations, setShowStations] = useState(true);
  const [showIncidents, setShowIncidents] = useState(true);
  const [showTowns, setShowTowns] = useState(true);
  const [showFactories, setShowFactories] = useState(true);
  const [showFlowArrows, setShowFlowArrows] = useState(false);
  const [selectedFactoryId, setSelectedFactoryId] = useState<string | null>(null);
  const [viewAction, setViewAction] = useState<{
    type: 'reset' | 'fit' | 'zoomIn' | 'zoomOut';
    nonce: number;
  } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  const handleBasemapChange = (mode: BasemapMode) => {
    if (mode === basemap) return;
    setBasemap(mode);
    setTilesLoading(true);
    setTileErrorCount(0);
    tileLoadCountRef.current = 0;
    setTileKey((k) => k + 1);
  };

  const originStationIds = useMemo(
    () => new Set(activeEvents.filter((e) => e.active).map((e) => e.origin_station_id)),
    [activeEvents]
  );

  const affectedStationIds = useMemo(() => {
    if (!downstream) return new Set<string>();
    return new Set(
      downstream.downstream_path
        .filter((p) => ['moderate', 'high', 'critical'].includes(p.predicted_risk))
        .map((p) => p.station_id)
    );
  }, [downstream]);

  const riverFilteredStations = useMemo(() => {
    const targetRiverId = selectedRiver?.id || 'demo-aurelia';
    return stations.filter((s) => (s.river_id || 'demo-aurelia') === targetRiverId);
  }, [stations, selectedRiver]);

  const riverFilteredFactories = useMemo(() => {
    const targetRiverId = selectedRiver?.id || 'demo-aurelia';
    return factories.filter(
      (f) =>
        (f.river_id || 'demo-aurelia') === targetRiverId &&
        isValidCoordinate(f.latitude, f.longitude)
    );
  }, [factories, selectedRiver]);

  const locatedStations = useMemo(
    () => riverFilteredStations.filter((s) => isValidCoordinate(s.latitude, s.longitude)),
    [riverFilteredStations]
  );

  const unlocatedStations = useMemo(
    () => riverFilteredStations.filter((s) => !isValidCoordinate(s.latitude, s.longitude)),
    [riverFilteredStations]
  );

  const riverCoords = useMemo<[number, number][]>(
    () => locatedStations.map((s) => [s.latitude, s.longitude]),
    [locatedStations]
  );

  const contaminatedCoords = useMemo<[number, number][]>(() => {
    if (!downstream || downstream.downstream_path.length === 0) return [];
    return locatedStations
      .filter((s) => affectedStationIds.has(s.id))
      .map((s) => [s.latitude, s.longitude]);
  }, [downstream, locatedStations, affectedStationIds]);

  const flowArrows = useMemo(() => {
    const arrows: { pos: [number, number]; angle: number; key: string; affected: boolean }[] = [];
    for (let i = 0; i < locatedStations.length - 1; i += 2) {
      const a = locatedStations[i];
      const b = locatedStations[i + 1];
      const lat = (a.latitude + b.latitude) / 2;
      const lng = (a.longitude + b.longitude) / 2;
      const angle = (Math.atan2(a.latitude - b.latitude, b.longitude - a.longitude) * 180) / Math.PI;
      const affected = affectedStationIds.has(a.id) && affectedStationIds.has(b.id);
      arrows.push({ pos: [lat, lng], angle, key: `${a.id}-${b.id}`, affected });
    }
    return arrows;
  }, [locatedStations, affectedStationIds]);

  const townPredictionMap = useMemo(() => {
    const map = new Map<string, DownstreamPredictionResponse['affected_towns'][0]>();
    if (downstream) {
      for (const t of downstream.affected_towns) {
        map.set(t.town_id, t);
      }
    }
    return map;
  }, [downstream]);

  const hasTileFailure = tileErrorCount >= 6 && tileLoadCountRef.current === 0;
  const hasActiveIncident = activeEvents.some((e) => e.active);

  const wrapperClass = isFullscreen
    ? 'fixed inset-0 z-[9999] bg-[#030712] p-4 flex flex-col gap-3'
    : 'space-y-2.5';

  return (
    <div className={wrapperClass}>
      {/* Professional GIS Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs">
        {/* Basemap Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950/90 p-0.5">
            <button
              type="button"
              onClick={() => handleBasemapChange('satellite')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold transition ${
                basemap === 'satellite'
                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Satellite className="h-3.5 w-3.5" />
              Satellite
            </button>
            <button
              type="button"
              onClick={() => handleBasemapChange('street')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold transition ${
                basemap === 'street'
                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              Street / Terrain
            </button>
          </div>

          {/* Layer Visibility Controls */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 mr-1">
              <Layers className="h-3.5 w-3.5" /> Layers:
            </span>
            <button
              type="button"
              onClick={() => setShowStations((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-medium transition ${
                showStations
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-700 bg-slate-800/60 text-slate-400'
              }`}
            >
              {showStations ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              Stations
            </button>
            <button
              type="button"
              onClick={() => setShowIncidents((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-medium transition ${
                showIncidents
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                  : 'border-slate-700 bg-slate-800/60 text-slate-400'
              }`}
            >
              {showIncidents ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              Incidents
            </button>
            <button
              type="button"
              onClick={() => setShowTowns((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-medium transition ${
                showTowns
                  ? 'border-orange-500/40 bg-orange-500/15 text-orange-200'
                  : 'border-slate-700 bg-slate-800/60 text-slate-400'
              }`}
            >
              {showTowns ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              Towns
            </button>
            <button
              type="button"
              onClick={() => setShowFactories((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-medium transition ${
                showFactories
                  ? 'border-violet-500/40 bg-violet-500/15 text-violet-200'
                  : 'border-slate-700 bg-slate-800/60 text-slate-400'
              }`}
            >
              {showFactories ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              Facilities
            </button>
            <button
              type="button"
              onClick={() => setShowFlowArrows((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-medium transition ${
                showFlowArrows
                  ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-700 bg-slate-800/60 text-slate-400'
              }`}
            >
              <Compass className="h-3 w-3" />
              Flow
            </button>
          </div>
        </div>

        {/* Navigation & Zoom Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            title="Zoom In"
            onClick={() => setViewAction({ type: 'zoomIn', nonce: Date.now() })}
            className="inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-200 hover:bg-slate-700"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Zoom Out"
            onClick={() => setViewAction({ type: 'zoomOut', nonce: Date.now() })}
            className="inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-200 hover:bg-slate-700"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewAction({ type: 'fit', nonce: Date.now() })}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 font-medium text-slate-200 hover:bg-slate-700"
          >
            Fit All
          </button>
          <button
            type="button"
            onClick={() => setViewAction({ type: 'reset', nonce: Date.now() })}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 font-medium text-slate-200 hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 font-semibold text-cyan-200 hover:bg-cyan-500/25"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" /> Exit Fullscreen
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" /> Fullscreen
              </>
            )}
          </button>
        </div>
      </div>

      {/* Map Viewport */}
      <div
        className={`relative w-full overflow-hidden rounded-xl border border-cyan-500/30 bg-[#0b1630] ${
          isFullscreen ? 'flex-1 min-h-[420px]' : heightClass
        }`}
      >
        {tilesLoading && !hasTileFailure && (
          <div className="pointer-events-none absolute top-3 right-3 z-[400] flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-[#030712]/90 px-2.5 py-1 text-[11px] text-cyan-200 backdrop-blur-md">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
            Loading {basemap === 'satellite' ? 'Satellite Imagery' : 'OpenStreetMap'}...
          </div>
        )}

        {hasTileFailure && (
          <div className="absolute top-3 right-3 z-[400] flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/90 px-3 py-1.5 text-[11px] text-amber-200 backdrop-blur-md">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span>Map tiles failed to load — vector monitoring overlay active.</span>
            <button
              type="button"
              onClick={() => {
                setTileErrorCount(0);
                setTilesLoading(true);
                setTileKey((k) => k + 1);
              }}
              className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 font-semibold hover:bg-amber-500/30"
            >
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
          </div>
        )}

        <MapContainer
          center={DEFAULT_CENTER}
          zoom={DEFAULT_ZOOM}
          zoomControl={true}
          scrollWheelZoom={true}
          className="h-full w-full z-0"
        >
          <MapController
            stations={stations}
            towns={towns}
            factories={riverFilteredFactories}
            selectedRiver={selectedRiver}
            isFullscreen={isFullscreen}
            viewAction={viewAction}
          />

          {basemap === 'satellite' ? (
            <>
              <TileLayer
                key={`sat-${tileKey}`}
                attribution="Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community"
                url={ESRI_SATELLITE_URL}
                maxZoom={18}
                eventHandlers={{
                  load: () => setTilesLoading(false),
                  tileload: () => {
                    tileLoadCountRef.current += 1;
                    setTilesLoading(false);
                  },
                  tileerror: () => {
                    setTileErrorCount((c) => c + 1);
                    setTilesLoading(false);
                  },
                }}
              />
              <TileLayer
                key={`lbl-${tileKey}`}
                url={ESRI_LABELS_URL}
                maxZoom={18}
                opacity={0.9}
              />
            </>
          ) : (
            <TileLayer
              key={`osm-${tileKey}`}
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url={OSM_STREET_URL}
              maxZoom={19}
              eventHandlers={{
                load: () => setTilesLoading(false),
                tileload: () => {
                  tileLoadCountRef.current += 1;
                  setTilesLoading(false);
                },
                tileerror: () => {
                  setTileErrorCount((c) => c + 1);
                  setTilesLoading(false);
                },
              }}
            />
          )}

          {/* Real Indian River Geometry (Natural Earth 10m) OR Simulated Demo Basin */}
          {selectedRiver && !selectedRiver.isDemo ? (
            selectedRiver.segments.map((seg, idx) => (
              <Polyline
                key={`${selectedRiver.id}-seg-${idx}`}
                positions={seg}
                pathOptions={{ color: '#22d3ee', weight: 3.5, opacity: 0.9 }}
              />
            ))
          ) : (
            riverCoords.length > 1 && (
              <>
                <Polyline
                  positions={riverCoords}
                  pathOptions={{ color: '#0369a1', weight: 7, opacity: 0.45 }}
                />
                <Polyline
                  positions={riverCoords}
                  pathOptions={{ color: '#22d3ee', weight: 3.5, opacity: 0.92 }}
                />
              </>
            )
          )}

          {/* Affected River Stretch */}
          {showIncidents && contaminatedCoords.length > 1 && (
            <Polyline
              positions={contaminatedCoords}
              pathOptions={{
                color: '#ef4444',
                weight: 6,
                opacity: 0.95,
                dashArray: '10, 8',
                className: 'rg-animated-plume',
              }}
            />
          )}

          {/* Directional Flow Arrows (shown when toggled on or during active incident) */}
          {(showFlowArrows || hasActiveIncident) &&
            flowArrows.map((arrow) => (
              <Marker
                key={arrow.key}
                position={arrow.pos}
                icon={createFlowArrowIcon(arrow.angle, arrow.affected && showIncidents)}
                interactive={false}
              />
            ))}

          {/* Monitoring Stations & Pollution Incidents */}
          {locatedStations.map((st) => {
            const isIncidentOrigin = originStationIds.has(st.id);
            if (isIncidentOrigin && !showIncidents) return null;
            if (!isIncidentOrigin && !showStations) return null;

            const visual = getStationVisual(st, isIncidentOrigin);
            const isSelected = selectedItem?.type === 'station' && selectedItem.id === st.id;
            const isLab = st.latest_reading?.source === 'lab_csv';
            const dimmed =
              hasActiveIncident && !isIncidentOrigin && !affectedStationIds.has(st.id);
            const dataSourceLabel = formatDataSource(st);

            return (
              <Marker
                key={st.id}
                position={[st.latitude, st.longitude]}
                zIndexOffset={isIncidentOrigin ? 500 : 250}
                icon={createStationMarkerIcon(
                  visual.color,
                  isSelected,
                  isIncidentOrigin,
                  isLab,
                  dimmed
                )}
                eventHandlers={{
                  click: () => onSelectStation?.(st.id),
                }}
              >
                <Tooltip direction="top" offset={[0, -10]}>
                  <span className="font-mono text-xs font-semibold">
                    {isIncidentOrigin ? '⚠ POLLUTION ORIGIN · ' : ''}
                    {st.id}: {st.name} ({st.status.toUpperCase()})
                  </span>
                </Tooltip>
                <Popup>
                  <div className="min-w-[235px] space-y-1.5 text-xs">
                    <div className="font-bold text-cyan-300">
                      {st.id} — {st.name}
                    </div>
                    <div className="text-[11px] text-slate-300">
                      River: {st.river_name || selectedRiver?.name || 'Aurelia River (Simulated Demo)'}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Location: {st.latitude.toFixed(4)}, {st.longitude.toFixed(4)} (km {st.river_km})
                    </div>
                    <div className="text-[11px] text-slate-300">
                      Status: <span className="font-semibold uppercase text-white">{st.status}</span> · Source:{' '}
                      <span className="font-semibold text-cyan-200">{dataSourceLabel}</span>
                    </div>
                    {st.latest_reading ? (
                      <>
                        <div className="grid grid-cols-2 gap-1 pt-1 border-t border-slate-700 font-mono text-[11px]">
                          <span>DO: {st.latest_reading.dissolved_oxygen} mg/L</span>
                          <span>Turb: {st.latest_reading.turbidity} NTU</span>
                          <span>pH: {st.latest_reading.ph}</span>
                          <span>Temp: {st.latest_reading.temperature} °C</span>
                          <span className="col-span-2">Cond: {st.latest_reading.conductivity} µS/cm</span>
                        </div>
                        <div className="text-[10px] text-slate-400 pt-0.5">
                          Updated: {new Date(st.latest_reading.timestamp).toLocaleString()}
                        </div>
                      </>
                    ) : (
                      <div className="pt-1 border-t border-slate-700 text-slate-400">
                        No sensor readings available (Offline / Unavailable).
                      </div>
                    )}
                  </div>
                </Popup>
              </Marker>
            );
          })}

          {/* Downstream Towns & Water Intakes */}
          {showTowns &&
            towns
              .filter(
                (tw) =>
                  (tw.river_id || 'demo-aurelia') === (selectedRiver?.id || 'demo-aurelia') &&
                  isValidCoordinate(tw.intake_latitude, tw.intake_longitude)
              )
              .map((tw) => {
                const pred = townPredictionMap.get(tw.id);
                const risk = pred ? pred.predicted_risk : tw.risk_level;
                const isAtRisk = ['moderate', 'high', 'critical'].includes(risk);
                const isSelected = selectedItem?.type === 'town' && selectedItem.id === tw.id;

                return (
                  <Marker
                    key={tw.id}
                    position={[tw.intake_latitude, tw.intake_longitude]}
                    zIndexOffset={150}
                    icon={createTownMarkerIcon(
                      isAtRisk,
                      risk,
                      isSelected,
                      pred?.estimated_arrival_window
                    )}
                    eventHandlers={{
                      click: () => onSelectTown?.(tw.id),
                    }}
                  >
                    <Tooltip direction="bottom" offset={[0, 10]}>
                      <span className="text-xs font-semibold">
                        {tw.name} Intake ({risk.toUpperCase()})
                      </span>
                    </Tooltip>
                    <Popup>
                      <div className="min-w-[220px] space-y-1 text-xs">
                        <div className="font-bold text-white">
                          {tw.name} Water Intake ({tw.id})
                        </div>
                        <div className="text-slate-400">
                          River km {tw.river_km} · Pop: {tw.population.toLocaleString()}
                        </div>
                        <div className="pt-1 border-t border-slate-700 space-y-0.5">
                          <div>
                            Risk:{' '}
                            <span className="font-bold uppercase text-cyan-300">
                              {risk}
                            </span>
                          </div>
                          {tw.risk_reason && (
                            <div className="text-[11px] text-slate-300">{tw.risk_reason}</div>
                          )}
                          {pred && <div>Est. Arrival: {pred.estimated_arrival_window}</div>}
                        </div>
                      </div>
                    </Popup>
                  </Marker>
                );
              })}

          {/* Nearby Industrial Facilities (Illustrative Demo Context Only) */}
          {showFactories &&
            riverFilteredFactories.map((fac) => {
              const isSelected = selectedFactoryId === fac.id;
              return (
                <Marker
                  key={fac.id}
                  position={[fac.latitude, fac.longitude]}
                  zIndexOffset={180}
                  icon={createFactoryMarkerIcon(isSelected)}
                  eventHandlers={{
                    click: () => setSelectedFactoryId(fac.id),
                  }}
                >
                  <Tooltip direction="top" offset={[0, -12]}>
                    <span className="text-xs font-semibold text-violet-200">
                      {fac.name} · {fac.industry_type}
                    </span>
                  </Tooltip>
                  <Popup>
                    <div className="min-w-[235px] space-y-1.5 text-xs">
                      <div className="inline-block rounded bg-violet-500/20 border border-violet-400/40 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-violet-200">
                        DEMO / SIMULATED · Industrial Facility
                      </div>
                      <div className="font-bold text-white">{fac.name}</div>
                      <div className="space-y-1 pt-1 border-t border-slate-700 text-[11px] text-slate-300">
                        <div>
                          Industry Type:{' '}
                          <span className="font-semibold text-violet-200">
                            {fac.industry_type}
                          </span>
                        </div>
                        <div>
                          Approx. Distance from River:{' '}
                          <span className="font-semibold text-white">
                            ~{fac.approx_distance_km.toFixed(1)} km
                          </span>
                        </div>
                        <div>
                          Monitoring Status:{' '}
                          <span className="font-semibold text-amber-300">
                            {fac.monitoring_status}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Demo Coordinates: {fac.latitude.toFixed(4)}, {fac.longitude.toFixed(4)}
                        </div>
                      </div>
                      <div className="pt-1 border-t border-slate-800 text-[10px] text-slate-400 leading-relaxed">
                        Illustrative proximity context only — does not verify discharge or attribute
                        contamination.
                      </div>
                    </div>
                  </Popup>
                </Marker>
              );
            })}
        </MapContainer>
      </div>

      {/* Unlocated Stations Fallback List (never placed at invented coordinates) */}
      {unlocatedStations.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/75 px-3.5 py-2.5 text-xs text-slate-300 space-y-1">
          <div className="font-semibold text-amber-300">
            Unlocated Monitoring Stations ({unlocatedStations.length}) — Missing Coordinates:
          </div>
          <div className="flex flex-wrap gap-2">
            {unlocatedStations.map((st) => (
              <span
                key={st.id}
                className="rounded border border-slate-700 bg-slate-800/80 px-2 py-0.5 font-mono text-[11px]"
              >
                {st.id} — {st.name} ({st.status})
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Readable Legend */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2.5 text-[11px] text-slate-300 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-emerald-500 border border-white" /> Normal
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-yellow-500 border border-white" /> Warning
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-orange-500 border border-white" /> High Risk
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-red-500 border border-white" /> Critical / Incident
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-slate-500 border border-white" /> Offline / N/A
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-orange-500 border border-white" /> Town at Risk
          </span>
          <span className="flex items-center gap-1.5">
            <svg width="13" height="13" viewBox="0 0 26 26" fill="none" aria-hidden="true">
              <polygon points="13,1.5 23,7.2 23,18.8 13,24.5 3,18.8 3,7.2" fill="#7c3aed" stroke="#f3e8ff" strokeWidth="1.8" />
              <path d="M7.5 18.5V12.5L11 14.5V12.5L14.5 14.5V10.5H18.5V18.5H7.5Z" fill="#ffffff" />
            </svg>
            Industrial Facilities
          </span>
        </div>
        <span className="font-mono text-[10px] text-cyan-300">
          SIMULATED DEMO DATA · {selectedRiver ? selectedRiver.name : 'Aurelia River'} ·{' '}
          {basemap === 'satellite' ? 'Esri World Imagery' : 'OpenStreetMap'}
        </span>
      </div>
    </div>
  );
}
