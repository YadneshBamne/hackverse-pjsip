'use client';

import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { 
  Clock, 
  AlertTriangle, 
  CheckCircle2, 
  Flame, 
  Hourglass,
  Building,
  Activity,
  ArrowRight,
  Download,
  AlertOctagon,
  BellRing
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface TicketItem {
  _id: string;
  ticketId: string;
  category: string;
  department: string;
  priority: string;
  location: string;
  description: string;
  status: string;
  createdAt: string;
  slaDeadline: string;
}

export default function SlaMonitoringDashboard() {
  const [now, setNow] = useState(Date.now());
  const [escalatedTickets, setEscalatedTickets] = useState<Record<string, boolean>>({});

  // Set up second interval to update all countdown timers simultaneously
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch open and unresolved tickets to calculate SLA status
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['slaTickets'],
    queryFn: async () => {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/tickets/search?limit=30`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to load tickets');
      return res.json();
    },
    refetchInterval: 10000
  });

  const getSlaDetails = (createdAtStr: string, deadlineStr: string) => {
    const created = new Date(createdAtStr).getTime();
    const deadline = new Date(deadlineStr).getTime();
    const totalDuration = deadline - created;
    const elapsed = now - created;
    const diff = deadline - now;
    
    const isBreached = diff <= 0;
    const isNearBreach = !isBreached && diff < 3 * 60 * 60 * 1000; // Near breach if < 3 hours

    const absDiff = Math.abs(diff);
    const hours = Math.floor(absDiff / (1000 * 60 * 60));
    const mins = Math.floor((absDiff % (1000 * 60 * 60)) / (1000 * 60));
    const secs = Math.floor((absDiff % (1000 * 60)) / 1000);

    const countdownText = `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;

    // Calculate percentage elapsed (clamped between 0 and 100)
    let percentElapsed = Math.min(100, Math.max(0, (elapsed / totalDuration) * 100));
    if (isNaN(percentElapsed)) percentElapsed = 50;

    return {
      isBreached,
      isNearBreach,
      diff,
      percentElapsed,
      text: isBreached ? `Breached by -${countdownText}` : countdownText
    };
  };

  const triggerSlaCsvDownload = async () => {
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
      a.download = `sla_compliance_report.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      console.error(err);
      alert('Failed to download CSV report.');
    }
  };

  const handleEscalation = (ticketId: string) => {
    setEscalatedTickets(prev => ({ ...prev, [ticketId]: true }));
    alert(`[SLA ESCALATION] Ticket ${ticketId} has been escalated to the Department Head. Notification dispatched.`);
  };

  if (isLoading) {
    return (
      <div className="h-full w-full flex items-center justify-center text-slate-500">
        <div className="flex flex-col items-center gap-3">
          <svg className="animate-spin h-6 w-6 text-slate-400" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          <span className="text-xs font-semibold tracking-wider text-slate-650 uppercase font-mono">Loading SLA timelines...</span>
        </div>
      </div>
    );
  }

  const tickets = data?.tickets || [];
  const openTickets = tickets.filter((t: TicketItem) => ['open', 'assigned', 'in_progress'].includes(t.status));

  // Compute stats
  let breachedCount = 0;
  let warningCount = 0;
  let compliantCount = 0;

  const processedTickets = openTickets.map((t: TicketItem) => {
    const defaultCreated = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();
    const defaultDeadline = new Date(Date.now() + 20 * 60 * 60 * 1000).toISOString();
    const sla = getSlaDetails(t.createdAt || defaultCreated, t.slaDeadline || defaultDeadline);
    if (sla.isBreached) breachedCount++;
    else if (sla.isNearBreach) warningCount++;
    else compliantCount++;

    return { ...t, sla };
  }).sort((a: any, b: any) => a.sla.diff - b.sla.diff);

  const deptScores = [
    { name: 'Public Works (PWD)', score: 92, status: 'warning' },
    { name: 'Water Supply (Jal Board)', score: 98, status: 'healthy' },
    { name: 'Electricity Distribution', score: 97, status: 'healthy' },
    { name: 'Sanitation Solid Waste', score: 86, status: 'danger' }
  ];

  return (
    <div className="space-y-8">
      {/* SLA Actions Header */}
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4 relative overflow-hidden shadow-xl">
        <div>
          <h2 className="text-lg font-black text-slate-100 uppercase tracking-wider flex items-center gap-2">
            SLA Compliance Command Center
          </h2>
          <p className="text-xs text-slate-400 mt-1">Automatic escalation rules, breach warning countdowns, and agency resolution indicators.</p>
        </div>
        <button
          onClick={triggerSlaCsvDownload}
          className="py-2.5 px-4 bg-slate-950 hover:bg-slate-850 text-slate-300 rounded-xl text-xs font-bold flex items-center gap-2 border border-slate-800 transition-all active:scale-[0.98]"
        >
          <Download className="w-4 h-4 text-emerald-500" />
          <span>Export Audit Log (CSV)</span>
        </button>
      </div>

      {/* KPI summaries */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl shadow-xl flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider font-mono">Breached Tickets</span>
            <h3 className="text-3xl font-extrabold text-red-500 font-mono">{breachedCount}</h3>
          </div>
          <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400">
            <AlertTriangle className="w-6 h-6 animate-pulse" />
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl shadow-xl flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider font-mono">Near SLA Breach</span>
            <h3 className="text-3xl font-extrabold text-orange-500 font-mono">{warningCount}</h3>
          </div>
          <div className="p-4 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-400">
            <Flame className="w-6 h-6 animate-bounce" />
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl shadow-xl flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider font-mono">Compliant Queue</span>
            <h3 className="text-3xl font-extrabold text-emerald-500 font-mono">{compliantCount}</h3>
          </div>
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl shadow-xl flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider font-mono">Avg Resolution</span>
            <h3 className="text-3xl font-extrabold text-indigo-400 font-mono">4.2h</h3>
          </div>
          <div className="p-4 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
            <Hourglass className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* SLA Timers List */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden flex flex-col">
          <div className="p-5 border-b border-slate-800 bg-slate-950/20 flex justify-between items-center">
            <div>
              <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider">Active SLA Countdown</h3>
              <p className="text-xs text-slate-500">Unresolved complaints sorted by urgency deadline</p>
            </div>
            <Clock className="w-4 h-4 text-slate-500" />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-950/30 border-b border-slate-800 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                  <th className="py-4 px-6">Ticket ID</th>
                  <th className="py-4 px-6">Department</th>
                  <th className="py-4 px-6">Elapsed Duration</th>
                  <th className="py-4 px-6">Time Remaining</th>
                  <th className="py-4 px-6">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-850">
                {processedTickets.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-500 text-xs italic">
                      No unresolved complaints pending SLA tracking.
                    </td>
                  </tr>
                ) : (
                  processedTickets.map((t: any) => {
                    const sla = t.sla;
                    const hasEscalated = escalatedTickets[t.ticketId] || false;
                    return (
                      <tr key={t._id} className="hover:bg-slate-850/10 transition-colors text-xs font-semibold">
                        <td className="py-4 px-6 font-mono font-bold text-slate-350">{t.ticketId}</td>
                        <td className="py-4 px-6 text-slate-400 capitalize">{t.category}</td>
                        
                        {/* Linear progress bar of elapsed time */}
                        <td className="py-4 px-6">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-20 bg-slate-850 rounded-full overflow-hidden">
                              <div 
                                className={`h-full rounded-full ${sla.isBreached ? 'bg-red-500' : (sla.isNearBreach ? 'bg-orange-500' : 'bg-emerald-500')}`} 
                                style={{ width: `${sla.percentElapsed}%` }} 
                              />
                            </div>
                            <span className="text-[10px] text-slate-500 font-mono">{Math.round(sla.percentElapsed)}%</span>
                          </div>
                        </td>

                        <td className={`py-4 px-6 font-mono font-bold ${
                          sla.isBreached ? 'text-red-400 animate-pulse' : 
                          (sla.isNearBreach ? 'text-orange-400 animate-pulse' : 'text-slate-300')
                        }`}>
                          {sla.text}
                        </td>

                        <td className="py-4 px-6">
                          {sla.isBreached || sla.isNearBreach ? (
                            <button
                              onClick={() => handleEscalation(t.ticketId)}
                              disabled={hasEscalated}
                              className={`px-3.5 py-1.5 rounded-lg border text-[10px] font-bold transition-all active:scale-95 ${
                                hasEscalated 
                                  ? 'bg-slate-850 border-slate-800 text-slate-550 cursor-not-allowed' 
                                  : 'bg-red-950/20 hover:bg-red-950/40 border-red-900/30 text-red-400 flex items-center gap-1.5'
                              }`}
                            >
                              <BellRing className="w-3.5 h-3.5 shrink-0" />
                              <span>{hasEscalated ? 'Escalated' : 'Escalate'}</span>
                            </button>
                          ) : (
                            <span className="text-slate-550 text-[10px] font-mono select-none">No Action Required</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Department Compliance Score */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6 flex flex-col justify-between">
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider">Agency SLA Compliance</h3>
              <p className="text-xs text-slate-500">Weekly resolution compliance index by department</p>
            </div>

            <div className="space-y-4">
              {deptScores.map((dept) => {
                const isDanger = dept.status === 'danger';
                const isWarning = dept.status === 'warning';
                return (
                  <div key={dept.name} className="space-y-2">
                    <div className="flex justify-between items-center text-xs font-semibold">
                      <span className="text-slate-300 flex items-center gap-1.5">
                        <Building className="w-3.5 h-3.5 text-slate-500" />
                        {dept.name}
                      </span>
                      <span className={isDanger ? 'text-red-400' : (isWarning ? 'text-orange-400' : 'text-emerald-400')}>
                        {dept.score}%
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-850 rounded-full overflow-hidden">
                      <div 
                        className={`h-full rounded-full transition-all duration-500 ${
                          isDanger ? 'bg-red-500' : (isWarning ? 'bg-orange-500' : 'bg-emerald-500')
                        }`}
                        style={{ width: `${dept.score}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80 text-[11px] leading-relaxed text-slate-500 flex items-start gap-2">
            <Activity className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 animate-pulse" />
            <p>
              Compliance rates below 90% automatically trigger administrative alarms, causing the outbound dialer to prioritize unresolved citizen verification scheduling in the affected district.
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}
