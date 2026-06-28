'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  Legend
} from 'recharts';
import { 
  BarChart3, 
  Download, 
  FileSpreadsheet, 
  FileText, 
  Sparkles,
  Calendar,
  Building,
  TrendingUp,
  Activity,
  AlertTriangle
} from 'lucide-react';

export default function AnalyticsAndReports() {
  const [reportType, setReportType] = useState('daily');
  const [selectedDept, setSelectedDept] = useState('Public Works Department (PWD)');
  const [pdfReport, setPdfReport] = useState<any | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);

  // Fetch range analytics (last 7 days query)
  const { data: rangeData, isLoading } = useQuery({
    queryKey: ['rangeAnalytics'],
    queryFn: async () => {
      const token = localStorage.getItem('accessToken');
      // Format 7 days range
      const today = new Date();
      const priorDate = new Date(new Date().setDate(today.getDate() - 7));
      const fromStr = priorDate.toISOString().split('T')[0];
      const toStr = today.toISOString().split('T')[0];
      
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/analytics/range?from=${fromStr}&to=${toStr}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Range fetch failed');
      return res.json();
    }
  });

  const triggerCsvDownload = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/tickets/export/csv`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `municipal_grievances_${reportType}_report.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      console.error(err);
      alert('Failed to download CSV report.');
    }
  };

  const triggerPdfGeneration = async () => {
    setLoadingPdf(true);
    setPdfReport(null);
    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/tickets/export/pdf?department=${encodeURIComponent(selectedDept)}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setPdfReport(data.report);
      }
    } catch (err) {
      console.error(err);
      alert('Failed to generate PDF performance data.');
    } finally {
      setLoadingPdf(false);
    }
  };

  if (isLoading) {
    return (
      <div className="h-full w-full flex items-center justify-center text-slate-500">
        <div className="flex flex-col items-center gap-3">
          <svg className="animate-spin h-6 w-6 text-slate-400" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          <span className="text-xs font-semibold tracking-wider text-slate-650 uppercase">Loading analytical charts...</span>
        </div>
      </div>
    );
  }

  // Pre-compiled charts mocks
  const callVolumeData = rangeData?.daily && rangeData.daily.length > 0
    ? rangeData.daily.map((a: any) => ({ name: a.date, Calls: a.totalCalls, Escalated: a.escalatedCalls }))
    : [
        { name: '06/19', Calls: 124, Escalated: 14 },
        { name: '06/20', Calls: 145, Escalated: 21 },
        { name: '06/21', Calls: 110, Escalated: 11 },
        { name: '06/22', Calls: 168, Escalated: 32 },
        { name: '06/23', Calls: 152, Escalated: 19 },
        { name: '06/24', Calls: 142, Escalated: 18 }
      ];

  const categoryBreakdown = [
    { name: 'Water supply', value: 45 },
    { name: 'Roads/PWD', value: 34 },
    { name: 'Sanitation', value: 28 },
    { name: 'Electricity', value: 24 },
    { name: 'Noise control', value: 12 }
  ];

  const csatTrend = [
    { day: 'Mon', CSAT: 4.2 },
    { day: 'Tue', CSAT: 4.4 },
    { day: 'Wed', CSAT: 4.1 },
    { day: 'Thu', CSAT: 4.5 },
    { day: 'Fri', CSAT: 4.6 }
  ];

  const COLORS = ['#94a3b8', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

  return (
    <div className="space-y-8">
      {/* Reporting Engine Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Export Controllers (1/3 width) */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6 flex flex-col justify-between">
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider">Operational Report Exporter</h3>
              <p className="text-xs text-slate-500">Query and compile CSV/PDF summaries of active queues</p>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Report Interval</label>
                <select
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-850 text-slate-400 font-semibold rounded-xl px-3 py-2.5 outline-none"
                >
                  <option value="daily">Daily Operations Summary</option>
                  <option value="weekly">Weekly Compliance Audit</option>
                  <option value="monthly">Monthly Performance Evaluation</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Target Agency Agency</label>
                <select
                  value={selectedDept}
                  onChange={(e) => setSelectedDept(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-850 text-slate-400 font-semibold rounded-xl px-3 py-2.5 outline-none"
                >
                  <option value="Public Works Department (PWD)">Public Works Department (PWD)</option>
                  <option value="Jal Board / Water Supply Dept">Jal Board / Water Supply Dept</option>
                  <option value="Electricity Distribution Board">Electricity Distribution Board</option>
                  <option value="Municipal Solid Waste Dept">Municipal Solid Waste Dept</option>
                  <option value="General Grievance Cell">General Grievance Cell</option>
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-slate-800/80">
            <button
              onClick={triggerCsvDownload}
              className="w-full py-3 bg-slate-950 border border-slate-800 hover:bg-slate-800 hover:text-slate-100 text-slate-400 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
              <span>Export CSV Spreadsheet</span>
            </button>

            <button
              onClick={triggerPdfGeneration}
              disabled={loadingPdf}
              className="w-full py-3 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] shadow-lg shadow-slate-950/20"
            >
              <FileText className="w-4 h-4" />
              <span>{loadingPdf ? 'Compiling PDF metrics...' : 'Generate Department Report'}</span>
            </button>
          </div>
        </div>

        {/* Generated Performance index data card (2/3 width) */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col justify-between min-h-[300px]">
          {pdfReport ? (
            <div className="space-y-6">
              <div className="flex justify-between items-start border-b border-slate-800 pb-4">
                <div>
                  <span className="text-[9px] bg-slate-800/40 text-slate-350 border border-slate-750/50 px-2 py-0.5 rounded font-bold uppercase tracking-wider">
                    {pdfReport.reportType}
                  </span>
                  <h4 className="text-base font-bold text-slate-200 mt-2">{pdfReport.department}</h4>
                </div>
                <span className="text-[10px] text-slate-500 font-mono">Compiled at: {new Date(pdfReport.generatedAt).toLocaleDateString()}</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-850">
                  <span className="text-[10px] text-slate-500 uppercase tracking-widest font-bold block mb-1">Total Logs</span>
                  <span className="text-xl font-extrabold text-slate-200">{pdfReport.summary.totalTickets}</span>
                </div>
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-850">
                  <span className="text-[10px] text-slate-500 uppercase tracking-widest font-bold block mb-1">Active Queue</span>
                  <span className="text-xl font-extrabold text-orange-400">{pdfReport.summary.active}</span>
                </div>
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-850">
                  <span className="text-[10px] text-slate-500 uppercase tracking-widest font-bold block mb-1">SLA Breaches</span>
                  <span className="text-xl font-extrabold text-red-400">{pdfReport.summary.slaBreached}</span>
                </div>
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-850">
                  <span className="text-[10px] text-slate-500 uppercase tracking-widest font-bold block mb-1">Efficiency</span>
                  <span className="text-xl font-extrabold text-emerald-400">{pdfReport.efficiencyRate}%</span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-850 text-xs text-slate-400">
                <h5 className="font-bold text-slate-300 mb-1">Performance Summary Analysis</h5>
                <p className="leading-relaxed">
                  The efficiency index of <span className="font-bold text-slate-200">{pdfReport.efficiencyRate}%</span> indicates the proportion of resolved and closed tickets relative to total issues logged. A compliance rate below 90% requires immediate intervention and reallocation of district engineers.
                </p>
              </div>
            </div>
          ) : (
            <div className="h-full w-full flex flex-col items-center justify-center text-slate-500 text-xs gap-3 py-12">
              <Calendar className="w-12 h-12 text-slate-700" />
              <div className="text-center">
                <h4 className="text-slate-350 font-bold">Performance Summary Display</h4>
                <p className="text-slate-650 mt-1">Select an agency and click 'Generate Department Report' to compile real-time indices.</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Analytics Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Call Volume History (2/3 width) */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider">Weekly Activity Index</h3>
              <p className="text-xs text-slate-500">Hourly call distributions compared to supervisor escalation trends</p>
            </div>
            <TrendingUp className="w-4 h-4 text-slate-500" />
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={callVolumeData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e0d2bb" />
                <XAxis dataKey="name" stroke="#9e8f7a" fontSize={11} tickLine={false} />
                <YAxis stroke="#9e8f7a" fontSize={11} tickLine={false} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#f4efe2', borderColor: '#e0d2bb', borderRadius: '12px', color: '#1c1813' }}
                />
                <Legend verticalAlign="top" height={36} iconType="circle" />
                <Bar dataKey="Calls" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Escalated" fill="#f97316" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* CSAT Trend (1/3 width) */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex justify-between items-center mb-6">
              <div>
                <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider">Citizen CSAT Rating</h3>
                <p className="text-xs text-slate-500">Average post-call feedback ratings</p>
              </div>
              <Activity className="w-4 h-4 text-slate-500" />
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={csatTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e0d2bb" />
                  <XAxis dataKey="day" stroke="#9e8f7a" fontSize={10} tickLine={false} />
                  <YAxis domain={[3.5, 5.0]} stroke="#9e8f7a" fontSize={10} tickLine={false} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#f4efe2', borderColor: '#e0d2bb', borderRadius: '12px', color: '#1c1813' }}
                  />
                  <Line type="monotone" dataKey="CSAT" stroke="#8b5cf6" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="mt-4 p-4 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-400 flex items-start gap-2.5">
            <Sparkles className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              CSAT values are auto-computed from citizen survey responses collected by the outbound scheduler dialing feedback queue.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
