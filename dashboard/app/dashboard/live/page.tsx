'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Phone, User, Clock, MessageSquareOff, Languages, ShieldAlert,
  Volume2, VolumeX, UserPlus, PhoneOff, ChevronRight, Activity
} from 'lucide-react';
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

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('accessToken')}` });

function formatDuration(sec: number) {
  const m = Math.floor(sec / 60).toString().padStart(2, '0');
  const s = (sec % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function langLabel(l: string) {
  if (l === 'hi') return 'Hindi';
  if (l === 'mr') return 'Marathi';
  return 'English';
}

export default function LiveCallsPage() {
  const socket = useSocket();
  const [calls, setCalls] = useState<ActiveCall[]>([]);
  const [loading, setLoading] = useState(true);
  const [interventionMsg, setInterventionMsg] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, any>>({});

  useEffect(() => {
    fetch(`${API}/monitor/active-calls`, { headers: authHeader() })
      .then(r => r.json())
      .then(d => { if (d.success) setCalls(d.activeCalls); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!socket) return;
    socket.on('call_started', (c: any) => {
      setCalls(prev => prev.some(x => x.sessionId === c.sessionId) ? prev : [...prev, {
        sessionId: c.sessionId, callerId: c.callerId, channelId: c.channelId,
        language: c.language || 'en', durationSeconds: 0, intent: 'unclear',
        sentiment: 'neutral', lastMessage: null, agentType: 'AI', consecutiveLowConfidenceCount: 0
      }]);
    });
    socket.on('call_ended', (d: any) => setCalls(prev => prev.filter(c => c.sessionId !== d.sessionId)));
    socket.on('transcript_update', (d: any) => {
      setCalls(prev => prev.map(c => c.sessionId === d.sessionId
        ? { ...c, lastMessage: d.text, intent: d.intent || c.intent, language: d.language || c.language }
        : c));
    });
    return () => { socket.off('call_started'); socket.off('call_ended'); socket.off('transcript_update'); };
  }, [socket]);

  const handleIntervention = async (channelId: string, action: string) => {
    setInterventionMsg(`Sending ${action}...`);
    try {
      await api.monitor.triggerIntervention(channelId, action);
      setInterventionMsg(`${action} sent successfully.`);
    } catch {
      setInterventionMsg(`${action} failed.`);
    }
    setTimeout(() => setInterventionMsg(null), 4000);
  };

  const toggleDetails = async (sessionId: string) => {
    if (expandedId === sessionId) { setExpandedId(null); return; }
    setExpandedId(sessionId);
    if (details[sessionId]) return;
    try {
      const token = localStorage.getItem('accessToken');
      const r = await fetch(`${API}/monitor/session/${sessionId}`, { headers: authHeader() });
      const d = await r.json();
      setDetails(prev => ({ ...prev, [sessionId]: d }));
    } catch {}
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-ping" />
          <h2 className="text-sm font-semibold text-slate-200">Live Calls</h2>
          <span className="text-xs text-slate-500">— {calls.length} active</span>
        </div>
        {interventionMsg && (
          <span className="text-xs text-blue-400 font-mono bg-slate-900 border border-slate-800 px-3 py-1 rounded-lg">
            {interventionMsg}
          </span>
        )}
      </div>

      {/* Call list */}
      {loading ? (
        <div className="text-center text-slate-500 text-sm py-16">Loading...</div>
      ) : calls.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-14 text-center flex flex-col items-center gap-3">
          <MessageSquareOff className="w-10 h-10 text-slate-700" />
          <p className="text-sm text-slate-500">No active calls right now.</p>
          <p className="text-xs text-slate-600">Inbound calls on extension 900 will appear here in real time.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {calls.map(call => {
            const d = details[call.sessionId];
            const isExpanded = expandedId === call.sessionId;
            const sttMs = d?.qualityMetrics?.latencyBreakdown?.avgSttMs;
            const llmMs = d?.qualityMetrics?.latencyBreakdown?.avgLlmMs;
            const ttsMs = d?.qualityMetrics?.latencyBreakdown?.avgTtsMs;

            return (
              <div key={call.sessionId} className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                {/* Call row */}
                <div className="p-4 flex flex-wrap items-center gap-3 justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Caller */}
                    <div className="flex items-center gap-1.5 text-xs text-slate-300 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-lg">
                      <User className="w-3.5 h-3.5 text-blue-400" />
                      {call.callerId}
                    </div>
                    {/* Duration */}
                    <div className="flex items-center gap-1.5 text-xs text-slate-300 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-lg font-mono">
                      <Clock className="w-3.5 h-3.5 text-emerald-400" />
                      {formatDuration(call.durationSeconds)}
                    </div>
                    {/* Language */}
                    <div className="flex items-center gap-1.5 text-xs text-slate-300 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-lg">
                      <Languages className="w-3.5 h-3.5 text-indigo-400" />
                      {langLabel(call.language)}
                    </div>
                    {/* Intent */}
                    {call.intent && call.intent !== 'unclear' && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-300 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-lg capitalize">
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                        {call.intent}
                      </div>
                    )}
                    {call.consecutiveLowConfidenceCount >= 2 && (
                      <span className="text-[10px] font-semibold text-red-400 bg-red-950/20 border border-red-900/30 px-2 py-1 rounded-lg animate-pulse">
                        Low Confidence
                      </span>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    <button onClick={() => handleIntervention(call.channelId, 'listen')}
                      className="p-2 text-blue-400 hover:bg-slate-800 rounded-lg transition-colors" title="Snoop">
                      <Volume2 className="w-4 h-4" />
                    </button>
                    <button onClick={() => handleIntervention(call.channelId, 'whisper')}
                      className="p-2 text-amber-400 hover:bg-slate-800 rounded-lg transition-colors" title="Whisper">
                      <VolumeX className="w-4 h-4" />
                    </button>
                    <button onClick={() => handleIntervention(call.channelId, 'takeover')}
                      className="p-2 text-emerald-400 hover:bg-slate-800 rounded-lg transition-colors" title="Takeover">
                      <UserPlus className="w-4 h-4" />
                    </button>
                    <button onClick={() => handleIntervention(call.channelId, 'hangup')}
                      className="p-2 text-red-400 hover:bg-red-950/20 rounded-lg transition-colors" title="Hangup">
                      <PhoneOff className="w-4 h-4" />
                    </button>
                    <button onClick={() => toggleDetails(call.sessionId)}
                      className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${isExpanded ? 'border-slate-600 text-slate-200 bg-slate-800' : 'border-slate-800 text-slate-400 hover:bg-slate-800'}`}>
                      Details
                    </button>
                    <Link href={`/dashboard/live/${call.sessionId}`}
                      className="text-xs px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors flex items-center gap-1">
                      Inspect <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>

                {/* Last transcript */}
                {call.lastMessage && (
                  <div className="px-4 pb-3">
                    <p className="text-xs text-slate-500 italic">
                      Last: "{call.lastMessage}"
                    </p>
                  </div>
                )}

                {/* Expanded details — only real data from API */}
                {isExpanded && (
                  <div className="border-t border-slate-800 bg-slate-950/50 p-4">
                    {!d ? (
                      <p className="text-xs text-slate-500">Loading session details...</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                        {/* Latency — only if real data present */}
                        <div>
                          <p className="text-slate-500 font-medium mb-2">Pipeline Latency</p>
                          {sttMs || llmMs || ttsMs ? (
                            <div className="space-y-1.5 font-mono">
                              {sttMs && <div className="flex justify-between"><span className="text-slate-400">STT</span><span className="text-slate-200">{sttMs}ms</span></div>}
                              {llmMs && <div className="flex justify-between"><span className="text-slate-400">LLM</span><span className="text-slate-200">{llmMs}ms</span></div>}
                              {ttsMs && <div className="flex justify-between"><span className="text-slate-400">TTS</span><span className="text-slate-200">{ttsMs}ms</span></div>}
                            </div>
                          ) : (
                            <p className="text-slate-600">No latency data yet</p>
                          )}
                        </div>

                        {/* Extracted slots — only real data */}
                        <div>
                          <p className="text-slate-500 font-medium mb-2">Extracted Info</p>
                          {d.profileMetadata?.extractedSlots ? (
                            <div className="space-y-1">
                              {Object.entries(d.profileMetadata.extractedSlots).map(([k, v]) =>
                                v ? (
                                  <div key={k} className="flex justify-between gap-2">
                                    <span className="text-slate-500 capitalize">{k}</span>
                                    <span className="text-slate-300 truncate max-w-32">{String(v)}</span>
                                  </div>
                                ) : null
                              )}
                            </div>
                          ) : (
                            <p className="text-slate-600">Not available</p>
                          )}
                        </div>

                        {/* Workflow state */}
                        <div>
                          <p className="text-slate-500 font-medium mb-2">State</p>
                          <div className="space-y-1">
                            <div className="flex justify-between">
                              <span className="text-slate-500">Workflow</span>
                              <span className="text-slate-300">{d.profileMetadata?.workflowState || '—'}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500">Turns</span>
                              <span className="text-slate-300">{d.turns?.length ?? '—'}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500">Complaint</span>
                              <span className="text-slate-300">{d.complaintStatus || '—'}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
