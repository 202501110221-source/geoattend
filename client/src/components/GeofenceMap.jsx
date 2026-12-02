import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

const classroomIcon = L.divIcon({
  className: '',
  html: '<div class="geo-marker-classroom"></div>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

function createStudentIcon(inside) {
  return L.divIcon({
    className: '',
    html: `<div class="${inside ? 'geo-marker-student' : 'geo-marker-student-outside'}"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

export default function GeofenceMap({
  classroomLat,
  classroomLng,
  radius = 100,
  studentLat = null,
  studentLng = null,
  isInside = true,
  height = '240px',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [classroomLat, classroomLng],
      zoom: 16,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || !Number.isFinite(classroomLat) || !Number.isFinite(classroomLng)) return;

    group.clearLayers();

    const circle = L.circle([classroomLat, classroomLng], {
      radius: Number(radius) || 100,
      color: '#4f46e5',
      fillColor: '#6366f1',
      fillOpacity: 0.15,
      weight: 2,
    }).addTo(group);

    L.marker([classroomLat, classroomLng], { icon: classroomIcon })
      .bindPopup(`<strong>Classroom Geofence</strong><br/>Allowed radius: ${radius}m`)
      .addTo(group);

    const bounds = circle.getBounds();

    if (Number.isFinite(studentLat) && Number.isFinite(studentLng)) {
      L.marker([studentLat, studentLng], { icon: createStudentIcon(isInside) })
        .bindPopup(isInside ? '<strong>Your GPS Location</strong><br/>Inside geofence' : '<strong>Your GPS Location</strong><br/>Outside geofence')
        .addTo(group);
      bounds.extend([studentLat, studentLng]);
    }

    map.fitBounds(bounds, { padding: [28, 28], maxZoom: 17 });
  }, [classroomLat, classroomLng, radius, studentLat, studentLng, isInside]);

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200">
      <div ref={containerRef} style={{ height }} className="w-full" />
    </div>
  );
}
