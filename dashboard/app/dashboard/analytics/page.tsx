'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend
} from 'recharts';
import { FileSpreadsheet, FileText, Calendar } from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('accessToken')}` });

export default function AnalyticsPage() {
  const [reportType, setReportType] = useState('daily');
  const [selectedDept, setSelectedDept] = useState('Public Works Department (PWD)');
  const [pdfReport, setPdfReport] = useState<any>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);

  const { data: rangeData, isLoading } = useQuery({
    queryKey: ['rangeAnalytics'],
    queryFn: async () => {
      const today = new Date();
      const from = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
      const to = today.toISOString().split('T')[0];
      const res = await fetch(`${API}/analytics/range?from=${from}&to=${to}`, { headers: authHeader() });
      if (!res.ok) throw new Error('Failed');
      return res.json();
    },
    retry: false,
  });

  const callVolumeData = rangeData?.analytics?.length > 0
    ? rangeData.analytics.map((a: any) => ({ name: a.date, Calls: a.totalCalls, Escalated: a.escalatedCalls }))
    : [];

  const downloadCsv = async () => {
    try {
      const res = await fetch(`${API}/tickets/export/csv`, { headers: authHeader() });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `grievances_${reportType}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
    } catch { alert('CSV export failed.'); }
  };

  const generatePdf = async () => {
    setLoadingPdf(true); setPdfReport(null);
    try {
      const res = await fetch(`${API}/tickets/export/pdf?department=${encodeURIComponent(selectedDept)}`, { headers: authHeader() });
      const data = await res.json();
      if (data.success) setPdfReport(data.report);
    } catch { alert('Report generation failed.'); }
    finally { setLoadingPdf(false); }
  };

  if (isLoading) {
    return <div className="h-48 flex items-center justify-center text-slate-500 text-sm">Loading...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Export panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-200">Export Reports</h3>
            <p className="text-xs text-slate-500 mt-0.5">Download CSV or generate department summary</p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 block mb-1">Report type</label>
              <select
                value={reportType}
                onChange={e => setReportType(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 text-slate-300 text-sm rounded-lg px-3 py-2 outline-none"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-1">Department</label>
              <select
                value={selectedDept}
                onChange={e => setSelectedDept(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 text-slate-300 text-sm rounded-lg px-3 py-2 outline-none"
              >
                <option>Public Works Department (PWD)</option>
                <option>Jal Board / Water Supply Dept</option>
                <option>Electricity Distribution Board</option>
                <option>Municipal Solid Waste Dept</option>
                <option>General Grievance Cell</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-800">
            <button onClick={downloadCsv}
              className="w-full py-2 bg-slate-950 border border-slate-800 hover:bg-slate-800 text-slate-300 text-sm rounded-lg flex items-center justify-center gap-2 transition-colors">
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              Export CSV
            </button>
            <button onClick={generatePdf} disabled={loadingPdf}
              className="w-full py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm rounded-lg flex items-center justify-center gap-2 transition-colors font-medium">
              <FileText className="w-4 h-4" />
              {loadingPdf ? 'Generating...' : 'Generate Report'}
            </button>
          </div>
        </div>

        {/* Report result panel */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5 min-h-48">
          {pdfReport ? (
            <div className="space-y-4">
              <div className="flex justify-between items-start border-b border-slate-800 pb-3">
                <div>
                  <p className="text-xs text-blue-400 font-medium">{pdfReport.reportType}</p>
                  <h4 className="text-base font-semibold text-slate-200 mt-0.5">{pdfReport.department}</h4>
                </div>
                <span className="text-xs text-slate-500">{new Date(pdfReport.generatedAt).toLocaleDateString()}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Total Tickets', value: pdfReport.summary.totalTickets, color: 'text-slate-200' },
                  { label: 'Active', value: pdfReport.summary.active, color: 'text-orange-400' },
                  { label: 'SLA Breached', value: pdfReport.summary.slaBreached, color: 'text-red-400' },
                  { label: 'Efficiency', value: `${pdfReport.efficiencyRate}%`, color: 'text-emerald-400' },
                ].map(s => (
                  <div key={s.label} className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-center">
                    <p className="text-[11px] text-slate-500 mb-1">{s.label}</p>
                    <p className={`text-xl font-bold ${s.color}`}>{s.value}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-slate-600 gap-3 py-12">
              <Calendar className="w-10 h-10 text-slate-700" />
              <p className="text-sm">Select a department and click "Generate Report"</p>
            </div>
          )}
        </div>
      </div>

      {/* Weekly call volume */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-200 mb-4">Weekly Call Volume</h3>
        {callVolumeData.length === 0 ? (
          <div className="h-48 flex items-center justify-center text-slate-600 text-sm">
            No data for the last 7 days yet.
          </div>
        ) : (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={callVolumeData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" stroke="#475569" fontSize={11} tickLine={false} />
                <YAxis stroke="#475569" fontSize={11} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', borderRadius: '8px', fontSize: '12px' }} />
                <Legend iconType="circle" />
                <Bar dataKey="Calls" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Escalated" fill="#f97316" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
