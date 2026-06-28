'use client';

import React, { useEffect, useState, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  ArrowLeft, 
  User, 
  Clock, 
  Globe, 
  ShieldAlert, 
  Volume2, 
  VolumeX, 
  UserPlus, 
  PhoneOff, 
  FileText,
  Activity,
  History,
  TrendingUp,
  MessageSquare,
  Sparkles,
  AlertTriangle,
  Smile,
  Frown,
  Meh,
  AlertOctagon,
  CheckCircle2,
  Cpu
} from 'lucide-react';
import { useSocket } from '@/lib/socket';
import { api } from '@/lib/api';

interface Turn {
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  intent?: string;
  confidence?: number;
  language?: string;
  sentiment?: string;
}

interface SessionDetail {
  sessionId: string;
  callerId: string;
  channelId: string;
  language: string;
  status: string;
  turns: Turn[];
  startTime: string;
  sentiment?: string;
  summary?: string;
  grievanceId?: any;
  qualityMetrics?: {
    interruptionCount?: number;
    totalSilenceDurationSec?: number;
    talkListenRatio?: number;
    latencyBreakdown?: {
      avgSttMs: number;
      avgLlmMs: number;
      avgTtsMs: number;
    };
  };
}

export default function SessionTranscriptMonitor() {
  const params = useParams();
  const router = useRouter();
  const socket = useSocket();
  const sessionId = params.sessionId as string;

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Supervisor Action States
  const [actionLoading, setActionLoading] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Past tickets of this caller
  const [pastTickets, setPastTickets] = useState<any[]>([]);

  const chatEndRef = useRef<HTMLDivElement>(null);

  // Fetch session details on mount
  useEffect(() => {
    const fetchSessionData = async () => {
      try {
        const token = localStorage.getItem('accessToken');
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
        
        const res = await fetch(`${baseUrl.replace('/api/v1', '')}/session/${sessionId}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error('Failed to retrieve session detail');
        const sessionData = await res.json();
        setSession(sessionData);
        setTurns(sessionData.turns || []);

        if (sessionData.callerId) {
          const ticketsRes = await fetch(`${baseUrl}/tickets/search?search=${sessionData.callerId}&limit=5`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          const ticketsData = await ticketsRes.json();
          if (ticketsData.success) {
            setPastTickets(ticketsData.tickets);
          }
        }
      } catch (err: any) {
        setError(err.message || 'Error occurred while loading data');
      } finally {
        setLoading(false);
      }
    };
    fetchSessionData();
  }, [sessionId]);

  // Join WebSocket session room
  useEffect(() => {
    if (!socket || !sessionId) return;

    socket.emit('join_session', sessionId);

    socket.on('transcript_update', (newTurn: Turn) => {
      setTurns(prev => {
        const isDuplicate = prev.some(t => t.text === newTurn.text && t.role === newTurn.role);
        if (isDuplicate) return prev;
        return [...prev, newTurn];
      });

      setSession(prev => {
        if (!prev) return null;
        return {
          ...prev,
          language: newTurn.language || prev.language,
          sentiment: newTurn.sentiment || prev.sentiment
        };
      });
    });

    socket.on('call_ended', () => {
      setSession(prev => prev ? { ...prev, status: 'completed' } : null);
    });

    return () => {
      socket.emit('leave_session', sessionId);
      socket.off('transcript_update');
      socket.off('call_ended');
    };
  }, [socket, sessionId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns]);

  const handleIntervention = async (action: string) => {
    if (!session) return;
    setActionLoading(true);
    setActionFeedback(null);

    try {
      const res = await api.monitor.triggerIntervention(session.channelId, action, '800');
      if (res.success) {
        setActionFeedback(`Success: ${res.message}`);
      } else {
        setActionFeedback(`Error: ${res.error || 'Intervention failed'}`);
      }
    } catch (err: any) {
      setActionFeedback(`Error: ${err.message || 'API request failed'}`);
    } finally {
      setActionLoading(false);
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  const getSentimentIcon = (sentiment?: string) => {
    const s = (sentiment || '').toLowerCase();
    if (s.includes('happy') || s.includes('positive')) {
      return <Smile className="w-4 h-4 text-emerald-400 shrink-0" />;
    } else if (s.includes('angry') || s.includes('frustrated') || s.includes('negative')) {
      return <Frown className="w-4 h-4 text-red-400 shrink-0 animate-bounce" />;
    } else if (s.includes('urgent')) {
      return <AlertOctagon className="w-4 h-4 text-orange-400 shrink-0 animate-pulse" />;
    }
    return <Meh className="w-4 h-4 text-slate-400 shrink-0" />;
  };

  const getSentimentBadge = (sentiment?: string) => {
    switch (sentiment?.toLowerCase()) {
      case 'positive': return 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/35';
      case 'negative': return 'bg-red-500/20 text-red-400 border border-red-500/35';
      default: return 'bg-slate-500/20 text-slate-400 border border-slate-500/30';
    }
  };

  if (loading) {
    return (
      <div className="h-full w-full flex items-center justify-center text-slate-500">
        <div className="flex flex-col items-center gap-3">
          <svg className="animate-spin h-6 w-6 text-slate-400" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          <span className="text-xs font-semibold tracking-wider text-slate-600 uppercase font-mono">Synchronizing telemetry stream...</span>
        </div>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="p-8 text-center text-red-400 max-w-lg mx-auto bg-slate-900 border border-slate-800 rounded-2xl flex flex-col items-center gap-4">
        <AlertTriangle className="w-12 h-12 text-red-500" />
        <div>
          <h4 className="font-bold text-slate-200">Retrieval Failure</h4>
          <p className="text-xs text-slate-500 mt-1">{error || 'Session ID is invalid or does not exist.'}</p>
        </div>
        <Link href="/dashboard/live" className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-4 py-2 rounded-xl transition-all">
          Back to Live CommandCenter
        </Link>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 h-[calc(100vh-140px)] overflow-hidden">
      {/* Left panel: Split-Screen Live Transcript Feed (2/3 width) */}
      <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl flex flex-col h-full overflow-hidden">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-800 bg-slate-950/20 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-4">
            <Link href="/dashboard/live" className="p-2 hover:bg-slate-800 rounded-xl text-slate-400 hover:text-slate-200 transition-colors">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-200">Split-Screen Telemetry Monitor</h3>
                {session.status === 'active' ? (
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
                ) : (
                  <span className="text-[9px] font-bold bg-slate-800 text-slate-500 px-1.5 py-0.5 rounded border border-slate-750 uppercase">CLOSED</span>
                )}
              </div>
              <span className="text-[10px] text-slate-550 font-semibold font-mono">{session.sessionId}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className={`text-[10px] px-2.5 py-1 rounded-full font-bold border uppercase tracking-wider ${getSentimentBadge(session.sentiment)}`}>
              {session.sentiment || 'neutral'}
            </span>
          </div>
        </div>

        {/* Split screen conversation titles */}
        <div className="grid grid-cols-2 border-b border-slate-800/80 bg-slate-950/30 text-center font-mono text-[10px] font-black text-slate-500 uppercase tracking-widest shrink-0 py-2">
          <div className="border-r border-slate-800/50 flex items-center justify-center gap-1.5 py-1">
            <User className="w-3.5 h-3.5 text-slate-400" />
            <span>Citizen Channel</span>
          </div>
          <div className="flex items-center justify-center gap-1.5 py-1">
            <Cpu className="w-3.5 h-3.5 text-indigo-500 animate-pulse" />
            <span>AI Orchestrator</span>
          </div>
        </div>

        {/* Chat Area (Split-Screen) */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-950/40">
          {turns.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-600 text-xs gap-3">
              <MessageSquare className="w-8 h-8 text-slate-700" />
              <span className="font-mono text-[9px] uppercase tracking-wider">Awaiting caller voice ingestion loop...</span>
            </div>
          ) : (
            turns.map((turn, index) => {
              const isUser = turn.role === 'user';
              return (
                <div key={index} className="grid grid-cols-2 gap-4 items-start w-full">
                  
                  {/* Left Column: User */}
                  <div className="w-full">
                    {isUser ? (
                      <div className={`mr-2 rounded-2xl p-4 shadow-xl relative border bg-slate-900/40 border-slate-800/50 text-slate-200 rounded-tr-none`}>
                        <div className="flex items-center justify-between gap-4 mb-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[9px] font-black uppercase tracking-wider text-slate-350 font-mono">
                              Citizen
                            </span>
                            {getSentimentIcon(turn.sentiment || session.sentiment)}
                          </div>
                          {turn.intent && turn.intent !== 'none' && (
                            <span className="bg-slate-850 text-slate-400 text-[8px] font-mono px-1.5 py-0.2 rounded border border-slate-800 uppercase">
                              {turn.intent}
                            </span>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed font-semibold">{turn.text}</p>
                        
                        <div className="flex justify-between items-center gap-4 mt-3.5 text-[8px] text-slate-500 border-t border-slate-850/50 pt-1.5 font-mono">
                          <span>Lang: {turn.language ? turn.language.toUpperCase() : 'EN'}</span>
                          <span>{new Date(turn.timestamp || Date.now()).toLocaleTimeString()}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="h-px bg-transparent w-full" /> // Spacer
                    )}
                  </div>

                  {/* Right Column: AI Assistant */}
                  <div className="w-full">
                    {!isUser ? (
                      <div className={`ml-2 rounded-2xl p-4 shadow-xl relative border bg-slate-900/60 border-slate-800 text-slate-350 rounded-tl-none`}>
                        <div className="flex items-center justify-between gap-4 mb-2">
                          <span className="text-[9px] font-black uppercase tracking-wider text-indigo-400 font-mono">
                            AI Engine
                          </span>
                          <span className="bg-slate-950 text-slate-500 text-[8px] font-mono px-1.5 py-0.2 rounded border border-slate-850">
                            Qwen2.5:3B
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed font-semibold text-slate-300">{turn.text}</p>
                        
                        <div className="flex justify-between items-center gap-4 mt-3.5 text-[8px] text-slate-500 border-t border-slate-850/55 pt-1.5 font-mono">
                          <span>TTS: Piper Voice</span>
                          <span>{new Date(turn.timestamp || Date.now()).toLocaleTimeString()}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="h-px bg-transparent w-full" /> // Spacer
                    )}
                  </div>

                </div>
              );
            })
          )}
          <div ref={chatEndRef} />
        </div>
      </div>

      {/* Right panel: Operations and Caller Profile (1/3 width) */}
      <div className="space-y-6 overflow-y-auto pr-1">
        {/* Caller Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-850/50 border border-slate-800/50 text-slate-350 flex items-center justify-center font-bold font-mono">
              {session.callerId.substring(0, 2)}
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-200 font-mono">{session.callerId}</h4>
              <span className="text-[10px] text-slate-500 uppercase font-semibold">Caller Metadata Profile</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs border-t border-b border-slate-850 py-3.5">
            <div>
              <span className="text-slate-500 font-semibold block mb-0.5 font-mono text-[9px] uppercase tracking-wider">Helpline Line</span>
              <span className="font-mono text-slate-350">Extension 900</span>
            </div>
            <div>
              <span className="text-slate-500 font-semibold block mb-0.5 font-mono text-[9px] uppercase tracking-wider">Detected Lang</span>
              <span className="text-slate-300 capitalize">{session.language}</span>
            </div>
          </div>

          {session.qualityMetrics && (
            <div className="p-3 bg-slate-950/40 rounded-xl border border-slate-850 space-y-2 text-[10px] font-mono">
              <span className="text-slate-500 font-black uppercase text-[8px] tracking-wider block">Call Quality Telemetry</span>
              <div className="flex justify-between">
                <span className="text-slate-450">Interruption Count:</span>
                <span className="text-slate-300 font-bold">{session.qualityMetrics.interruptionCount || 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-450">Silence Duration:</span>
                <span className="text-slate-300 font-bold">{session.qualityMetrics.totalSilenceDurationSec || 0}s</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-450">Talk/Listen Ratio:</span>
                <span className="text-slate-300 font-bold">{(session.qualityMetrics.talkListenRatio || 0.5).toFixed(2)}</span>
              </div>
            </div>
          )}

          <div className="space-y-1">
            <span className="text-[10px] text-slate-500 uppercase tracking-widest font-extrabold block">AI Call Summary</span>
            <p className="text-xs text-slate-400 leading-relaxed italic bg-slate-950/60 p-3 rounded-xl border border-slate-850">
              {session.summary || 'Summary will compile automatically upon session completion.'}
            </p>
          </div>
        </div>

        {/* Audio Intervention control panel */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Supervisor Audio Interventions</h4>
          
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => handleIntervention('listen')}
              disabled={actionLoading || session.status !== 'active'}
              className="p-3 bg-slate-950 border border-slate-800 hover:bg-slate-800 hover:border-slate-700 disabled:opacity-50 text-slate-350 rounded-xl transition-all flex flex-col items-center gap-1.5 text-[11px] font-bold shadow-sm"
            >
              <Volume2 className="w-5 h-5" />
              <span>Snoop Listen</span>
            </button>

            <button
              onClick={() => handleIntervention('whisper')}
              disabled={actionLoading || session.status !== 'active'}
              className="p-3 bg-slate-950 border border-slate-800 hover:bg-slate-800 hover:border-slate-700 disabled:opacity-50 text-amber-400 rounded-xl transition-all flex flex-col items-center gap-1.5 text-[11px] font-bold shadow-sm"
            >
              <VolumeX className="w-5 h-5" />
              <span>Whisper Coach</span>
            </button>

            <button
              onClick={() => handleIntervention('takeover')}
              disabled={actionLoading || session.status !== 'active'}
              className="p-3 bg-slate-950 border border-slate-800 hover:bg-slate-800 hover:border-slate-700 disabled:opacity-50 text-emerald-400 rounded-xl transition-all flex flex-col items-center gap-1.5 text-[11px] font-bold shadow-sm"
            >
              <UserPlus className="w-5 h-5" />
              <span>Takeover Bridge</span>
            </button>

            <button
              onClick={() => handleIntervention('hangup')}
              disabled={actionLoading || session.status !== 'active'}
              className="p-3 bg-red-950/10 border border-red-900/20 hover:bg-red-950/20 hover:border-red-900/40 disabled:opacity-50 text-red-400 rounded-xl transition-all flex flex-col items-center gap-1.5 text-[11px] font-bold shadow-sm"
            >
              <PhoneOff className="w-5 h-5" />
              <span>Hangup Link</span>
            </button>
          </div>

          {actionFeedback && (
            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-850 text-[10px] font-semibold text-center italic text-slate-350 font-mono">
              {actionFeedback}
            </div>
          )}
        </div>

        {/* Past Tickets History list */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Caller Complaint History</h4>
          </div>

          <div className="space-y-3.5">
            {pastTickets.length === 0 ? (
              <p className="text-[11px] text-slate-500 italic py-4 text-center">No previous complaints registered.</p>
            ) : (
              pastTickets.map((t) => (
                <div key={t.ticketId} className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 flex justify-between items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-[10px] font-mono font-bold text-slate-350">{t.ticketId}</span>
                      <span className={`text-[8px] font-extrabold px-1.5 rounded border uppercase ${
                        t.priority === 'urgent' ? 'bg-red-500/20 text-red-400 border-red-500/20' : 
                        (t.priority === 'high' ? 'bg-orange-500/20 text-orange-400 border-orange-500/20' : 'bg-slate-800/30 text-slate-350 border-slate-800/50')
                      }`}>
                        {t.priority}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 truncate">{t.description || 'No description available'}</p>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400 shrink-0 ml-3 capitalize">{t.status}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
