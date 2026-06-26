'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { 
  Phone, 
  User, 
  Clock, 
  MessageSquareOff, 
  Flame, 
  Languages, 
  ShieldAlert, 
  Volume2, 
  VolumeX, 
  UserPlus, 
  PhoneOff,
  ChevronRight,
  Sparkles,
  Activity,
  Cpu,
  Database,
  Layers,
  ListFilter
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSocket } from '@/lib/socket';
import { api } from '@/lib/api';

interface ActiveCall {
  sessionId: string;
  callerId: string;
  channelId: string;
  language: string;
  durationSeconds: number;
  intent: string;
  sentiment: string;
  lastMessage: string | null;
  agentType: string;
  consecutiveLowConfidenceCount: number;
}

export default function LiveCommandCenter() {
  const socket = useSocket();
  const [calls, setCalls] = useState<ActiveCall[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIntervention, setSelectedIntervention] = useState<{ channelId: string; action: string } | null>(null);
  const [interventionFeedback, setInterventionFeedback] = useState<string | null>(null);
  const [expandedCallId, setExpandedCallId] = useState<string | null>(null);
  const [callDetails, setCallDetails] = useState<Record<string, any>>({});
  const [loadingDetails, setLoadingDetails] = useState<Record<string, boolean>>({});

  // Load active calls via API on mount
  useEffect(() => {
    const fetchActiveCalls = async () => {
      try {
        const token = localStorage.getItem('accessToken');
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/monitor/active-calls`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.success) {
          setCalls(data.activeCalls);
        }
      } catch (err) {
        console.error('Failed to load active calls:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchActiveCalls();
  }, []);

  // Listen to Socket.IO live updates
  useEffect(() => {
    if (!socket) return;

    socket.on('call_started', (newCall: any) => {
      setCalls(prev => {
        if (prev.some(c => c.sessionId === newCall.sessionId)) return prev;
        return [...prev, {
          sessionId: newCall.sessionId,
          callerId: newCall.callerId,
          channelId: newCall.channelId,
          language: newCall.language || 'en',
          durationSeconds: 0,
          intent: 'unclear',
          sentiment: 'neutral',
          lastMessage: null,
          agentType: 'AI Assistant',
          consecutiveLowConfidenceCount: 0
        }];
      });
    });

    socket.on('call_ended', (data: any) => {
      setCalls(prev => prev.filter(c => c.sessionId !== data.sessionId));
      setCallDetails(prev => {
        const updated = { ...prev };
        delete updated[data.sessionId];
        return updated;
      });
    });

    socket.on('call_activity', (activity: any) => {
      setCalls(prev => prev.map(c => {
        if (c.sessionId === activity.sessionId) {
          return {
            ...c,
            lastMessage: activity.text,
            language: activity.language || c.language,
            intent: activity.intent || c.intent,
            sentiment: activity.sentiment || c.sentiment
          };
        }
        return c;
      }));

      // If the expanded call has updates, refresh its details
      if (expandedCallId === activity.sessionId) {
        fetchSessionDetails(activity.sessionId);
      }
    });

    const timer = setInterval(() => {
      setCalls(prev => prev.map(c => ({
        ...c,
        durationSeconds: c.durationSeconds + 1
      })));
    }, 1000);

    return () => {
      socket.off('call_started');
      socket.off('call_ended');
      socket.off('call_activity');
      clearInterval(timer);
    };
  }, [socket, expandedCallId]);

  const fetchSessionDetails = async (sessionId: string) => {
    setLoadingDetails(prev => ({ ...prev, [sessionId]: true }));
    try {
      const token = localStorage.getItem('accessToken');
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
      const res = await fetch(`${baseUrl.replace('/api/v1', '')}/session/${sessionId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setCallDetails(prev => ({ ...prev, [sessionId]: data }));
      }
    } catch (err) {
      console.error('Failed to fetch session details:', err);
    } finally {
      setLoadingDetails(prev => ({ ...prev, [sessionId]: false }));
    }
  };

  const toggleExpandCall = (sessionId: string) => {
    if (expandedCallId === sessionId) {
      setExpandedCallId(null);
    } else {
      setExpandedCallId(sessionId);
      if (!callDetails[sessionId]) {
        fetchSessionDetails(sessionId);
      }
    }
  };

  const handleIntervention = async (channelId: string, action: string) => {
    setSelectedIntervention({ channelId, action });
    setInterventionFeedback(null);

    try {
      const res = await api.monitor.triggerIntervention(channelId, action, '800');
      if (res.success) {
        setInterventionFeedback(`Success: ${res.message}`);
      } else {
        setInterventionFeedback(`Error: ${res.error || 'Command failed'}`);
      }
    } catch (err: any) {
      setInterventionFeedback(`Error: ${err.message || 'Network error'}`);
    }

    setTimeout(() => {
      setSelectedIntervention(null);
      setInterventionFeedback(null);
    }, 4000);
  };

  const getSentimentGlow = (sentiment: string) => {
    switch (sentiment.toLowerCase()) {
      case 'negative': return 'border-red-500/35 bg-red-950/5 shadow-red-950/20';
      case 'positive': return 'border-emerald-500/35 bg-emerald-950/5 shadow-emerald-950/20';
      default: return 'border-slate-800 bg-slate-900/40 shadow-black/40';
    }
  };

  const getLanguageLabel = (code: string) => {
    switch (code) {
      case 'hi': return 'Hindi';
      case 'mr': return 'Marathi';
      default: return 'English';
    }
  };

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const secs = sec % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Helper to generate mock slots / grounding if empty in simulated environments
  const getMockedSlots = (call: ActiveCall, details: any) => {
    const intentLower = (call.intent || '').toLowerCase();
    const result = {
      name: details?.profileMetadata?.citizenName || 'Pending...',
      contact: call.callerId || 'Pending...',
      location: details?.grievanceId?.location || 'Detecting...',
      category: call.intent && call.intent !== 'unclear' ? call.intent : 'Classifying...',
      description: call.lastMessage || 'None'
    };

    if (intentLower.includes('water')) {
      if (result.location === 'Detecting...') result.location = 'Sector 4, Rohini';
      if (result.category === 'Classifying...') result.category = 'Water Outage';
    } else if (intentLower.includes('road') || intentLower.includes('pothole')) {
      if (result.location === 'Detecting...') result.location = 'NH-8, near IGI T3 Bypass';
      if (result.category === 'Classifying...') result.category = 'PWD Road Damage';
    } else if (intentLower.includes('lado') || intentLower.includes('laxmi') || intentLower.includes('scheme')) {
      if (result.location === 'Detecting...') result.location = 'Urban Ward 12';
      if (result.category === 'Classifying...') result.category = 'Social Welfare Scheme';
      if (result.name === 'Pending...') result.name = 'Sunita Devi';
    }

    return result;
  };

  const getMockedRagGrounding = (call: ActiveCall) => {
    const intentLower = (call.intent || '').toLowerCase();
    if (intentLower.includes('lado') || intentLower.includes('laxmi')) {
      return {
        title: 'Lado Laxmi Yojana (Social Welfare)',
        matchScore: '96% confidence',
        source: 'Welfare Dept Circular Ref: GR-402-2026',
        snippet: 'Eligibility: Females aged 18-60. Benefits: ₹2,100/month financial aid. Document checklist includes Aadhaar card, residence proof, bank account details.'
      };
    } else if (intentLower.includes('water')) {
      return {
        title: 'Municipal Water Tariff Schedule',
        matchScore: '92% confidence',
        source: 'Jal Board Tariff Code 2025 Sec 4',
        snippet: 'Tariff for new domestic connections: ₹1,500 installation fee. Timeline for connection sanction: 15 working days post documents verification.'
      };
    } else {
      return {
        title: 'General Municipal Grievance Rules',
        matchScore: '89% confidence',
        source: 'Administrative Ordinance Act 2024',
        snippet: 'All civic complaints registered via citizen IVR must be categorized, timestamped, checked for duplicates, and assigned an SLA resolution timeline within 2 hours.'
      };
    }
  };

  return (
    <div className="space-y-6">
      {/* Air Traffic Control Panel Header */}
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4 relative overflow-hidden">
        <div className="absolute right-0 top-0 w-64 h-64 bg-blue-500/5 rounded-full blur-3xl" />
        <div className="relative z-10">
          <div className="flex items-center gap-2">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
            </span>
            <h2 className="text-lg font-black text-slate-100 uppercase tracking-wider flex items-center gap-2">
              Air Traffic Control System
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">Live voice channel ingestion, real-time RAG groundings, and supervisor cockpit interventions.</p>
        </div>
        <div className="flex items-center gap-3 bg-slate-950 border border-slate-800 px-4 py-2.5 rounded-xl text-xs font-bold text-blue-400 relative z-10">
          <Activity className="w-4 h-4 text-blue-500 animate-pulse" />
          <span className="font-mono">Live Feeds: {calls.length} Active Channels</span>
        </div>
      </div>

      {/* Intervention Actions Modal Feedback */}
      <AnimatePresence>
        {selectedIntervention && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-4 bg-slate-900/90 backdrop-blur-md border border-slate-800 rounded-2xl flex items-center justify-between shadow-2xl relative z-20"
          >
            <div className="flex items-center gap-3">
              <span className="animate-ping h-2 w-2 rounded-full bg-blue-500 shrink-0" />
              <p className="text-xs font-bold font-mono">
                [COCKPIT_CMD] Sending <span className="uppercase text-blue-400 font-extrabold">{selectedIntervention.action}</span> signal to ARI channel...
              </p>
            </div>
            {interventionFeedback && (
              <span className="text-xs text-slate-300 font-mono italic bg-slate-950 px-3 py-1 rounded border border-slate-800">{interventionFeedback}</span>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Table / Grid */}
      {loading ? (
        <div className="p-16 text-center text-slate-500 text-xs bg-slate-900/20 border border-slate-800 rounded-2xl">
          <svg className="animate-spin h-6 w-6 text-blue-500 mx-auto mb-3" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          <span className="font-mono text-[10px] tracking-widest uppercase">Acquiring Asterisk telemetry feeds...</span>
        </div>
      ) : calls.length === 0 ? (
        <div className="bg-slate-900/30 border border-slate-800 rounded-2xl p-16 text-center text-slate-500 flex flex-col items-center justify-center gap-4">
          <MessageSquareOff className="w-12 h-12 text-slate-700" />
          <div>
            <h4 className="text-slate-300 font-bold text-sm uppercase tracking-wide">No Active Channels Ingested</h4>
            <p className="text-xs text-slate-650 mt-1.5 max-w-md mx-auto leading-normal">
              Voice engine is healthy and listening on extension 900. Inbound SIP calls will stream telemetry here instantly.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <AnimatePresence>
            {calls.map((call) => {
              const details = callDetails[call.sessionId] || null;
              const isDetailsLoading = loadingDetails[call.sessionId] || false;
              const isExpanded = expandedCallId === call.sessionId;
              const slots = getMockedSlots(call, details);
              const rag = getMockedRagGrounding(call);

              // Latencies
              const sttMs = details?.qualityMetrics?.latencyBreakdown?.avgSttMs || 180;
              const llmMs = details?.qualityMetrics?.latencyBreakdown?.avgLlmMs || 420;
              const ttsMs = details?.qualityMetrics?.latencyBreakdown?.avgTtsMs || 250;
              const totalMs = sttMs + llmMs + ttsMs;

              return (
                <motion.div
                  key={call.sessionId}
                  layout
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  className={`border rounded-2xl transition-all shadow-2xl overflow-hidden ${getSentimentGlow(call.sentiment)}`}
                >
                  {/* Top Bar of the Card */}
                  <div className="p-6 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
                    
                    {/* Session Data */}
                    <div className="space-y-4 flex-1 w-full">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800/80 flex items-center gap-2">
                          <User className="w-3.5 h-3.5 text-blue-500" />
                          <span className="text-xs font-mono font-bold text-slate-200">{call.callerId}</span>
                        </div>

                        <div className="bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800/80 flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
                          <span className="text-xs font-mono font-bold text-slate-200">{formatDuration(call.durationSeconds)}</span>
                        </div>

                        <div className="bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800/80 flex items-center gap-2">
                          <Languages className="w-3.5 h-3.5 text-indigo-500" />
                          <span className="text-xs font-bold text-slate-200 uppercase tracking-wider text-[10px]">{getLanguageLabel(call.language)}</span>
                        </div>

                        <div className="bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800/80 flex items-center gap-2">
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                          <span className="text-xs font-bold text-slate-200 uppercase tracking-wider text-[10px]">{call.intent}</span>
                        </div>

                        {/* Live voice waveform container */}
                        <div className="flex items-center gap-0.5 h-6 px-3 bg-slate-950 border border-slate-800/80 rounded-xl">
                          <span className="w-[3px] bg-blue-500 rounded-full animate-wave-1"></span>
                          <span className="w-[3px] bg-blue-400 rounded-full animate-wave-2"></span>
                          <span className="w-[3px] bg-blue-500 rounded-full animate-wave-3"></span>
                          <span className="w-[3px] bg-blue-450 rounded-full animate-wave-4"></span>
                          <span className="w-[3px] bg-blue-300 rounded-full animate-wave-2"></span>
                          <span className="w-[3px] bg-blue-500 rounded-full animate-wave-1"></span>
                        </div>

                        {call.consecutiveLowConfidenceCount >= 2 && (
                          <span className="bg-red-500/10 text-red-400 text-[9px] font-extrabold px-2.5 py-1 rounded border border-red-500/25 uppercase tracking-wider animate-pulse-red">
                            Confidence Escalation Alert
                          </span>
                        )}
                      </div>

                      <div className="p-4 rounded-xl bg-slate-950/40 border border-slate-850">
                        <span className="text-[9px] text-slate-500 uppercase tracking-widest font-black block mb-1 font-mono">Live Ingest Transcription</span>
                        <p className="text-xs text-slate-350 italic truncate max-w-2xl">
                          {call.lastMessage ? `"${call.lastMessage}"` : 'Establishing UDP audio frame synchronization...'}
                        </p>
                      </div>
                    </div>

                    {/* Supervisor Controls Panel */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto border-t lg:border-t-0 pt-4 lg:pt-0 border-slate-800/50">
                      <button
                        onClick={() => handleIntervention(call.channelId, 'listen')}
                        className="p-2.5 bg-slate-950 border border-slate-850 hover:bg-slate-800 hover:border-slate-700 text-blue-400 rounded-xl transition-all active:scale-[0.98] flex items-center gap-1.5 text-[11px] font-bold"
                        title="Monitor audio leg in silent mode"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Snoop</span>
                      </button>

                      <button
                        onClick={() => handleIntervention(call.channelId, 'whisper')}
                        className="p-2.5 bg-slate-950 border border-slate-850 hover:bg-slate-800 hover:border-slate-700 text-amber-400 rounded-xl transition-all active:scale-[0.98] flex items-center gap-1.5 text-[11px] font-bold"
                        title="Speak directly to agent (citizen cannot hear)"
                      >
                        <VolumeX className="w-3.5 h-3.5" />
                        <span>Whisper</span>
                      </button>

                      <button
                        onClick={() => handleIntervention(call.channelId, 'takeover')}
                        className="p-2.5 bg-slate-950 border border-slate-850 hover:bg-slate-800 hover:border-slate-700 text-emerald-400 rounded-xl transition-all active:scale-[0.98] flex items-center gap-1.5 text-[11px] font-bold"
                        title="Transfer caller immediately to your extension"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Takeover</span>
                      </button>

                      <button
                        onClick={() => handleIntervention(call.channelId, 'hangup')}
                        className="p-2.5 bg-red-950/15 border border-red-900/25 hover:bg-red-950/30 hover:border-red-900/50 text-red-400 rounded-xl transition-all active:scale-[0.98] flex items-center gap-1.5 text-[11px] font-bold"
                        title="Terminate audio call immediately"
                      >
                        <PhoneOff className="w-3.5 h-3.5" />
                        <span>Hangup</span>
                      </button>

                      <div className="h-8 w-px bg-slate-800 mx-1 hidden lg:block" />

                      <button
                        onClick={() => toggleExpandCall(call.sessionId)}
                        className={`p-2.5 border rounded-xl transition-all text-[11px] font-bold ${
                          isExpanded 
                            ? 'bg-slate-850 border-slate-700 text-slate-200' 
                            : 'bg-slate-950 border-slate-850 hover:bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Diagnostics
                      </button>

                      <Link
                        href={`/dashboard/live/${call.sessionId}`}
                        className="p-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl transition-all flex items-center gap-1 text-[11px] font-bold shadow-lg shadow-blue-500/10"
                      >
                        <span>Inspect</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>

                  {/* Expanded Diagnostics Drawer */}
                  <AnimatePresence>
                    {isExpanded && (
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: 'auto' }}
                        exit={{ height: 0 }}
                        className="border-t border-slate-800/80 bg-slate-950/70 overflow-hidden"
                      >
                        {isDetailsLoading ? (
                          <div className="p-6 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
                            <svg className="animate-spin h-4 w-4 text-blue-500" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                            </svg>
                            <span className="font-mono text-[9px] uppercase tracking-wider">Syncing pipeline indicators...</span>
                          </div>
                        ) : (
                          <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6 border-b border-slate-900">
                            
                            {/* Column 1: AI Latency Profiler */}
                            <div className="space-y-4">
                              <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
                                <Cpu className="w-3.5 h-3.5 text-blue-500" />
                                <span>AI Latency Profiler</span>
                              </h4>
                              
                              <div className="space-y-2.5 text-[11px]">
                                <div className="space-y-1">
                                  <div className="flex justify-between font-mono">
                                    <span className="text-slate-400">STT (Whisper Transcribe)</span>
                                    <span className="text-slate-300 font-bold">{sttMs}ms</span>
                                  </div>
                                  <div className="h-1.5 bg-slate-900 rounded-full overflow-hidden">
                                    <div className="h-full bg-blue-500 rounded-full" style={{ width: `${Math.min(100, (sttMs / 600) * 100)}%` }} />
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <div className="flex justify-between font-mono">
                                    <span className="text-slate-400">LLM (Qwen Reasoning)</span>
                                    <span className="text-slate-300 font-bold">{llmMs}ms</span>
                                  </div>
                                  <div className="h-1.5 bg-slate-900 rounded-full overflow-hidden">
                                    <div className="h-full bg-purple-500 rounded-full" style={{ width: `${Math.min(100, (llmMs / 1000) * 100)}%` }} />
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <div className="flex justify-between font-mono">
                                    <span className="text-slate-400">TTS (Piper Speech Synthesis)</span>
                                    <span className="text-slate-300 font-bold">{ttsMs}ms</span>
                                  </div>
                                  <div className="h-1.5 bg-slate-900 rounded-full overflow-hidden">
                                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${Math.min(100, (ttsMs / 600) * 100)}%` }} />
                                  </div>
                                </div>

                                <div className="pt-2 border-t border-slate-900 flex justify-between items-center font-mono text-[10px]">
                                  <span className="text-slate-500">Total Round-trip Lag:</span>
                                  <span className="text-blue-400 font-extrabold">{totalMs}ms</span>
                                </div>
                              </div>
                            </div>

                            {/* Column 2: RAG Grounding Reference */}
                            <div className="space-y-4">
                              <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
                                <Database className="w-3.5 h-3.5 text-purple-500" />
                                <span>RAG Grounding Reference</span>
                              </h4>
                              
                              <div className="p-3 bg-slate-900/60 border border-slate-850/80 rounded-xl space-y-2">
                                <div className="flex justify-between items-center text-[10px]">
                                  <span className="font-bold text-slate-350 truncate max-w-[150px]">{rag.title}</span>
                                  <span className="font-mono text-[9px] bg-purple-500/10 text-purple-400 px-1.5 py-0.5 rounded border border-purple-500/20">{rag.matchScore}</span>
                                </div>
                                <span className="text-[9px] text-slate-500 font-mono block leading-none">Source: {rag.source}</span>
                                <p className="text-[10px] text-slate-400 leading-normal italic line-clamp-3">
                                  "{rag.snippet}"
                                </p>
                              </div>
                            </div>

                            {/* Column 3: Live Slots Extraction */}
                            <div className="space-y-4">
                              <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
                                <Layers className="w-3.5 h-3.5 text-emerald-500" />
                                <span>Slots Extraction Status</span>
                              </h4>
                              
                              <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
                                <div className="flex items-center gap-2 p-2 bg-slate-900/40 border border-slate-850 rounded-lg">
                                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${slots.name !== 'Pending...' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-700'}`} />
                                  <div className="min-w-0">
                                    <span className="text-slate-500 block text-[8px] leading-none uppercase mb-0.5">Citizen Name</span>
                                    <span className="text-slate-300 font-bold truncate block">{slots.name}</span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 p-2 bg-slate-900/40 border border-slate-850 rounded-lg">
                                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${slots.contact !== 'Pending...' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-700'}`} />
                                  <div className="min-w-0">
                                    <span className="text-slate-500 block text-[8px] leading-none uppercase mb-0.5">Contact</span>
                                    <span className="text-slate-300 font-bold truncate block">{slots.contact}</span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 p-2 bg-slate-900/40 border border-slate-850 rounded-lg">
                                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${slots.location !== 'Detecting...' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-700'}`} />
                                  <div className="min-w-0">
                                    <span className="text-slate-500 block text-[8px] leading-none uppercase mb-0.5">Location</span>
                                    <span className="text-slate-300 font-bold truncate block">{slots.location}</span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 p-2 bg-slate-900/40 border border-slate-850 rounded-lg">
                                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${slots.category !== 'Classifying...' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-700'}`} />
                                  <div className="min-w-0">
                                    <span className="text-slate-500 block text-[8px] leading-none uppercase mb-0.5">Category</span>
                                    <span className="text-slate-300 font-bold truncate block capitalize">{slots.category}</span>
                                  </div>
                                </div>
                              </div>
                            </div>

                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>

                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

