'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { Map, Layers, Filter, Sparkles, RefreshCw, AlertCircle } from 'lucide-react';
import { api } from '@/lib/api';

// Dynamically import map component with no SSR to prevent leaflet window is not defined errors
const MapComponent = dynamic(() => import('@/components/MapComponent'), {
  ssr: false,
  loading: () => (
    <div className="h-[600px] w-full rounded-2xl bg-slate-900 border border-slate-800 flex flex-col items-center justify-center text-slate-500 gap-3">
      <svg className="animate-spin h-6 w-6 text-slate-400" fill="none" viewBox="0 0 24 24">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
      </svg>
      <span className="text-xs font-semibold tracking-wider uppercase text-slate-650">Bootstrapping GIS canvas...</span>
    </div>
  )
});

const DEFAULT_HEATMAPS = [
  {
    locality: 'Naupada, Thane',
    count: 8,
    categoryDistribution: ['water', 'road', 'electricity'],
    coordinates: [19.1894, 72.9744] as [number, number]
  },
  {
    locality: 'Majiwada, Thane',
    count: 12,
    categoryDistribution: ['road', 'sanitation', 'water'],
    coordinates: [19.2176, 72.9818] as [number, number]
  },
  {
    locality: 'Ghodbunder Road, Thane',
    count: 15,
    categoryDistribution: ['road', 'streetlight', 'drainage'],
    coordinates: [19.2612, 72.9642] as [number, number]
  },
  {
    locality: 'Wagle Estate, Thane',
    count: 10,
    categoryDistribution: ['electricity', 'garbage', 'sanitation'],
    coordinates: [19.1979, 72.9515] as [number, number]
  },
  {
    locality: 'Vartak Nagar, Thane',
    count: 6,
    categoryDistribution: ['water', 'drainage'],
    coordinates: [19.2088, 72.9644] as [number, number]
  },
  {
    locality: 'Kopri, Thane',
    count: 9,
    categoryDistribution: ['sanitation', 'electricity', 'water'],
    coordinates: [19.1789, 72.9774] as [number, number]
  },
  {
    locality: 'Hiranandani Estate, Thane',
    count: 5,
    categoryDistribution: ['noise', 'other'],
    coordinates: [19.2654, 72.9778] as [number, number]
  },
  {
    locality: 'Kalwa, Thane',
    count: 14,
    categoryDistribution: ['water', 'sanitation', 'garbage'],
    coordinates: [19.2045, 72.9961] as [number, number]
  },
  {
    locality: 'Mumbra, Thane',
    count: 18,
    categoryDistribution: ['electricity', 'water', 'drainage'],
    coordinates: [19.1906, 73.0229] as [number, number]
  },
  {
    locality: 'Upvan Lake, Thane',
    count: 4,
    categoryDistribution: ['sanitation', 'other'],
    coordinates: [19.2198, 72.9615] as [number, number]
  }
];

const DEFAULT_CLUSTERS = [
  {
    clusterId: 'CL-2026-water-majiwada',
    category: 'water',
    locality: 'Majiwada, Thane',
    affectedCount: 8,
    priority: 'urgent',
    bounds: [
      [19.2176 - 0.003, 72.9818 - 0.004],
      [19.2176 + 0.003, 72.9818 - 0.004],
      [19.2176 + 0.003, 72.9818 + 0.004],
      [19.2176 - 0.003, 72.9818 + 0.004]
    ] as [number, number][]
  },
  {
    clusterId: 'CL-2026-road-naupada',
    category: 'road',
    locality: 'Naupada, Thane',
    affectedCount: 5,
    priority: 'high',
    bounds: [
      [19.1894 - 0.003, 72.9744 - 0.004],
      [19.1894 + 0.003, 72.9744 - 0.004],
      [19.1894 + 0.003, 72.9744 + 0.004],
      [19.1894 - 0.003, 72.9744 + 0.004]
    ] as [number, number][]
  },
  {
    clusterId: 'CL-2026-elec-ghodbunder',
    category: 'electricity',
    locality: 'Ghodbunder Road, Thane',
    affectedCount: 7,
    priority: 'medium',
    bounds: [
      [19.2612 - 0.003, 72.9642 - 0.004],
      [19.2612 + 0.003, 72.9642 - 0.004],
      [19.2612 + 0.003, 72.9642 + 0.004],
      [19.2612 - 0.003, 72.9642 + 0.004]
    ] as [number, number][]
  },
  {
    clusterId: 'CL-2026-sanitation-mumbra',
    category: 'sanitation',
    locality: 'Mumbra, Thane',
    affectedCount: 11,
    priority: 'urgent',
    bounds: [
      [19.1906 - 0.003, 73.0229 - 0.004],
      [19.1906 + 0.003, 73.0229 - 0.004],
      [19.1906 + 0.003, 73.0229 + 0.004],
      [19.1906 - 0.003, 73.0229 + 0.004]
    ] as [number, number][]
  },
  {
    clusterId: 'CL-2026-garbage-kalwa',
    category: 'sanitation',
    locality: 'Kalwa, Thane',
    affectedCount: 6,
    priority: 'high',
    bounds: [
      [19.2045 - 0.003, 72.9961 - 0.004],
      [19.2045 + 0.003, 72.9961 - 0.004],
      [19.2045 + 0.003, 72.9961 + 0.004],
      [19.2045 - 0.003, 72.9961 + 0.004]
    ] as [number, number][]
  }
];

export default function GisVisualizationCenter() {
  const [categoryFilter, setCategoryFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  // Fetch heatmaps
  const { data: heatmapData, isLoading: heatmapsLoading, refetch: refetchHeatmaps } = useQuery({
    queryKey: ['heatmaps'],
    queryFn: async () => {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/gis/heatmaps`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to fetch heatmaps');
      return res.json();
    }
  });

  // Fetch clusters
  const { data: clusterData, isLoading: clustersLoading, refetch: refetchClusters } = useQuery({
    queryKey: ['clusters'],
    queryFn: async () => {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/gis/clusters`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to fetch clusters');
      return res.json();
    }
  });

  const handleRefresh = () => {
    refetchHeatmaps();
    refetchClusters();
  };

  // Combine API data with default fallback/preloaded Thane hotspots
  const allHeatmaps = [
    ...DEFAULT_HEATMAPS,
    ...(heatmapData?.heatmaps || [])
  ];

  const allClusters = [
    ...DEFAULT_CLUSTERS,
    ...(clusterData?.clusters || [])
  ];

  // Filter heatmaps locally based on category
  const filteredHeatmaps = allHeatmaps.filter((h: any) => {
    if (!categoryFilter) return true;
    // Grouped distribution checks
    return h.categoryDistribution && h.categoryDistribution.includes(categoryFilter);
  });

  // Filter clusters locally based on filters
  const filteredClusters = allClusters.filter((c: any) => {
    const matchesCategory = !categoryFilter || c.category === categoryFilter;
    const matchesPriority = !priorityFilter || c.priority === priorityFilter;
    return matchesCategory && matchesPriority;
  });

  return (
    <div className="space-y-6">
      {/* GIS Control bar */}
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl shadow-xl flex flex-col sm:flex-row gap-4 items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
            <Map className="w-5 h-5 text-slate-400" />
            <span>GIS Hotspots Mapping</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">Spatial complaint grouping and region cluster outbreak detection.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          {/* Department Filter */}
          <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 shrink-0 text-xs">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="bg-transparent text-slate-400 border-none outline-none font-semibold"
            >
              <option value="">All Departments</option>
              <option value="water">Water supply</option>
              <option value="road">Road / Pothole</option>
              <option value="electricity">Electricity</option>
              <option value="sanitation">Sanitation</option>
              <option value="healthcare">Healthcare</option>
              <option value="education">Education</option>
              <option value="corruption">Corruption</option>
              <option value="noise">Noise complaint</option>
              <option value="other">Other issues</option>
            </select>
          </div>

          {/* Priority filter */}
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-400 font-semibold outline-none"
          >
            <option value="">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
          </select>

          <button
            onClick={handleRefresh}
            className="p-2.5 bg-slate-950 border border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-slate-200 rounded-xl transition-all active:scale-95"
            title="Refresh GIS maps"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Map Workspace */}
      <div className="relative">
        <MapComponent 
          heatmaps={filteredHeatmaps} 
          clusters={filteredClusters} 
        />

        {/* Legend Overlay card */}
        <div className="absolute bottom-5 left-5 bg-slate-900/90 backdrop-blur-md border border-slate-800 p-4 rounded-xl shadow-2xl z-20 space-y-2.5 max-w-xs text-xs">
          <h4 className="font-bold text-slate-200 flex items-center gap-1.5 border-b border-slate-800 pb-1.5 uppercase tracking-wider text-[10px]">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <span>Map Layers Legend</span>
          </h4>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 rounded-full bg-red-500/25 border border-red-500" />
              <span className="text-slate-400">Complaint Density (Heatmap)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 bg-orange-500/15 border border-orange-500 border-dashed" />
              <span className="text-slate-400">High Priority Incident Bounds</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 bg-red-500/15 border border-red-500 border-dashed" />
              <span className="text-slate-400">Urgent Regional Outbreak Cluster</span>
            </div>
          </div>
        </div>
      </div>

      {/* Region Cluster Insights summary card */}
      <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
        <div className="text-xs space-y-1">
          <h4 className="font-bold text-slate-200">Autonomous Regional Outbreak Detection</h4>
          <p className="text-slate-400 leading-relaxed">
            The GIS Command Center runs an active spatial complaint clustering algorithm. When 3 or more complaints of the same category are logged within a 500-meter radius within a 48-hour window, the clustering engine groups them into an active regional cluster, assigns it high priority, and routes the cluster details directly to supervisor dashboards for department intervention.
          </p>
        </div>
      </div>
    </div>
  );
}
