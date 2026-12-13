import 'leaflet/dist/leaflet.css';
import { useEffect } from 'react';
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { DAMAGE_LABELS, SEVERITY_LABELS, STATUS_LABELS } from '../lib/workflow';

const CHENNAI = [13.0475, 80.2400];

function ClickHandler({ onClick }) {
  useMapEvents({ click: (e) => onClick?.([e.latlng.lat, e.latlng.lng]) });
  return null;
}

function FitTo({ points }) {
  const map = useMap();
  const key = JSON.stringify(points);
  useEffect(() => {
    if (points?.length > 1) map.fitBounds(points, { padding: [32, 32] });
    else if (points?.length === 1) map.setView(points[0], 15);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}

/** Leaflet map with OpenStreetMap tiles; severity markers are styled from CSS tokens. */
export default function BaseMap({ center = CHENNAI, zoom = 12, label, onClick, fit, children, className = '' }) {
  return (
    <div className={`map-wrap ${className}`} role="region" aria-label={label}>
      <MapContainer center={center} zoom={zoom} scrollWheelZoom className="map">
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          className="map-tiles"
          maxZoom={19}
        />
        {onClick && <ClickHandler onClick={onClick} />}
        {fit && <FitTo points={fit} />}
        {children}
      </MapContainer>
    </div>
  );
}

const RADIUS = { minor: 6, moderate: 7, severe: 9, critical: 11 };

export function ReportMarker({ report, onSelect }) {
  return (
    <CircleMarker
      center={[report.lat, report.lng]}
      radius={RADIUS[report.severity]}
      pathOptions={{ className: `marker sev-${report.severity} ${report.status === 'resolved' ? 'is-closed' : ''}` }}
      eventHandlers={onSelect ? { click: () => onSelect(report) } : undefined}
    >
      <Tooltip>
        {DAMAGE_LABELS[report.damage_type]} · {SEVERITY_LABELS[report.severity]} · {STATUS_LABELS[report.status]}
        <br />
        {report.address}
      </Tooltip>
    </CircleMarker>
  );
}
