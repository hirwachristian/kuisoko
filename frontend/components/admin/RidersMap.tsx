import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface RiderMapPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  isLive: boolean;
  label?: string;
}

const KIGALI: L.LatLngExpression = [-1.9441, 30.0619];

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function riderIcon(name: string, isLive: boolean, selected: boolean) {
  const ring = selected ? '#f97316' : isLive ? '#10b981' : '#94a3b8';
  return L.divIcon({
    className: '',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    html: `
      <div style="position:relative;width:40px;height:40px;opacity:${isLive ? 1 : 0.6}">
        ${isLive ? `<span style="position:absolute;inset:-4px;border-radius:9999px;background:${ring};opacity:.25;animation:kuisoko-ping 1.6s cubic-bezier(0,0,.2,1) infinite"></span>` : ''}
        <div style="position:relative;width:40px;height:40px;border-radius:9999px;background:#fff;border:3px solid ${ring};display:flex;align-items:center;justify-content:center;font-size:18px;box-shadow:0 2px 6px rgba(15,23,42,.25)">🏍️</div>
        <div style="position:absolute;top:42px;left:50%;transform:translateX(-50%);white-space:nowrap;background:#0f172a;color:#fff;font:600 11px/1 system-ui,sans-serif;padding:3px 6px;border-radius:6px">${escapeHtml(name.split(' ')[0])}</div>
      </div>`,
  });
}

/** Live positions of every rider who has shared a location */
const RidersMap: React.FC<{ riders: RiderMapPoint[]; selectedId?: string | null; className?: string }> = ({ riders, selectedId, className }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const fittedRef = useRef(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, { zoomControl: true }).setView(KIGALI, 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;
    if (!document.getElementById('kuisoko-ping-style')) {
      const style = document.createElement('style');
      style.id = 'kuisoko-ping-style';
      style.textContent = '@keyframes kuisoko-ping{75%,100%{transform:scale(1.6);opacity:0}}';
      document.head.appendChild(style);
    }
    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current.clear();
    };
  }, []);

  // Add, move and remove markers as the list changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const seen = new Set<string>();
    for (const rider of riders) {
      seen.add(rider.id);
      const icon = riderIcon(rider.name, rider.isLive, rider.id === selectedId);
      const existing = markersRef.current.get(rider.id);
      if (existing) {
        existing.setLatLng([rider.lat, rider.lng]);
        existing.setIcon(icon);
        existing.setZIndexOffset(rider.id === selectedId ? 1000 : 0);
      } else {
        const marker = L.marker([rider.lat, rider.lng], { icon }).addTo(map);
        if (rider.label) marker.bindTooltip(rider.label, { direction: 'top', offset: [0, -22] });
        markersRef.current.set(rider.id, marker);
      }
    }
    for (const [id, marker] of markersRef.current) {
      if (!seen.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    }
    if (!fittedRef.current && riders.length) {
      fittedRef.current = true;
      if (riders.length === 1) map.setView([riders[0].lat, riders[0].lng], 15);
      else map.fitBounds(riders.map((r) => [r.lat, r.lng] as L.LatLngTuple), { padding: [50, 50], maxZoom: 15 });
    }
  }, [riders, selectedId]);

  useEffect(() => {
    const rider = riders.find((r) => r.id === selectedId);
    if (rider && mapRef.current) mapRef.current.flyTo([rider.lat, rider.lng], 16, { duration: 0.8 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  return <div ref={containerRef} className={className} />;
};

export default RidersMap;
