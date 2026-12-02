import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

const classroomIcon = L.divIcon({
  className: '',
  html: '<div class="geo-marker-classroom"></div>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

export default function MapPicker({ latitude, longitude, radius = 100, onChange, height = '240px' }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const circleRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [latitude, longitude],
      zoom: 16,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([latitude, longitude], { icon: classroomIcon }).addTo(map);
    const circle = L.circle([latitude, longitude], {
      radius,
      color: '#4f46e5',
      fillColor: '#6366f1',
      fillOpacity: 0.16,
      weight: 2,
    }).addTo(map);

    map.on('click', (e) => {
      const lat = Math.round(e.latlng.lat * 1000000) / 1000000;
      const lng = Math.round(e.latlng.lng * 1000000) / 1000000;
      onChange?.(lat, lng);
    });

    mapRef.current = map;
    markerRef.current = marker;
    circleRef.current = circle;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current || !circleRef.current) return;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

    markerRef.current.setLatLng([latitude, longitude]);
    circleRef.current.setLatLng([latitude, longitude]);
    circleRef.current.setRadius(Number(radius) || 100);
    mapRef.current.panTo([latitude, longitude], { animate: true });
  }, [latitude, longitude, radius]);

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 relative">
      <div ref={containerRef} style={{ height }} className="w-full" />
      <div className="bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500 border-t border-slate-200 flex justify-between">
        <span>Click anywhere on the map to pin the classroom location</span>
        <span className="font-mono text-slate-700">
          {Number(latitude).toFixed(5)}, {Number(longitude).toFixed(5)}
        </span>
      </div>
    </div>
  );
}
