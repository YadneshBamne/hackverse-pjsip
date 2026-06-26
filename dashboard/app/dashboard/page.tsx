'use client';

import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Phone, CheckCircle, AlertCircle, Activity } from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar
} from 'recharts';
import { useSocket } from '@/lib/socket';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

function authHeader() {
  const token = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : '';
  return { Authorization: `Bearer ${token}` };
}

export default function DashboardOverview() {
  const socket = useSocket();
  const [activeCallCount, setActiveCallCount] = useState<number | null>(null);

  const { data: statsRes, isLoading, refetch } = useQuery({
    queryKey: ['dailyStats'],
    queryFn: async () => {
      const res = await fetch(`${API}/analytics/daily`, { headers: authHeader() });
      if (!res.ok) throw new Error('Failed');
      return res.json();
    },
    refetchInterval: 15000,
    retry: false,
  });

  useEffect(() => {
    fetch(`${API}/monitor/active-calls`, { headers: authHeader() })
      .then(r => r.json())
      .then(d => { if (d.success) setActiveCallCount(d.activeCalls?.length ?? 0); })
      .catch(() => setActiveCallCount(0));

    if (!socket) return;
    socket.on('call_started', () => { setActiveCallCount(p => (p ?? 0) + 1); refetch(); });
    socket.on('call_ended', () => { setActiveCallCount(p => Math.max(0, (p ?? 1) - 1)); refetch(); });
    return () => { socket.off('call_started'); socket.off('call_ended'); };
  }, [socket, refetch]);

  const d = statsRes?.analytics;

  const langData = d ? [
    { name: 'English', value: d.byLanguage?.en || 0 },
    { name: 'Hindi', value: d.byLanguage?.hi || 0 },
    { name: 'Marathi', value: d.byLanguage?.mr || 0 },
  ] : [];

  const catData = d ? Object.entries(d.byCategory || {}).map(([k, v]) => ({
    name: k.charAt(0).toUpperCase() + k.slice(1),
    count: v as number,
  })) : [];

  const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

  if (isLoading) {
    return (
      <div className="h-64 flex items-center justify-center text-slate-500 text-sm">
        Loading...
      </div>
    );
  }

  const kpis = [
    { label: "Today's Calls", value: d?.totalCalls ?? '—', icon: Phone, color: '#3b82f6' },
    { label: 'Active Calls', value: activeCallCount ?? '—', icon: Activity, color: '#10b981', live: true },
    { label: 'Resolved', value: d?.completedCalls ?? '—', icon: CheckCircle, color: '#6366f1' },
    { label: 'Escalations', value: d?.escalatedCalls ?? '—', icon: AlertCircle, color: '#f59e0b' },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map(k => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex items-center gap-4">
              <div className="p-2 rounded-lg" style={{ background: `${k.color}18` }}>
                <Icon className="w-5 h-5" style={{ color: k.color }} />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-medium">{k.label}</p>
                <div className="flex items-baseline gap-1.5">
                  <p className="text-2xl font-bold text-slate-100">{k.value}</p>
                  {k.live && (
                    <span className="text-[9px] font-bold text-emerald-400 uppercase tracking-wider animate-pulse">live</span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {!d ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-500 text-sm">
          No data available yet — calls will appear here once the system processes them.
        </div>
      ) : (
        <>
          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Category breakdown */}
            <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-4">Complaints by Category</h3>
              {catData.length === 0 ? (
                <div className="h-48 flex items-center justify-center text-slate-600 text-sm">No data</div>
              ) : (
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={catData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="name" stroke="#475569" fontSize={11} tickLine={false} />
                      <YAxis stroke="#475569" fontSize={11} tickLine={false} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', borderRadius: '8px', fontSize: '12px' }}
                      />
                      <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Language split */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-4">Language Split</h3>
              {langData.every(l => l.value === 0) ? (
                <div className="h-48 flex items-center justify-center text-slate-600 text-sm">No data</div>
              ) : (
                <>
                  <div className="h-36">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={langData} cx="50%" cy="50%" innerRadius={40} outerRadius={60}
                          paddingAngle={4} dataKey="value">
                          {langData.map((_, i) => <Cell key={i} fill={COLORS[i]} />)}
                        </Pie>
                        <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', borderRadius: '8px', fontSize: '12px' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex justify-around mt-2 text-xs">
                    {langData.map((l, i) => (
                      <div key={l.name} className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full" style={{ background: COLORS[i] }} />
                        <span className="text-slate-400">{l.name}</span>
                        <span className="font-bold text-slate-200">{l.value}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Sentiment Summary */}
          {d.sentimentCounts && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-4">Caller Sentiment</h3>
              <div className="flex gap-6">
                {Object.entries(d.sentimentCounts).map(([key, val]) => {
                  const color = key === 'positive' ? '#10b981' : key === 'negative' ? '#ef4444' : '#64748b';
                  return (
                    <div key={key} className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: color }} />
                      <span className="text-slate-400 text-sm capitalize">{key}</span>
                      <span className="text-slate-200 font-bold text-sm">{val as number}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
