import { useMemo } from 'react';
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
} from 'react-leaflet';
import type {
  DownstreamPredictionResponse,
  Station,
  Town,
} from '../types';

interface RiverMapViewProps {
  stations: Station[];
  towns: Town[];
  downstream?: DownstreamPredictionResponse | null;
  selectedStationId?: string;
  onSelectStation?: (stationId: string) => void;
  heightClass?: string;
}

const RISK_COLORS: Record<string, string> = {
  normal: '#10b981',   // green
  low: '#10b981',      // green
  moderate: '#eab308', // yellow
  high: '#f97316',     // orange
  critical: '#ef4444', // red
};

export function RiverMapView({
  stations,
  towns,
  downstream,
  selectedStationId,
  onSelectStation,
  heightClass = 'h-[440px]',
}: RiverMapViewProps) {
  const riverCoords = useMemo<[number, number][]>(
    () => stations.map((s) => [s.latitude, s.longitude]),
    [stations]
  );

  const contaminatedCoords = useMemo<[number, number][]>(() => {
    if (!downstream || downstream.downstream_path.length === 0) return [];
    const affectedIds = new Set(
      downstream.downstream_path
        .filter((p) => p.predicted_risk !== 'low')
        .map((p) => p.station_id)
    );
    return stations
      .filter((s) => affectedIds.has(s.id))
      .map((s) => [s.latitude, s.longitude]);
  }, [downstream, stations]);

  const townPredictionMap = useMemo(() => {
    const map = new Map<string, DownstreamPredictionResponse['affected_towns'][0]>();
    if (downstream) {
      for (const t of downstream.affected_towns) {
        map.set(t.town_id, t);
      }
    }
    return map;
  }, [downstream]);

  const center: [number, number] = [29.96, 78.43];

  return (
    <div className={`relative w-full overflow-hidden rounded-xl border border-cyan-500/20 ${heightClass}`}>
      <MapContainer
        center={center}
        zoom={10}
        scrollWheelZoom={true}
        className="h-full w-full z-0"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        />

        {/* Base River Corridor */}
        {riverCoords.length > 1 && (
          <Polyline
            positions={riverCoords}
            pathOptions={{ color: '#0ea5e9', weight: 4, opacity: 0.55 }}
          />
        )}

        {/* Predicted Contamination Path */}
        {contaminatedCoords.length > 1 && (
          <Polyline
            positions={contaminatedCoords}
            pathOptions={{
              color: '#f43f5e',
              weight: 6,
              opacity: 0.85,
              dashArray: '10, 8',
            }}
          />
        )}

        {/* 12 Monitoring Stations */}
        {stations.map((st) => {
          const color = RISK_COLORS[st.status] || '#10b981';
          const isSelected = st.id === selectedStationId;
          const isAlert = st.status !== 'normal';

          return (
            <CircleMarker
              key={st.id}
              center={[st.latitude, st.longitude]}
              radius={isSelected ? 10 : isAlert ? 9 : 7}
              pathOptions={{
                color: isSelected ? '#ffffff' : color,
                fillColor: color,
                fillOpacity: 0.9,
                weight: isSelected ? 3 : 2,
              }}
              eventHandlers={{
                click: () => onSelectStation?.(st.id),
              }}
            >
              <Tooltip direction="top" offset={[0, -6]}>
                <span className="font-mono text-xs font-semibold">
                  {st.id}: {st.name} ({st.status.toUpperCase()})
                </span>
              </Tooltip>
              <Popup>
                <div className="min-w-[200px] space-y-1.5 text-xs">
                  <div className="font-bold text-cyan-300">
                    {st.id} — {st.name}
                  </div>
                  <div className="text-slate-400">
                    River Marker: km {st.river_km} | Order #{st.downstream_order}
                  </div>
                  {st.latest_reading ? (
                    <div className="grid grid-cols-2 gap-1 pt-1 border-t border-slate-700">
                      <span>DO: {st.latest_reading.dissolved_oxygen} mg/L</span>
                      <span>Turb: {st.latest_reading.turbidity} NTU</span>
                      <span>pH: {st.latest_reading.ph}</span>
                      <span>Cond: {st.latest_reading.conductivity} µS/cm</span>
                      <span className="col-span-2 font-semibold text-white pt-1">
                        Risk: {st.latest_reading.risk_level.toUpperCase()}
                      </span>
                    </div>
                  ) : (
                    <div>No readings yet</div>
                  )}
                </div>
              </Popup>
            </CircleMarker>
          );
        })}

        {/* 5 Downstream Towns & Water Intakes */}
        {towns.map((tw) => {
          const pred = townPredictionMap.get(tw.id);
          const risk = pred ? pred.predicted_risk : tw.risk_level;
          const color = RISK_COLORS[risk] || '#10b981';

          return (
            <CircleMarker
              key={tw.id}
              center={[tw.intake_latitude, tw.intake_longitude]}
              radius={9}
              pathOptions={{
                color: '#e2e8f0',
                fillColor: color,
                fillOpacity: 0.85,
                weight: 2,
                dashArray: '3, 3',
              }}
            >
              <Tooltip direction="bottom" offset={[0, 6]}>
                <span className="text-xs font-semibold">
                  Town Intake: {tw.name} ({risk.toUpperCase()})
                </span>
              </Tooltip>
              <Popup>
                <div className="min-w-[210px] space-y-1.5 text-xs">
                  <div className="font-bold text-white">
                    {tw.name} Water Intake ({tw.id})
                  </div>
                  <div className="text-slate-400">
                    River km {tw.river_km} · Pop: {tw.population.toLocaleString()}
                  </div>
                  <div className="pt-1 border-t border-slate-700">
                    <div>
                      Exposure Risk:{' '}
                      <span className="font-bold uppercase" style={{ color }}>
                        {risk}
                      </span>
                    </div>
                    {pred && (
                      <>
                        <div>Est. Arrival: {pred.estimated_arrival_window}</div>
                        <div>Peak Conc. Index: {pred.predicted_peak_concentration}</div>
                      </>
                    )}
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
      </MapContainer>

      {/* Map Legend Overlay */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-lg border border-slate-700/80 bg-[#030712]/90 px-3 py-2 text-[11px] backdrop-blur-md">
        <div className="font-semibold text-slate-300 mb-1">
          Aurelia Basin (DEMO) · Flow → SE
        </div>
        <div className="flex flex-wrap items-center gap-3 text-slate-300">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Normal
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-yellow-500" /> Moderate
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> High
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Critical
          </span>
        </div>
      </div>
    </div>
  );
}
