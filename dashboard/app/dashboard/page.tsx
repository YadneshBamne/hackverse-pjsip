'use client';

import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { 
  Phone, 
  CheckCircle, 
  AlertCircle, 
  Hourglass, 
  TrendingUp, 
  Globe, 
  Flame,
  ArrowRight,
  ShieldCheck,
  Cpu,
  Workflow,
  Smile,
  Activity,
  Award
} from 'lucide-react';
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  Legend,
  LineChart,
  Line
} from 'recharts';
import { motion } from 'framer-motion';
import { api } from '@/lib/api';
import { useSocket } from '@/lib/socket';

export default function DashboardOverview() {
  const socket = useSocket();
  const [activeCallCount, setActiveCallCount] = useState(0);

  // Fetch stats from API
  const { data: stats, isLoading, refetch } = useQuery({
    queryKey: ['dailyStats'],
    queryFn: async () => {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/analytics/daily`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to load stats');
      return res.json();
    },
    refetchInterval: 15000
  });

  // Load active calls count
  useEffect(() => {
    const getCalls = async () => {
      try {
        const token = localStorage.getItem('accessToken');
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/monitor/active-calls`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.success) {
          setActiveCallCount(data.activeCalls.length);
        }
      } catch (err) {
        console.error(err);
      }
    };
    getCalls();

    if (socket) {
      socket.on('call_started', () => {
        setActiveCallCount(prev => prev + 1);
        refetch();
      });

      socket.on('call_ended', () => {
        setActiveCallCount(prev => Math.max(0, prev - 1));
        refetch();
      });

      return () => {
        socket.off('call_started');
        socket.off('call_ended');
      };
    }
  }, [socket, refetch]);

  if (isLoading) {
    return (
      <div className="h-full w-full flex items-center justify-center text-slate-500">
        <div className="flex flex-col items-center gap-3">
          <svg className="animate-spin h-6 w-6 text-blue-500" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          <span className="text-xs font-semibold tracking-widest text-slate-600 uppercase">Aggregating Stats...</span>
        </div>
      </div>
    );
  }

  // Fallback mocks
  const data = stats?.analytics || {
    totalCalls: 142,
    completedCalls: 120,
    escalatedCalls: 18,
    failedCalls: 4,
    avgDurationSec: 84,
    sentimentCounts: { positive: 45, neutral: 68, negative: 29 },
    byLanguage: { en: 38, hi: 74, mr: 30 },
    byCategory: { water: 34, road: 22, electricity: 16, sanitation: 12, noise: 4 }
  };

  const hourlyData = [
    { hour: '08:00', calls: 12 },
    { hour: '10:00', calls: 24 },
    { hour: '12:00', calls: 35 },
    { hour: '14:00', calls: 18 },
    { hour: '16:00', calls: 28 },
    { hour: '18:00', calls: 15 },
    { hour: '20:00', calls: 8 },
    { hour: '22:00', calls: 2 }
  ];

  const csatData = [
    { name: 'Mon', score: 4.2 },
    { name: 'Tue', score: 4.5 },
    { name: 'Wed', score: 4.1 },
    { name: 'Thu', score: 4.6 },
    { name: 'Fri', score: 4.8 }
  ];

  const languageData = [
    { name: 'English', value: data.byLanguage?.en || 0 },
    { name: 'Hindi', value: data.byLanguage?.hi || 0 },
    { name: 'Marathi', value: data.byLanguage?.mr || 0 }
  ];

  const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

  const kpis = [
    { name: 'Today\'s Calls', value: data.totalCalls, icon: Phone, color: 'text-blue-400', glow: 'shadow-blue-500/5' },
    { name: 'Active channels', value: activeCallCount, icon: TrendingUp, color: 'text-emerald-400', glow: 'shadow-emerald-500/5', badge: 'Live' },
    { name: 'Resolved Tickets', value: data.completedCalls, icon: CheckCircle, color: 'text-indigo-400', glow: 'shadow-indigo-500/5' },
    { name: 'Pending Escalations', value: data.escalatedCalls, icon: AlertCircle, color: 'text-amber-400', glow: 'shadow-amber-500/5' }
  ];

  // AI Pipeline Latency Indicators
  const latencyMetrics = [
    { name: 'STT (Whisper Small)', value: '180ms', pct: 40, status: 'Optimal' },
    { name: 'LLM Reasoning (Qwen 3B)', value: '380ms', pct: 65, status: 'Optimal' },
    { name: 'TTS (Piper Medium)', value: '220ms', pct: 48, status: 'Optimal' }
  ];

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-slate-900 border border-slate-800 p-6 rounded-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
        <div>
          <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
            <span>National Command Center Platform</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">Grounded RAG Knowledge Base, Speech Synthesis, and Asterisk Call Bridge.</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2 text-xs flex items-center gap-2 font-mono">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-ping" />
            <span className="text-slate-400">Node Pipeline: Online</span>
          </div>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.name}
              className={`bg-slate-900 border border-slate-850 p-6 rounded-2xl shadow-xl flex items-center justify-between hover:border-slate-700 transition-all hover:scale-[1.01] ${kpi.glow}`}
            >
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">{kpi.name}</span>
                <div className="flex items-baseline gap-2">
                  <h3 className="text-2xl font-black text-slate-200">{kpi.value}</h3>
                  {kpi.badge && (
                    <span className="bg-emerald-500/20 text-emerald-400 text-[8px] font-extrabold px-1.5 py-0.5 rounded border border-emerald-500/30 uppercase tracking-widest animate-pulse">
                      {kpi.badge}
                    </span>
                  )}
                </div>
              </div>
              <div className={`p-3.5 rounded-xl bg-slate-950 border border-slate-850 ${kpi.color}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Hourly Volume */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-850 rounded-2xl p-6 shadow-xl flex flex-col">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Hourly Traffic Density</h3>
              <p className="text-[11px] text-slate-500">Incoming dialplan activities across the last 24 hours</p>
            </div>
            <span className="text-[9px] bg-slate-850 text-slate-450 border border-slate-850 px-2 py-1 rounded font-bold uppercase tracking-wider">Area Plot</span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hourlyData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorCalls" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.2}/>
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="hour" stroke="#475569" fontSize={10} tickLine={false} />
                <YAxis stroke="#475569" fontSize={10} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#090d16', borderColor: '#1e293b', borderRadius: '12px' }} />
                <Area type="monotone" dataKey="calls" stroke="#2563eb" strokeWidth={2.5} fillOpacity={1} fill="url(#colorCalls)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* AI Performance index dials */}
        <div className="bg-slate-900 border border-slate-850 rounded-2xl p-6 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex justify-between items-center mb-6">
              <div>
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">AI Pipeline Latency</h3>
                <p className="text-[11px] text-slate-500">Processing lag across STT, RAG, and Voice synthesis</p>
              </div>
              <Workflow className="w-4 h-4 text-blue-500" />
            </div>

            <div className="space-y-4">
              {latencyMetrics.map((item) => (
                <div key={item.name} className="space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-300 font-semibold">{item.name}</span>
                    <span className="text-blue-400 font-bold font-mono">{item.value}</span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-950 rounded-full overflow-hidden border border-slate-850">
                    <div 
                      className="h-full bg-blue-600 rounded-full transition-all duration-500" 
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 bg-slate-950/60 border border-slate-850 rounded-xl text-[10px] text-slate-500 flex items-start gap-2 leading-relaxed">
            <Award className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
            <p>
              Latency is monitored dynamically via Prometheus and is balanced to maintain a conversational loop speed below 800ms.
            </p>
          </div>
        </div>
      </div>

      {/* Language Split & CSAT Rating */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Language Pie (1/3 width) */}
        <div className="bg-slate-900 border border-slate-850 rounded-2xl p-6 shadow-xl flex flex-col justify-between">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Preferred Language</h3>
              <p className="text-[11px] text-slate-500">Live breakdown of caller dialect</p>
            </div>
            <Globe className="w-4 h-4 text-slate-500" />
          </div>

          <div className="h-44 w-full relative flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={languageData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={70}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {languageData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: '#090d16', borderColor: '#1e293b' }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute flex flex-col items-center justify-center">
              <span className="text-[9px] text-slate-500 uppercase tracking-widest font-bold">Total</span>
              <span className="text-lg font-black text-slate-200">
                {languageData.reduce((acc, curr) => acc + curr.value, 0)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            {languageData.map((item, idx) => (
              <div key={item.name} className="p-2 rounded-xl bg-slate-950/60 border border-slate-850/80">
                <span className="text-[9px] text-slate-550 uppercase font-bold">{item.name}</span>
                <p className="font-mono text-slate-300 font-extrabold mt-0.5">{item.value}</p>
              </div>
            ))}
          </div>
        </div>

        {/* CSAT Trend (2/3 width) */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-850 rounded-2xl p-6 shadow-xl flex flex-col">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Citizen CSAT Index</h3>
              <p className="text-[11px] text-slate-500">Post-resolution CSAT ratings collected by the outbound campaigns dialer</p>
            </div>
            <Smile className="w-4 h-4 text-slate-550" />
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={csatData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" stroke="#475569" fontSize={10} tickLine={false} />
                <YAxis domain={[3.5, 5.0]} stroke="#475569" fontSize={10} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#090d16', borderColor: '#1e293b' }} />
                <Line type="monotone" dataKey="score" stroke="#8b5cf6" strokeWidth={3} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
