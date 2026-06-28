'use client';

import React from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polygon, Circle } from 'react-leaflet';
import L from 'leaflet';

// Fix Leaflet's missing icon assets in nextjs
const customIcon = new L.Icon({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

interface HeatmapItem {
  locality: string;
  count: number;
  coordinates: [number, number];
}

interface ClusterItem {
  clusterId: string;
  category: string;
  locality: string;
  affectedCount: number;
  priority: string;
  bounds: [number, number][];
}

interface MapProps {
  heatmaps: HeatmapItem[];
  clusters: ClusterItem[];
}

export default function MapComponent({ heatmaps, clusters }: MapProps) {
  // Central coordinates (Thane standard coordinates matching the backend simulated response)
  const defaultCenter: [number, number] = [19.2183, 72.9781];

  const getPriorityColor = (p: string) => {
    switch (p.toLowerCase()) {
      case 'urgent': return '#ef4444';
      case 'high': return '#f97316';
      default: return '#94a3b8';
    }
  };

  return (
    <div className="h-[600px] w-full rounded-2xl overflow-hidden border border-slate-800 shadow-2xl relative z-10">
      <MapContainer 
        center={defaultCenter} 
        zoom={13} 
        scrollWheelZoom={true}
        style={{ height: '100%', width: '100%', background: '#020617' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png" // Sleek dark mode map tiles
        />

        {/* Heatmap overlay circles */}
        {heatmaps.map((h, idx) => {
          if (!h.coordinates || h.coordinates.length < 2) return null;
          return (
            <Circle
              key={`heat-${idx}`}
              center={h.coordinates}
              radius={Math.min(500, Math.max(100, h.count * 100))}
              pathOptions={{
                fillColor: '#ef4444',
                fillOpacity: 0.25,
                color: '#ef4444',
                weight: 1.5
              }}
            >
              <Popup>
                <div className="text-slate-900 p-1 text-xs">
                  <h4 className="font-extrabold">{h.locality}</h4>
                  <p className="font-semibold text-slate-600 mt-1">Complaint Density: {h.count} tickets</p>
                </div>
              </Popup>
            </Circle>
          );
        })}

        {/* Incident clusters boundary overlay polygons */}
        {clusters.map((c) => {
          if (!c.bounds || c.bounds.length === 0) return null;
          const color = getPriorityColor(c.priority);
          return (
            <Polygon
              key={c.clusterId}
              positions={c.bounds}
              pathOptions={{
                fillColor: color,
                fillOpacity: 0.15,
                color: color,
                weight: 2,
                dashArray: '4, 4'
              }}
            >
              <Popup>
                <div className="text-slate-900 p-1.5 text-xs">
                  <span className="text-[9px] font-extrabold uppercase bg-red-150 text-red-700 px-1 py-0.5 rounded border border-red-200">
                    Active Cluster
                  </span>
                  <h4 className="font-extrabold text-sm mt-2">{c.locality} - {c.category.toUpperCase()}</h4>
                  <p className="font-semibold text-slate-500 mt-1">Affected Citizens: {c.affectedCount} reports</p>
                  <p className="font-bold text-slate-600">SLA Priority: <span className="capitalize">{c.priority}</span></p>
                </div>
              </Popup>
            </Polygon>
          );
        })}

        {/* Markers for central heatmaps */}
        {heatmaps.map((h, idx) => {
          if (!h.coordinates || h.coordinates.length < 2) return null;
          return (
            <Marker key={`marker-${idx}`} position={h.coordinates} icon={customIcon}>
              <Popup>
                <div className="text-slate-900 text-xs">
                  <h4 className="font-extrabold">{h.locality}</h4>
                  <p className="text-slate-500 font-semibold mt-1">Active Municipal Grievance Node.</p>
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
}
