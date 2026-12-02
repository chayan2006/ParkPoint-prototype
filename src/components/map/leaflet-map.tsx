"use client";

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useState } from "react";
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { OccupancyLevel } from "@/lib/types";

export interface MapZone {
  id: string;
  lat: number;
  lng: number;
  label: string;
  pct: number;
  free: number;
  level: OccupancyLevel;
  popup?: React.ReactNode;
}

export interface MapLot {
  id: string;
  lat: number;
  lng: number;
  name: string;
  pct: number;
  level: OccupancyLevel;
}

export interface LeafletMapProps {
  center: { lat: number; lng: number };
  zoom?: number;
  bike?: { lat: number; lng: number; label: string } | null;
  user?: { lat: number; lng: number; accuracy: number } | null;
  zones?: MapZone[];
  lots?: MapLot[];
  /** Points to keep in view. */
  fit?: { lat: number; lng: number }[];
  className?: string;
  interactive?: boolean;
}

const LEVEL_COLOR: Record<OccupancyLevel, string> = { low: "var(--ok)", mid: "var(--warn)", high: "var(--bad)" };
const LEVEL_TEXT: Record<OccupancyLevel, string> = { low: "#fff", mid: "#1a1a1a", high: "#fff" };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function bikeIcon(label: string) {
  return L.divIcon({
    className: "pp-pin",
    iconSize: [44, 56],
    iconAnchor: [22, 54],
    popupAnchor: [0, -50],
    html: `<div style="display:flex;flex-direction:column;align-items:center;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))">
      <div style="background:var(--primary);color:var(--primary-foreground);border:3px solid #fff;border-radius:9999px;width:44px;height:44px;display:grid;place-items:center">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm-3 11.5V14l-3-3 4-3 2 3h2"/></svg>
      </div>
      <div style="width:0;height:0;border-left:8px solid transparent;border-right:8px solid transparent;border-top:10px solid var(--primary);margin-top:-2px"></div>
      <span class="sr-only">${esc(label)}</span>
    </div>`,
  });
}

function zoneIcon(z: MapZone) {
  return L.divIcon({
    className: "pp-pin",
    iconSize: [64, 30],
    iconAnchor: [32, 15],
    popupAnchor: [0, -14],
    html: `<div style="background:${LEVEL_COLOR[z.level]};color:${LEVEL_TEXT[z.level]};border:2px solid #fff;border-radius:9999px;padding:3px 8px;font:700 12px/1.2 system-ui;white-space:nowrap;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.35)">${esc(z.label)} · ${z.pct}%</div>`,
  });
}

/** Zoomed out: one pill per lot (zones would overlap). */
function lotIcon(l: MapLot) {
  return L.divIcon({
    className: "pp-pin",
    iconSize: [170, 52],
    iconAnchor: [85, 26],
    html: `<div style="display:flex;flex-direction:column;align-items:center;gap:2px">
      <div style="font:800 13px/1.2 system-ui;color:var(--foreground);text-shadow:0 0 3px var(--background),0 0 3px var(--background),0 0 3px var(--background);white-space:nowrap">${esc(l.name)}</div>
      <div style="background:${LEVEL_COLOR[l.level]};color:${LEVEL_TEXT[l.level]};border:2px solid #fff;border-radius:9999px;padding:2px 10px;font:800 13px/1.2 system-ui;box-shadow:0 1px 4px rgba(0,0,0,.35)">${l.pct}% full</div>
    </div>`,
  });
}

const ZONE_ZOOM = 18;

function ZoomWatcher({ onZoom }: { onZoom: (z: number) => void }) {
  const map = useMapEvents({ zoomend: () => onZoom(map.getZoom()) });
  useEffect(() => onZoom(map.getZoom()), [map, onZoom]);
  return null;
}

const userIcon = L.divIcon({
  className: "pp-pin",
  iconSize: [20, 20],
  iconAnchor: [10, 10],
  html: `<div style="width:20px;height:20px;border-radius:9999px;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 2px rgba(37,99,235,.35)"></div>`,
});

function FitBounds({ points }: { points: { lat: number; lng: number }[] }) {
  const map = useMap();
  const key = points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join("|");
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView([points[0].lat, points[0].lng], Math.max(map.getZoom(), 17));
      return;
    }
    map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { padding: [36, 36], maxZoom: 18 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

export default function LeafletMap({ center, zoom = 16, bike, user, zones = [], lots = [], fit, className, interactive = true }: LeafletMapProps) {
  const bikeMarker = useMemo(() => (bike ? bikeIcon(bike.label) : null), [bike]);
  const [mapZoom, setMapZoom] = useState(zoom);
  const showZones = mapZoom >= ZONE_ZOOM || lots.length === 0;
  return (
    <MapContainer
      center={[center.lat, center.lng]}
      zoom={zoom}
      className={className}
      scrollWheelZoom={interactive}
      dragging={interactive}
      zoomControl={interactive}
      attributionControl
      style={{ width: "100%" }}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />
      <ZoomWatcher onZoom={setMapZoom} />
      {!showZones &&
        lots.map((l) => (
          <Marker key={`lot-${l.id}`} position={[l.lat, l.lng]} icon={lotIcon(l)} title={`${l.name}: ${l.pct}% full. Zoom in for zones.`} />
        ))}
      {showZones && zones.map((z) => (
        <Marker key={z.id} position={[z.lat, z.lng]} icon={zoneIcon(z)} title={`${z.label}: ${z.pct}% full, ${z.free} free`}>
          {z.popup && <Popup>{z.popup}</Popup>}
        </Marker>
      ))}
      {bike && bikeMarker && <Marker position={[bike.lat, bike.lng]} icon={bikeMarker} title={bike.label} zIndexOffset={1000} />}
      {user && (
        <>
          <Circle center={[user.lat, user.lng]} radius={Math.min(user.accuracy, 200)} pathOptions={{ color: "#2563eb", weight: 1, fillOpacity: 0.12 }} />
          <Marker position={[user.lat, user.lng]} icon={userIcon} title="You are here" zIndexOffset={900} />
        </>
      )}
      {fit && <FitBounds points={fit} />}
    </MapContainer>
  );
}
