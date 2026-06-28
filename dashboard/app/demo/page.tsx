'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { 
  Play, 
  Pause, 
  RotateCcw, 
  Phone, 
  User, 
  Clock, 
  Languages, 
  ShieldAlert, 
  Volume2, 
  Cpu, 
  Database, 
  Layers, 
  Map, 
  Bell, 
  Activity, 
  ArrowLeft,
  Sparkles,
  Smile,
  Frown,
  Meh,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  ShieldCheck,
  TrendingUp,
  Sliders,
  PlayCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// Dynamically import MapComponent to prevent SSR Leaflet window errors
const MapComponent = dynamic(() => import('@/components/MapComponent'), {
  ssr: false,
  loading: () => (
    <div className="h-[350px] w-full rounded-2xl bg-slate-900 border border-slate-805 flex flex-col items-center justify-center text-slate-500 gap-2">
      <svg className="animate-spin h-5 w-5 text-slate-500" fill="none" viewBox="0 0 24 24">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
      </svg>
      <span className="text-[10px] font-mono uppercase tracking-wider text-slate-600">Booting Leaflet Canvas...</span>
    </div>
  )
});

interface SimulatedAlert {
  id: string;
  title: string;
  message: string;
  priority: 'low' | 'medium' | 'high' | 'emergency';
  category: string;
  time: string;
}

interface SimulatedTurn {
  role: 'user' | 'assistant';
  text: string;
  language: string;
  intent: string;
  sentiment: string;
  sttMs?: number;
  llmMs?: number;
  ttsMs?: number;
}

// Full narrative script of the simulated call
const SIMULATION_SCRIPT: SimulatedTurn[] = [
  {
    role: 'user',
    text: 'नमस्ते! क्या मुझे लाडो लक्ष्मी योजना के बारे में जानकारी मिल सकती है?',
    language: 'hi',
    intent: 'scheme_info',
    sentiment: 'neutral',
    sttMs: 140
  },
  {
    role: 'assistant',
    text: 'नमस्ते! लाडो लक्ष्मी योजना के तहत हरियाणा सरकार द्वारा पात्र महिलाओं को हर महीने ₹2,100 की वित्तीय सहायता प्रदान की जाती है।',
    language: 'hi',
    intent: 'scheme_info',
    sentiment: 'happy',
    llmMs: 380,
    ttsMs: 220
  },
  {
    role: 'user',
    text: 'इसके लिए क्या योग्यता होनी चाहिए और आवेदन कहाँ करना है?',
    language: 'hi',
    intent: 'scheme_eligibility',
    sentiment: 'neutral',
    sttMs: 160
  },
  {
    role: 'assistant',
    text: 'इसके लिए महिला की आयु 18 से 60 वर्ष होनी चाहिए, और परिवार की वार्षिक आय ₹1.8 लाख से कम होनी चाहिए। आवश्यक दस्तावेजों में आधार कार्ड और बैंक विवरण शामिल हैं। आप नजदीकी महिला एवं बाल विकास कार्यालय में आवेदन कर सकती हैं।',
    language: 'hi',
    intent: 'scheme_eligibility',
    sentiment: 'happy',
    llmMs: 440,
    ttsMs: 280
  },
  {
    role: 'user',
    text: 'ठीक है, धन्यवाद। और जल बोर्ड में नया पानी कनेक्शन लेने के लिए शुल्क कितना है?',
    language: 'hi',
    intent: 'water_connection',
    sentiment: 'neutral',
    sttMs: 190
  },
  {
    role: 'assistant',
    text: 'नए घरेलू पानी के कनेक्शन के लिए कुल विकास शुल्क ₹1,500 निर्धारित है। दस्तावेज़ सत्यापन और प्रक्रिया पूरी होने में सामान्यतः 15 कार्य दिवस लगते हैं।',
    language: 'hi',
    intent: 'water_connection',
    sentiment: 'happy',
    llmMs: 410,
    ttsMs: 210
  },
  {
    role: 'user',
    text: 'ठीक है, सेक्टर 4 रोहिणी में मेरे घर पर पानी की आपूर्ति की भी एक शिकायत दर्ज कर लीजिए। पिछले दो दिनों से पानी नहीं आ रहा है।',
    language: 'hi',
    intent: 'complaint_water',
    sentiment: 'frustrated',
    sttMs: 210
  },
  {
    role: 'assistant',
    text: 'मैंने सेक्टर 4 रोहिणी में पानी की आपूर्ति न होने की आपकी शिकायत दर्ज कर ली है। आपकी शिकायत संख्या GRV-2026-8941 है। इसे जल बोर्ड विभाग को 24 घंटे के SLA के साथ भेज दिया गया है।',
    language: 'hi',
    intent: 'complaint_water',
    sentiment: 'urgent',
    llmMs: 480,
    ttsMs: 260
  },
  {
    role: 'user',
    text: 'धन्यवाद, जल्द समाधान की आशा है।',
    language: 'hi',
    intent: 'farewell',
    sentiment: 'positive',
    sttMs: 120
  },
  {
    role: 'assistant',
    text: 'धन्यवाद! सरकारी हेल्पलाइन में संपर्क करने के लिए धन्यवाद। आपका दिन शुभ हो।',
    language: 'hi',
    intent: 'farewell',
    sentiment: 'happy',
    llmMs: 290,
    ttsMs: 180
  }
];

export default function DemoModeSimulation() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1); // multiplier
  const [currentStep, setCurrentStep] = useState(-1);
  const [callActive, setCallActive] = useState(false);
  const [duration, setDuration] = useState(0);
  
  // Visual waves state
  const [speakerActive, setSpeakerActive] = useState<'citizen' | 'ai' | null>(null);

  // Simulated DB data
  const [turns, setTurns] = useState<SimulatedTurn[]>([]);
  const [alerts, setAlerts] = useState<SimulatedAlert[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [heatmaps, setHeatmaps] = useState<any[]>([]);
  const [clusters, setClusters] = useState<any[]>([]);

  // Slots
  const [slots, setSlots] = useState({
    name: 'Sunita Devi',
    contact: '+91 98765 43210',
    location: 'Sector 4, Rohini',
    category: 'Water Board Outage',
    priority: 'Medium'
  });
  const [slotsChecked, setSlotsChecked] = useState({
    name: false,
    contact: false,
    location: false,
    category: false
  });

  const chatEndRef = useRef<HTMLDivElement>(null);
  const scriptIndexRef = useRef(-1);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns]);

  // Duration counter
  useEffect(() => {
    let interval: any;
    if (callActive && isPlaying) {
      interval = setInterval(() => {
        setDuration(prev => prev + 1);
      }, 1000 / speed);
    }
    return () => clearInterval(interval);
  }, [callActive, isPlaying, speed]);

  // Main simulation driver
  useEffect(() => {
    if (!isPlaying) return;

    const baseDelay = 5000; // 5s per turn narrative standard
    const timeout = setTimeout(() => {
      progressSimulation();
    }, baseDelay / speed);

    return () => clearTimeout(timeout);
  }, [isPlaying, currentStep, speed]);

  const startSimulation = () => {
    resetSimulation();
    setIsPlaying(true);
    setCallActive(true);
    setSpeakerActive('citizen');
    
    // Initial notifications
    addAlert('SIP_INBOUND', 'Inbound Call Established', 'Caller +91 98765 43210 connected to ARI Extension 900 on SIP Leg 1.', 'low');
    addAlert('RTP_INGEST', 'RTP Stream Synchronization', 'Signed Linear 8000Hz audio channel active. Speech detection engine connected.', 'low');
    
    scriptIndexRef.current = 0;
    setCurrentStep(0);
    
    // Add first citizen turn
    const firstTurn = SIMULATION_SCRIPT[0];
    setTurns([firstTurn]);
    setSlotsChecked(prev => ({ ...prev, contact: true }));
  };

  const progressSimulation = () => {
    const nextIdx = scriptIndexRef.current + 1;
    if (nextIdx >= SIMULATION_SCRIPT.length) {
      // End call sequence
      setCallActive(false);
      setSpeakerActive(null);
      setIsPlaying(false);
      
      // Finalize ticket
      const newTicket = {
        id: 'GRV-2026-8941',
        category: 'Water board outage',
        status: 'open',
        priority: 'urgent',
        remaining: '23h 59m',
        location: 'Sector 4, Rohini'
      };
      setTickets(prev => [newTicket, ...prev]);
      
      // Map update
      setHeatmaps([{
        locality: 'Sector 4, Rohini',
        count: 5,
        coordinates: [28.7041, 77.1025] // Rohini coordinate
      }]);
      setClusters([{
        clusterId: 'CLUST-0023',
        category: 'water',
        locality: 'Rohini',
        affectedCount: 6,
        priority: 'urgent',
        bounds: [
          [28.7100, 77.0950],
          [28.7150, 77.1080],
          [28.7010, 77.1100],
          [28.6950, 77.0980]
        ]
      }]);

      addAlert('TICKET_CREATED', 'Auto-Ticketing Dispatch', 'Grievance GRV-2026-8941 logged. Assigned to Municipal Water Board. SLA timer set to 24h.', 'high');
      addAlert('GIS_CLUSTER', 'Spatial Outbreak Cluster Alarm', 'Outbreak cluster CLUST-0023 detected at Rohini sector bounds. Affected citizen count: 6.', 'emergency');
      
      scriptIndexRef.current = nextIdx;
      setCurrentStep(nextIdx);
      return;
    }

    const turn = SIMULATION_SCRIPT[nextIdx];
    setTurns(prev => [...prev, turn]);
    
    // Adjust visual speaker waveforms
    setSpeakerActive(turn.role === 'user' ? 'citizen' : 'ai');

    // Telemetry and alerts based on script index
    if (nextIdx === 1) {
      addAlert('RAG_GROUNDING', 'Knowledge RAG Grounding Success', 'Matched policy: Lado Laxmi Scheme Eligibility circular with 96% match confidence.', 'medium');
      setSlotsChecked(prev => ({ ...prev, name: true }));
    } else if (nextIdx === 4) {
      addAlert('INTENT_SWITCH', 'Intent Divergence Detected', 'Citizen intent diverted from Scheme Info to Municipal water tariffs.', 'medium');
      setSlotsChecked(prev => ({ ...prev, category: true }));
    } else if (nextIdx === 6) {
      setSlotsChecked(prev => ({ ...prev, location: true }));
      addAlert('GRIEVANCE_DETECT', 'Grievance Intent Extracted', 'Extracted grievance: Water outage Sector 4 Rohini. Marking priority: URGENT.', 'high');
    }

    scriptIndexRef.current = nextIdx;
    setCurrentStep(nextIdx);
  };

  const resetSimulation = () => {
    setIsPlaying(false);
    setCallActive(false);
    setSpeakerActive(null);
    setDuration(0);
    setCurrentStep(-1);
    scriptIndexRef.current = -1;
    setTurns([]);
    setAlerts([]);
    setTickets([]);
    setHeatmaps([]);
    setClusters([]);
    setSlotsChecked({
      name: false,
      contact: false,
      location: false,
      category: false
    });
  };

  const addAlert = (cat: string, title: string, msg: string, priority: 'low' | 'medium' | 'high' | 'emergency') => {
    const newAlert: SimulatedAlert = {
      id: Math.random().toString(),
      title,
      message: msg,
      priority,
      category: cat,
      time: new Date().toLocaleTimeString()
    };
    setAlerts(prev => [newAlert, ...prev].slice(0, 20));
  };

  const getPriorityColor = (p: string) => {
    switch(p) {
      case 'emergency': return 'bg-red-500/20 text-red-400 border-red-500/30';
      case 'high': return 'bg-orange-500/20 text-orange-400 border-orange-500/30';
      case 'medium': return 'bg-slate-800/30 text-slate-400 border-slate-800/60';
      default: return 'bg-slate-500/20 text-slate-400 border-slate-500/30';
    }
  };

  const getSentimentGlow = (sentiment?: string) => {
    switch (sentiment?.toLowerCase()) {
      case 'negative':
      case 'urgent': return 'border-red-500/30 bg-red-950/5';
      case 'positive': return 'border-emerald-500/30 bg-emerald-950/5';
      default: return 'border-slate-800 bg-slate-900/40';
    }
  };

  const getMockedRagGrounding = () => {
    if (currentStep >= 0 && currentStep <= 3) {
      return {
        title: 'Lado Laxmi Yojana (Social Welfare)',
        matchScore: '96% confidence',
        source: 'Welfare Dept Circular Ref: GR-402-2026',
        snippet: 'Eligibility: Females aged 18-60. Benefits: ₹2,100/month financial aid. Document checklist includes Aadhaar card, residence proof, bank account details.'
      };
    } else if (currentStep >= 4 && currentStep <= 5) {
      return {
        title: 'Municipal Water Tariff Schedule',
        matchScore: '92% confidence',
        source: 'Jal Board Tariff Code 2025 Sec 4',
        snippet: 'Tariff for new domestic connections: ₹1,500 installation fee. Timeline for connection sanction: 15 working days post documents verification.'
      };
    } else if (currentStep >= 6) {
      return {
        title: 'Jal Board Outage Outbreak Guidelines',
        matchScore: '94% confidence',
        source: 'SOP Ordinance Act 2024 Sec 12',
        snippet: 'Water outages exceeding 48 hours logged in dense locality pockets must be escalated to district engineers immediately. Mandatory holding of backup water tankers.'
      };
    }
    return null;
  };

  const currentRag = getMockedRagGrounding();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Simulation Header */}
      <header className="h-16 bg-slate-900 border-b border-slate-805 px-6 flex items-center justify-between z-20 shrink-0">
        <div className="flex items-center gap-4">
          <Link href="/dashboard" className="p-2 hover:bg-slate-800 rounded-xl text-slate-400 hover:text-slate-200 transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <span className="text-[9px] font-extrabold text-slate-500 uppercase tracking-widest block leading-none">Presentation Playground</span>
            <h1 className="text-sm font-black text-slate-100 uppercase tracking-tight mt-0.5">Government AI Operations Simulator</h1>
          </div>
        </div>

        {/* Simulation Controls */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 bg-slate-950 border border-slate-850 rounded-xl p-1.5">
            {!isPlaying ? (
              <button
                onClick={startSimulation}
                className="px-3.5 py-1.5 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-black flex items-center gap-1.5 transition-all active:scale-[0.97] shadow-lg shadow-slate-900/15"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                <span>{currentStep === -1 ? 'One-Click Demo' : 'Resume Demo'}</span>
              </button>
            ) : (
              <button
                onClick={() => setIsPlaying(false)}
                className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all active:scale-[0.97]"
              >
                <Pause className="w-3.5 h-3.5 fill-slate-200" />
                <span>Pause Sim</span>
              </button>
            )}

            <button
              onClick={resetSimulation}
              className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-900 rounded-lg transition-all active:scale-90"
              title="Reset simulation parameters"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          {/* Speed slider */}
          <div className="hidden sm:flex items-center gap-2 bg-slate-950 border border-slate-850 rounded-xl px-3 py-1.5">
            <Sliders className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="bg-transparent text-[10px] font-bold text-slate-400 border-none outline-none font-mono"
            >
              <option value="1">Speed: 1x</option>
              <option value="2">Speed: 2x</option>
              <option value="4">Speed: 4x</option>
            </select>
          </div>
        </div>
      </header>

      {/* Main Grid Workspace */}
      <main className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-3 gap-6 relative">
        <div className="absolute inset-0 bg-radial-gradient from-slate-950/10 to-transparent pointer-events-none" />

        {/* Column 1 & 2: Active Telemetry and GIS Outbreak Mapping (2/3 width) */}
        <div className="lg:col-span-2 space-y-6 flex flex-col">
          
          {/* Active Call Telemetry leg */}
          <div className={`border p-6 rounded-2xl transition-all shadow-2xl relative ${getSentimentGlow(turns[turns.length - 1]?.sentiment)}`}>
            
            {/* Pulsing state tag */}
            <span className="absolute top-4 right-4 text-[8px] bg-slate-950 border border-slate-800 text-slate-400 font-extrabold px-2 py-0.5 rounded uppercase tracking-wider font-mono">
              {callActive ? 'STREAM_ESTABLISHED' : 'GATEWAY_STASIS_LISTEN'}
            </span>

            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-850 flex items-center gap-2">
                  <User className="w-3.5 h-3.5 text-slate-500" />
                  <span className="text-xs font-mono font-bold text-slate-200">{slots.contact}</span>
                </div>

                <div className="bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-850 flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
                  <span className="text-xs font-mono font-bold text-slate-250">
                    {Math.floor(duration / 60).toString().padStart(2, '0')}:{(duration % 60).toString().padStart(2, '0')}
                  </span>
                </div>

                <div className="bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-850 flex items-center gap-2">
                  <Languages className="w-3.5 h-3.5 text-indigo-500" />
                  <span className="text-xs font-bold text-slate-200 uppercase tracking-wider text-[10px]">
                    {currentStep >= 0 ? SIMULATION_SCRIPT[currentStep].language.toUpperCase() : 'EN'}
                  </span>
                </div>

                <div className="bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-850 flex items-center gap-2">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                  <span className="text-xs font-bold text-slate-200 uppercase tracking-wider text-[10px]">
                    {currentStep >= 0 ? SIMULATION_SCRIPT[currentStep].intent : 'STANDBY'}
                  </span>
                </div>

                {/* Citizen Wave */}
                {speakerActive === 'citizen' && (
                  <div className="flex items-center gap-0.5 h-6 px-3 bg-slate-600/10 border border-slate-800/30 rounded-xl">
                    <span className="w-[3px] bg-slate-600 rounded-full animate-wave-1"></span>
                    <span className="w-[3px] bg-slate-500 rounded-full animate-wave-2"></span>
                    <span className="w-[3px] bg-slate-600 rounded-full animate-wave-3"></span>
                    <span className="w-[3px] bg-slate-500 rounded-full animate-wave-4"></span>
                  </div>
                )}

                {/* AI Wave */}
                {speakerActive === 'ai' && (
                  <div className="flex items-center gap-0.5 h-6 px-3 bg-purple-500/10 border border-purple-500/25 rounded-xl">
                    <span className="w-[3px] bg-purple-500 rounded-full animate-wave-2"></span>
                    <span className="w-[3px] bg-purple-400 rounded-full animate-wave-4"></span>
                    <span className="w-[3px] bg-purple-500 rounded-full animate-wave-1"></span>
                    <span className="w-[3px] bg-purple-455 rounded-full animate-wave-3"></span>
                  </div>
                )}
              </div>

              <div className="p-4 rounded-xl bg-slate-950/50 border border-slate-850">
                <span className="text-[9px] text-slate-500 uppercase tracking-widest font-black block mb-1 font-mono">Live Ingest Transcription</span>
                <p className="text-xs text-slate-350 italic truncate max-w-2xl font-semibold">
                  {currentStep >= 0 ? `"${SIMULATION_SCRIPT[currentStep].text}"` : 'Establishing UDP audio frame synchronization...'}
                </p>
              </div>
            </div>
          </div>

          {/* Split-Screen Transcript Box */}
          <div className="flex-1 bg-slate-900 border border-slate-805 rounded-2xl flex flex-col overflow-hidden min-h-[350px]">
            <div className="grid grid-cols-2 border-b border-slate-800 bg-slate-950/20 text-center font-mono text-[9px] font-black text-slate-500 uppercase tracking-widest py-2 shrink-0">
              <div className="border-r border-slate-800/50 flex items-center justify-center gap-1.5 py-1">
                <User className="w-3.5 h-3.5 text-slate-500" />
                <span>Citizen Channel</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 py-1">
                <Cpu className="w-3.5 h-3.5 text-indigo-500 animate-pulse" />
                <span>AI Orchestrator</span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-950/20 max-h-[380px]">
              {turns.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-600 text-xs gap-3">
                  <PlayCircle className="w-10 h-10 text-slate-700 animate-pulse" />
                  <span className="font-mono text-[9px] uppercase tracking-wider">Click 'One-Click Demo' to start simulation narrative</span>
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
                              <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 font-mono">
                                Citizen
                              </span>
                              <span className="bg-slate-850 text-slate-400 text-[8px] font-mono px-1.5 py-0.2 rounded border border-slate-800 uppercase">
                                {turn.intent}
                              </span>
                            </div>
                            <p className="text-xs leading-relaxed font-semibold">{turn.text}</p>
                          </div>
                        ) : (
                          <div className="h-px bg-transparent w-full" />
                        )}
                      </div>

                      {/* Right Column: AI Assistant */}
                      <div className="w-full">
                        {!isUser ? (
                          <div className={`ml-2 rounded-2xl p-4 shadow-xl relative border bg-slate-900/60 border-slate-800 text-slate-300 rounded-tl-none`}>
                            <div className="flex items-center justify-between gap-4 mb-2">
                              <span className="text-[9px] font-black uppercase tracking-wider text-indigo-400 font-mono">
                                AI Assistant
                              </span>
                              <span className="bg-slate-950 text-slate-500 text-[8px] font-mono px-1.5 py-0.2 rounded border border-slate-850">
                                Qwen 3B
                              </span>
                            </div>
                            <p className="text-xs leading-relaxed font-semibold text-slate-350">{turn.text}</p>
                          </div>
                        ) : (
                          <div className="h-px bg-transparent w-full" />
                        )}
                      </div>

                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>
          </div>

          {/* GIS Mapping hot-clusters */}
          <div className="bg-slate-900 border border-slate-805 rounded-2xl p-5 shadow-xl space-y-4">
            <h4 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5 font-mono">
              <Map className="w-3.5 h-3.5 text-slate-500" />
              <span>Regional Outbreak Cluster Map</span>
            </h4>
            <div className="h-[250px] rounded-xl overflow-hidden border border-slate-800">
              <MapComponent heatmaps={heatmaps} clusters={clusters} />
            </div>
          </div>

        </div>

        {/* Column 3: AI Telemetry & Tickets grid & Alerts Feed (1/3 width) */}
        <div className="space-y-6 flex flex-col">
          
          {/* AI Telemetry details */}
          <div className="bg-slate-900 border border-slate-805 rounded-2xl p-5 shadow-xl space-y-5">
            <h4 className="text-xs font-black uppercase tracking-widest text-slate-300 flex items-center gap-1.5 font-mono border-b border-slate-800 pb-3">
              <Cpu className="w-4 h-4 text-slate-500" />
              <span>AI Telemetry Monitor</span>
            </h4>

            {/* Latency breakdown */}
            <div className="space-y-3.5 text-[11px] font-mono">
              <div className="space-y-1">
                <div className="flex justify-between text-slate-400">
                  <span>STT Ingestion (Whisper)</span>
                  <span className="text-slate-300 font-bold">{currentStep >= 0 ? SIMULATION_SCRIPT[currentStep].sttMs || 180 : 0}ms</span>
                </div>
                <div className="h-1.5 bg-slate-950 rounded-full overflow-hidden">
                  <div className="h-full bg-slate-600 rounded-full transition-all duration-300" style={{ width: currentStep >= 0 ? '30%' : '0%' }} />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-slate-400">
                  <span>LLM Reasoning (Qwen)</span>
                  <span className="text-slate-300 font-bold">{currentStep >= 0 ? SIMULATION_SCRIPT[currentStep].llmMs || 420 : 0}ms</span>
                </div>
                <div className="h-1.5 bg-slate-950 rounded-full overflow-hidden">
                  <div className="h-full bg-purple-500 rounded-full transition-all duration-300" style={{ width: currentStep >= 0 && SIMULATION_SCRIPT[currentStep].llmMs ? '60%' : '0%' }} />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-slate-400">
                  <span>TTS Synthesis (Piper)</span>
                  <span className="text-slate-300 font-bold">{currentStep >= 0 ? SIMULATION_SCRIPT[currentStep].ttsMs || 250 : 0}ms</span>
                </div>
                <div className="h-1.5 bg-slate-950 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full transition-all duration-300" style={{ width: currentStep >= 0 && SIMULATION_SCRIPT[currentStep].ttsMs ? '45%' : '0%' }} />
                </div>
              </div>
            </div>

            {/* RAG Grounding Reference details */}
            {currentRag && (
              <div className="p-3 bg-slate-950 border border-slate-850 rounded-xl space-y-2 text-[10px]">
                <div className="flex justify-between items-center font-mono">
                  <span className="font-bold text-slate-350 truncate max-w-[120px]">{currentRag.title}</span>
                  <span className="bg-purple-500/10 text-purple-400 px-1.5 py-0.5 rounded border border-purple-500/20">{currentRag.matchScore}</span>
                </div>
                <span className="text-[9px] text-slate-500 block leading-none font-mono">Source: {currentRag.source}</span>
                <p className="text-[10px] text-slate-450 leading-normal italic line-clamp-3">
                  "{currentRag.snippet}"
                </p>
              </div>
            )}

            {/* Slots Checklist status */}
            <div className="space-y-2">
              <span className="text-[9px] text-slate-500 uppercase tracking-widest font-black block font-mono">Slots Parameter Extraction</span>
              <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
                <div className="flex items-center gap-2 p-2 bg-slate-950 border border-slate-850 rounded-lg">
                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${slotsChecked.name ? 'bg-emerald-500 animate-pulse' : 'bg-slate-700'}`} />
                  <div className="min-w-0">
                    <span className="text-slate-500 block text-[8px] uppercase leading-none mb-0.5">Citizen Name</span>
                    <span className="text-slate-300 font-bold truncate block">{slotsChecked.name ? slots.name : 'Pending...'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 p-2 bg-slate-950 border border-slate-850 rounded-lg">
                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${slotsChecked.contact ? 'bg-emerald-500 animate-pulse' : 'bg-slate-700'}`} />
                  <div className="min-w-0">
                    <span className="text-slate-500 block text-[8px] uppercase leading-none mb-0.5">Contact</span>
                    <span className="text-slate-300 font-bold truncate block">{slotsChecked.contact ? slots.contact : 'Pending...'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 p-2 bg-slate-950 border border-slate-850 rounded-lg">
                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${slotsChecked.location ? 'bg-emerald-500 animate-pulse' : 'bg-slate-700'}`} />
                  <div className="min-w-0">
                    <span className="text-slate-500 block text-[8px] uppercase leading-none mb-0.5">Location</span>
                    <span className="text-slate-300 font-bold truncate block">{slotsChecked.location ? slots.location : 'Detecting...'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 p-2 bg-slate-950 border border-slate-850 rounded-lg">
                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${slotsChecked.category ? 'bg-emerald-500 animate-pulse' : 'bg-slate-700'}`} />
                  <div className="min-w-0">
                    <span className="text-slate-500 block text-[8px] uppercase leading-none mb-0.5">Category</span>
                    <span className="text-slate-300 font-bold truncate block capitalize">{slotsChecked.category ? slots.category : 'Classifying...'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Tickets Box */}
          <div className="bg-slate-900 border border-slate-805 rounded-2xl p-5 shadow-xl space-y-4">
            <h4 className="text-xs font-black uppercase tracking-widest text-slate-300 flex items-center gap-1.5 font-mono border-b border-slate-800 pb-3">
              <TrendingUp className="w-4 h-4 text-slate-500" />
              <span>Simulated Tickets Grid</span>
            </h4>

            <div className="space-y-3">
              {tickets.length === 0 ? (
                <div className="p-4 text-center text-slate-500 text-xs italic font-mono">No tickets logged in this session yet.</div>
              ) : (
                tickets.map((t) => (
                  <div key={t.id} className="p-3 bg-slate-950 border border-slate-850 rounded-xl flex justify-between items-center text-xs">
                    <div>
                      <div className="flex items-center gap-2 font-mono">
                        <span className="font-bold text-slate-300">{t.id}</span>
                        <span className={`text-[8px] font-black px-1.5 rounded border uppercase ${getPriorityColor(t.priority)}`}>
                          {t.priority}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 font-semibold truncate mt-1">Locality: {t.location}</p>
                    </div>
                    <span className="text-[9px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-md uppercase font-mono tracking-wider animate-pulse">
                      {t.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Operations Alarms Feed */}
          <div className="bg-slate-900 border border-slate-805 rounded-2xl p-5 shadow-xl flex-1 flex flex-col min-h-[300px]">
            <h4 className="text-xs font-black uppercase tracking-widest text-slate-300 flex items-center gap-1.5 font-mono border-b border-slate-800 pb-3">
              <Bell className="w-4 h-4 text-red-500 animate-pulse" />
              <span>Operations Alarms Feed</span>
            </h4>

            <div className="flex-1 overflow-y-auto mt-4 space-y-3 max-h-[350px] pr-1">
              {alerts.length === 0 ? (
                <div className="h-full flex items-center justify-center text-slate-600 text-xs italic font-mono py-8">
                  Awaiting operational alerts triggers...
                </div>
              ) : (
                alerts.map((alert) => (
                  <div 
                    key={alert.id} 
                    className={`p-3 rounded-xl border flex flex-col gap-1.5 transition-all text-xs ${
                      alert.priority === 'emergency' 
                        ? 'bg-red-500/5 border-red-500/25 animate-pulse-red' 
                        : (alert.priority === 'high' ? 'bg-orange-500/5 border-orange-500/25 animate-pulse-amber' : 'bg-slate-950/40 border-slate-850')
                    }`}
                  >
                    <div className="flex justify-between items-start gap-3 font-mono">
                      <span className="font-bold text-slate-200 leading-snug">{alert.title}</span>
                      <span className="text-[8px] bg-slate-950 border border-slate-800 text-slate-400 font-black px-1.5 py-0.5 rounded uppercase">
                        {alert.category}
                      </span>
                    </div>
                    <p className="text-[10px] leading-relaxed text-slate-400">{alert.message}</p>
                    <span className="text-[9px] text-slate-600 font-mono font-semibold">{alert.time}</span>
                  </div>
                ))
              )}
            </div>
          </div>

        </div>
      </main>
    </div>
  );
}
