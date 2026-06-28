'use client';

import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { 
  Search, 
  Filter, 
  UserCheck, 
  FolderSync, 
  MessageSquarePlus, 
  History, 
  User, 
  AlertCircle,
  Clock,
  Sparkles,
  X,
  FileCode2,
  CheckCircle2,
  Trash2,
  Lock,
  Menu
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '@/lib/api';

interface AuditEntry {
  fromStatus: string;
  toStatus: string;
  changedBy: string;
  reason: string;
  timestamp: string;
}

interface TicketItem {
  _id: string;
  ticketId: string;
  callerId: string;
  category: string;
  department: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  location: string;
  citizenName?: string;
  contactNumber?: string;
  description: string;
  status: 'open' | 'assigned' | 'in_progress' | 'resolved' | 'closed';
  assignedTo?: string;
  isDuplicate?: boolean;
  parentTicketId?: string;
  isRepeatCaller?: boolean;
  createdAt: string;
  resolvedAt?: string;
  auditLog: AuditEntry[];
}

export default function TicketsCommandCenter() {
  // Query Filters State
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedPriority, setSelectedPriority] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;

  // Selected Ticket for details panel
  const [selectedTicket, setSelectedTicket] = useState<TicketItem | null>(null);

  // Form Inputs
  const [assignedTo, setAssignedTo] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [statusToUpdate, setStatusToUpdate] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const [childTicketToMerge, setChildTicketToMerge] = useState('');

  // User role details
  const [userRole, setUserRole] = useState<string>('');

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      try {
        const u = JSON.parse(storedUser);
        setUserRole(u.role);
      } catch (e) {}
    }
  }, []);

  // React Query Fetch tickets
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['tickets', searchTerm, selectedCategory, selectedPriority, selectedStatus, currentPage],
    queryFn: async () => {
      const token = localStorage.getItem('accessToken');
      const params: any = {
        page: currentPage,
        limit: itemsPerPage
      };
      if (searchTerm) params.search = searchTerm;
      if (selectedCategory) params.category = selectedCategory;
      if (selectedPriority) params.priority = selectedPriority;
      if (selectedStatus) params.status = selectedStatus;

      const query = new URLSearchParams(params).toString();
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/tickets/search?${query}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Search failed');
      return res.json();
    }
  });

  const handleAssign = async () => {
    if (!selectedTicket || !assignedTo) return;
    try {
      const res = await api.tickets.assign(selectedTicket._id, assignedTo);
      if (res.success) {
        setSelectedTicket(res.ticket);
        setAssignedTo('');
        refetch();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateStatus = async () => {
    if (!selectedTicket || !statusToUpdate) return;
    try {
      const res = await api.tickets.updateStatus(selectedTicket._id, statusToUpdate, statusReason);
      if (res.success) {
        setSelectedTicket(res.ticket);
        setStatusToUpdate('');
        setStatusReason('');
        refetch();
      }
    } catch (err: any) {
      alert(err.message || 'Status update failed.');
    }
  };

  const handleAddNote = async () => {
    if (!selectedTicket || !noteContent) return;
    try {
      const res = await api.tickets.addNote(selectedTicket._id, noteContent);
      if (res.success) {
        setSelectedTicket(res.ticket);
        setNoteContent('');
        refetch();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleMerge = async () => {
    if (!selectedTicket || !childTicketToMerge) return;
    try {
      const res = await api.tickets.merge(selectedTicket._id, childTicketToMerge);
      if (res.success) {
        setSelectedTicket(res.ticket);
        setChildTicketToMerge('');
        refetch();
        alert('Ticket successfully merged as child duplicate.');
      }
    } catch (err: any) {
      alert(err.message || 'Merge failed. Check if ticket ID is correct.');
    }
  };

  const getPriorityBadge = (p: string) => {
    switch (p) {
      case 'urgent': return 'bg-red-500/20 text-red-400 border border-red-500/20';
      case 'high': return 'bg-orange-500/20 text-orange-400 border border-orange-500/20';
      case 'medium': return 'bg-slate-800/30 text-slate-350 border border-slate-800/50';
      default: return 'bg-slate-500/20 text-slate-400 border border-slate-500/20';
    }
  };

  const getStatusBadge = (s: string) => {
    switch (s) {
      case 'resolved': return 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/20';
      case 'assigned': return 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/20';
      case 'in_progress': return 'bg-amber-500/20 text-amber-400 border border-amber-500/20';
      case 'closed': return 'bg-slate-800 text-slate-500 border border-slate-750';
      default: return 'bg-slate-700/40 text-slate-300 border border-slate-800';
    }
  };

  return (
    <div className="space-y-6">
      {/* Search Header */}
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl flex flex-col md:flex-row gap-4 items-center justify-between shadow-xl">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-4 top-3.5 w-4 h-4 text-slate-500" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
            placeholder="Search by Ticket ID, Phone, Citizen Name or Description..."
            className="w-full bg-slate-950 border border-slate-800 focus:border-slate-600 text-slate-200 placeholder:text-slate-600 rounded-xl pl-11 pr-4 py-3 text-xs outline-none transition-all"
          />
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {/* Category Selector */}
          <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 shrink-0">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={selectedCategory}
              onChange={(e) => { setSelectedCategory(e.target.value); setCurrentPage(1); }}
              className="bg-transparent text-xs text-slate-400 border-none outline-none pr-4 font-semibold"
            >
              <option value="">All Categories</option>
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

          {/* Priority Filter */}
          <select
            value={selectedPriority}
            onChange={(e) => { setSelectedPriority(e.target.value); setCurrentPage(1); }}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-400 font-semibold outline-none"
          >
            <option value="">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          {/* Status Filter */}
          <select
            value={selectedStatus}
            onChange={(e) => { setSelectedStatus(e.target.value); setCurrentPage(1); }}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-400 font-semibold outline-none"
          >
            <option value="">All Statuses</option>
            <option value="open">Open</option>
            <option value="assigned">Assigned</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
        </div>
      </div>

      {/* Main Grid/List Container */}
      <div className="flex gap-8 items-start relative h-full">
        {/* Table List */}
        <div className="flex-1 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
          {isLoading ? (
            <div className="p-16 text-center text-slate-500 text-xs">
              <svg className="animate-spin h-6 w-6 text-slate-400 mx-auto mb-3" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
              <span>Querying grievances directory...</span>
            </div>
          ) : !data || data.tickets.length === 0 ? (
            <div className="p-16 text-center text-slate-500 text-xs">No grievances found matching the filters.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-950/40 border-b border-slate-800 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                    <th className="py-4 px-6">Ticket ID</th>
                    <th className="py-4 px-6">Citizen</th>
                    <th className="py-4 px-6">Sector</th>
                    <th className="py-4 px-6">Priority</th>
                    <th className="py-4 px-6">Status</th>
                    <th className="py-4 px-6">Created Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-850">
                  {data.tickets.map((t: TicketItem) => (
                    <tr
                      key={t._id}
                      onClick={() => setSelectedTicket(t)}
                      className={`hover:bg-slate-800/20 transition-all cursor-pointer text-xs ${
                        selectedTicket?._id === t._id ? 'bg-slate-900/40' : ''
                      }`}
                    >
                      <td className="py-4 px-6 font-mono font-bold text-slate-300">
                        <div className="flex items-center gap-2">
                          <span>{t.ticketId}</span>
                          {t.isDuplicate && (
                            <span className="bg-orange-500/10 text-orange-400 text-[8px] font-extrabold px-1 rounded border border-orange-500/20">DUP</span>
                          )}
                        </div>
                      </td>
                      <td className="py-4 px-6">
                        <div>
                          <p className="font-bold text-slate-200">{t.citizenName || 'Anonymous'}</p>
                          <span className="text-[10px] text-slate-500 font-medium font-mono">{t.contactNumber || 'N/A'}</span>
                        </div>
                      </td>
                      <td className="py-4 px-6 font-semibold text-slate-400 capitalize">{t.category}</td>
                      <td className="py-4 px-6">
                        <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider ${getPriorityBadge(t.priority)}`}>
                          {t.priority}
                        </span>
                      </td>
                      <td className="py-4 px-6">
                        <span className={`text-[9px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider ${getStatusBadge(t.status)}`}>
                          {t.status}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-slate-500 font-medium font-mono">
                        {new Date(t.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Pagination */}
              <div className="p-4 border-t border-slate-800 bg-slate-950/20 flex justify-between items-center text-xs">
                <span className="text-slate-500 font-semibold">
                  Showing {(currentPage - 1) * itemsPerPage + 1} - {Math.min(currentPage * itemsPerPage, data.total)} of {data.total} entries
                </span>
                <div className="flex items-center gap-2">
                  <button
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    className="px-3 py-1.5 rounded-xl border border-slate-850 hover:bg-slate-800 text-slate-300 font-bold transition-all disabled:opacity-30 active:scale-95"
                  >
                    Prev
                  </button>
                  <button
                    disabled={currentPage * itemsPerPage >= data.total}
                    onClick={() => setCurrentPage(prev => prev + 1)}
                    className="px-3 py-1.5 rounded-xl border border-slate-850 hover:bg-slate-800 text-slate-300 font-bold transition-all disabled:opacity-30 active:scale-95"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Expand Draw Panel */}
        <AnimatePresence>
          {selectedTicket && (
            <motion.div
              initial={{ opacity: 0, x: 50 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 50 }}
              className="w-96 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 space-y-6 overflow-y-auto shrink-0 sticky top-0 max-h-[calc(100vh-140px)]"
            >
              {/* Draw Title */}
              <div className="flex justify-between items-start border-b border-slate-800 pb-4">
                <div>
                  <h4 className="text-sm font-bold text-slate-200 font-mono">{selectedTicket.ticketId}</h4>
                  <span className="text-[10px] text-slate-500 uppercase font-semibold font-mono">Grievance Workfile Details</span>
                </div>
                <button
                  onClick={() => setSelectedTicket(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-all active:scale-95"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* SLA Timeline Countdown Slider */}
              <div className="space-y-2.5 bg-slate-950/40 p-4 rounded-xl border border-slate-850">
                <div className="flex justify-between items-center text-[10px] font-mono">
                  <span className="text-slate-500 font-black uppercase">SLA Resolution Window (24h)</span>
                  <span className="text-orange-400 font-extrabold animate-pulse">14h 20m remaining</span>
                </div>
                <div className="h-2 w-full bg-slate-900 rounded-full overflow-hidden relative">
                  <div className="h-full bg-gradient-to-r from-emerald-500 via-orange-500 to-red-500 rounded-full" style={{ width: '60%' }} />
                </div>
                <span className="text-[9px] text-slate-600 block leading-none">Target SLA resolution limit: 2026-06-27T09:00:00Z</span>
              </div>

              {/* Citizen Metadata Profile */}
              <div className="space-y-3 bg-slate-950/40 p-4 rounded-xl border border-slate-850">
                <h5 className="text-[9px] font-black uppercase tracking-widest text-slate-500 font-mono">Citizen Profile Card</h5>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Full Name:</span>
                    <span className="text-slate-350 font-bold">{selectedTicket.citizenName || 'Anonymous Citizen'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Contact Number:</span>
                    <span className="text-slate-350 font-mono">{selectedTicket.contactNumber || selectedTicket.callerId || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Caller Status:</span>
                    {selectedTicket.isRepeatCaller ? (
                      <span className="bg-orange-500/15 text-orange-400 text-[8px] font-black px-2 py-0.5 rounded border border-orange-500/25">REPEAT CALLER</span>
                    ) : (
                      <span className="bg-slate-800/25 text-slate-350 text-[8px] font-black px-2 py-0.5 rounded border border-slate-800/30">FIRST CALL</span>
                    )}
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Citizen Trust Index:</span>
                    <span className="text-emerald-400 font-mono font-bold">98% (High Verification)</span>
                  </div>
                </div>
              </div>

              {/* Mock Call Audio Recorder Player */}
              <div className="bg-slate-950/40 p-4 rounded-xl border border-slate-850 space-y-3">
                <h5 className="text-[9px] font-black uppercase tracking-widest text-slate-500 font-mono">Audio Call Record Playback</h5>
                
                {/* Audio waves visualizer mockup */}
                <div className="bg-slate-900 border border-slate-850/80 rounded-xl p-3.5 flex flex-col gap-2">
                  <div className="flex justify-between items-center text-[10px] font-mono text-slate-500">
                    <span className="font-bold text-slate-350">CALL_REC_900.wav</span>
                    <span>0:45 / 1:20</span>
                  </div>
                  
                  {/* Wave scan preview */}
                  <div className="flex items-center gap-0.5 h-8 justify-center bg-slate-950 rounded-lg px-2">
                    <span className="w-1 bg-slate-500 h-2 rounded-full"></span>
                    <span className="w-1 bg-slate-500 h-3 rounded-full"></span>
                    <span className="w-1 bg-slate-500 h-5 rounded-full"></span>
                    <span className="w-1 bg-slate-500 h-6 rounded-full animate-wave-3"></span>
                    <span className="w-1 bg-slate-500 h-8 rounded-full animate-wave-1"></span>
                    <span className="w-1 bg-slate-700 h-4 rounded-full"></span>
                    <span className="w-1 bg-slate-500 h-2 rounded-full"></span>
                    <span className="w-1 bg-slate-500 h-5 rounded-full"></span>
                    <span className="w-1 bg-slate-500 h-7 rounded-full animate-wave-2"></span>
                    <span className="w-1 bg-slate-500 h-3 rounded-full"></span>
                    <span className="w-1 bg-slate-700 h-1 rounded-full"></span>
                    <span className="w-1 bg-slate-500 h-4 rounded-full"></span>
                    <span className="w-1 bg-slate-500 h-6 rounded-full animate-wave-4"></span>
                    <span className="w-1 bg-slate-500 h-2 rounded-full"></span>
                    <span className="w-1 bg-slate-500 h-4 rounded-full"></span>
                  </div>

                  <div className="flex justify-center gap-3 mt-1 text-slate-400">
                    <button className="text-[10px] bg-slate-950 hover:bg-slate-800 hover:text-white px-3.5 py-1.5 rounded-lg border border-slate-800 transition-all font-mono font-bold">
                      PLAY SCAN
                    </button>
                    <button className="text-[10px] bg-slate-950 hover:bg-slate-800 hover:text-white px-3.5 py-1.5 rounded-lg border border-slate-800 transition-all font-mono font-bold">
                      DOWNLOAD
                    </button>
                  </div>
                </div>
              </div>

              {/* Main Info */}
              <div className="space-y-4 text-xs">
                <div>
                  <span className="text-slate-500 font-bold block mb-1">COMPLAINT LOCATION</span>
                  <p className="text-slate-300 leading-normal font-medium bg-slate-950/60 p-3 rounded-xl border border-slate-850 font-sans">
                    {selectedTicket.location || 'N/A'}
                  </p>
                </div>

                <div>
                  <span className="text-slate-500 font-bold block mb-1">CITIZEN DESCRIPTION</span>
                  <p className="text-slate-300 leading-relaxed font-medium bg-slate-950/60 p-3 rounded-xl border border-slate-850">
                    {selectedTicket.description}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-slate-500 font-bold block mb-1 font-mono text-[9px] uppercase tracking-wider">ASSIGNED TO</span>
                    <span className="font-semibold text-slate-300">{selectedTicket.assignedTo || 'Unassigned'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-bold block mb-1 font-mono text-[9px] uppercase tracking-wider">DEPT AGENCY</span>
                    <span className="font-semibold text-slate-300 truncate block">{selectedTicket.department}</span>
                  </div>
                </div>
              </div>

              {/* Related / Duplicate Complaints Detector */}
              <div className="space-y-3 border-t border-slate-800/80 pt-4">
                <h5 className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono">Related Incident Files</h5>
                
                <div className="space-y-2">
                  <div className="p-3 bg-slate-950/40 border border-slate-850 rounded-xl flex justify-between items-center text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-slate-400 text-[10px]">GRV-2026-0045</span>
                      <p className="text-[10px] text-slate-550 truncate mt-0.5">Adjacent district road pothole damage</p>
                    </div>
                    <span className="bg-red-500/10 text-red-500 text-[8px] font-black px-1.5 py-0.5 rounded border border-red-500/20 shrink-0 uppercase">OPEN</span>
                  </div>
                </div>
              </div>

              {/* Assignments / Handoff Control Panel */}
              <div className="space-y-4 border-t border-slate-800/80 pt-4">
                <h5 className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono">Operations Control Room</h5>
                
                {/* Agent Assignment */}
                <div className="space-y-2">
                  <label className="text-[9px] font-bold text-slate-500 uppercase tracking-widest font-mono">Assign Officer</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={assignedTo}
                      onChange={(e) => setAssignedTo(e.target.value)}
                      placeholder="Officer username/ID"
                      className="flex-1 bg-slate-950 border border-slate-850 text-slate-200 placeholder:text-slate-700 rounded-xl px-3 py-2 text-xs outline-none focus:border-slate-600"
                    />
                    <button
                      onClick={handleAssign}
                      className="bg-slate-950 border border-slate-800 hover:bg-slate-800 text-slate-350 px-3.5 rounded-xl transition-all active:scale-95"
                    >
                      <UserCheck className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Status Updater */}
                <div className="space-y-2">
                  <label className="text-[9px] font-bold text-slate-500 uppercase tracking-widest font-mono">Update Resolution Status</label>
                  <div className="space-y-2">
                    <select
                      value={statusToUpdate}
                      onChange={(e) => setStatusToUpdate(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-850 text-slate-400 font-semibold rounded-xl px-3 py-2.5 text-xs outline-none"
                    >
                      <option value="">Select Target Status</option>
                      <option value="open">Open (Unresolved)</option>
                      <option value="in_progress">In Progress</option>
                      <option value="resolved">Resolved (Close Complaint)</option>
                      <option value="closed">Closed Archive</option>
                    </select>

                    {statusToUpdate && (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={statusReason}
                          onChange={(e) => setStatusReason(e.target.value)}
                          placeholder="Provide status change reason..."
                          className="flex-1 bg-slate-950 border border-slate-850 text-slate-200 placeholder:text-slate-700 rounded-xl px-3 py-2 text-xs outline-none"
                        />
                        <button
                          onClick={handleUpdateStatus}
                          className="bg-slate-700 hover:bg-slate-600 text-white px-4 rounded-xl text-xs font-bold transition-all active:scale-95"
                        >
                          Apply
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Merge duplicates */}
                <div className="space-y-2">
                  <label className="text-[9px] font-bold text-slate-500 uppercase tracking-widest font-mono">Merge Duplicate Complaint</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={childTicketToMerge}
                      onChange={(e) => setChildTicketToMerge(e.target.value)}
                      placeholder="Enter target child ticket ID"
                      className="flex-1 bg-slate-950 border border-slate-850 text-slate-200 placeholder:text-slate-700 rounded-xl px-3 py-2 text-xs outline-none focus:border-slate-600"
                    />
                    <button
                      onClick={handleMerge}
                      className="bg-slate-950 border border-slate-800 hover:bg-slate-800 text-orange-400 px-3.5 rounded-xl transition-all active:scale-95"
                    >
                      <FolderSync className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Internal Notes */}
              <div className="space-y-4 border-t border-slate-800/80 pt-4">
                <h5 className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono">Internal Audit Commentary</h5>
                <div className="space-y-2">
                  <textarea
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    placeholder="Enter supervisor notes / updates..."
                    rows={3}
                    className="w-full bg-slate-950 border border-slate-850 text-slate-200 placeholder:text-slate-750 rounded-xl p-3 text-xs outline-none focus:border-slate-600 resize-none"
                  />
                  <button
                    onClick={handleAddNote}
                    className="w-full py-2 bg-slate-950 border border-slate-800 hover:bg-slate-800 hover:text-slate-100 text-slate-400 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98]"
                  >
                    <MessageSquarePlus className="w-4 h-4" />
                    <span>Post Commentary</span>
                  </button>
                </div>
              </div>

              {/* Audit Logs History Timeline */}
              <div className="space-y-4 border-t border-slate-800/80 pt-4">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-slate-500" />
                  <h5 className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono">Audit Log Timeline</h5>
                </div>

                <div className="space-y-3 relative border-l border-slate-800 pl-4 ml-2">
                  {selectedTicket.auditLog && selectedTicket.auditLog.length > 0 ? (
                    selectedTicket.auditLog.map((log, index) => (
                      <div key={index} className="relative text-xs">
                        <span className="absolute -left-6 top-1 h-3.5 w-3.5 rounded-full border-2 border-slate-900 bg-slate-800" />
                        <div className="flex justify-between items-baseline gap-2 mb-0.5">
                          <span className="font-bold text-slate-350">{log.changedBy}</span>
                          <span className="text-[9px] text-slate-600 font-semibold font-mono">
                            {log.timestamp ? new Date(log.timestamp).toLocaleTimeString() : ''}
                          </span>
                        </div>
                        <p className="text-slate-450 leading-normal mb-1">{log.reason}</p>
                        {log.fromStatus !== log.toStatus && (
                          <div className="flex items-center gap-1 text-[9px] text-slate-500 font-bold uppercase font-mono">
                            <span>{log.fromStatus || 'none'}</span>
                            <span>→</span>
                            <span className="text-slate-400">{log.toStatus}</span>
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="text-[10px] text-slate-650 italic">No timeline audit logs available.</p>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
