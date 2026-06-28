'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ArrowRight, 
  Phone, 
  ShieldAlert, 
  Key, 
  MapPin, 
  Clock, 
  MessageSquare,
  Sparkles,
  Heart,
  CheckCircle,
  HelpCircle,
  AlertTriangle,
  Cpu,
  Database,
  Network,
  Layers,
  Languages,
  Activity,
  ChevronRight,
  TrendingUp,
  Server,
  Lock,
  Search,
  Check,
  Play,
  RotateCw,
  Eye,
  Settings,
  Users,
  Compass,
  X,
  FileText,
  Volume2,
  Terminal,
  Grid,
  Zap
} from 'lucide-react';

const archCards = [
  { id: 'citizen', name: 'Citizen', parent: null, tech: 'VoIP Softphone', port: 'N/A', purpose: 'Initiates citizen grievances or query calls', latency: 'N/A', status: 'ACTIVE', protocol: 'SIP Inbound' },
  { id: 'zoiper', name: 'Zoiper Client', parent: 'citizen', tech: 'SIP Agent Endpoint', port: 'UDP 5060', purpose: 'Simulates client softphone dialing extension 900', latency: '2ms', status: 'READY', protocol: 'SIP' },
  { id: 'asterisk', name: 'Asterisk PBX', parent: 'zoiper', tech: 'SIP Telephony Server', port: 'UDP 5060 / RTP 10000-20000', purpose: 'Manages SIP channels and routes to Stasis app', latency: '5ms', status: 'RUNNING', protocol: 'ARI ExternalMedia' },
  { id: 'ari', name: 'ARI REST / WS', parent: 'asterisk', tech: 'Asterisk REST Interface', port: 'HTTP 8088 / WS', purpose: 'Coordinates call controls, channels, and bridges', latency: '1ms', status: 'CONNECTED', protocol: 'JSON WebSocket' },
  { id: 'backend', name: 'Node Backend', parent: 'ari', tech: 'Express / ARI Client', port: 'TCP 3000', purpose: 'Launches ExternalMedia bridges and sends RTP to Whisper', latency: '8ms', status: 'HEALTHY', protocol: 'HTTP REST / WebSockets' },
  { id: 'conv_engine', name: 'Conversation Engine', parent: 'backend', tech: 'Node Express orchestrator', port: 'TCP 4000', purpose: 'Analyzes intents, queries Qdrant RAG, and manages history', latency: '40ms', status: 'ONLINE', protocol: 'HTTP JSON' },
  { id: 'whisper', name: 'Whisper STT', parent: 'conv_engine', tech: 'Faster-Whisper (CUDA)', port: 'UDP 9998-10002 / HTTP 5555', purpose: 'Detects VAD bounds and transcribes speech to text', latency: '240ms', status: 'ACTIVE', protocol: 'RTP PCM UDP' },
  { id: 'qwen', name: 'Qwen 2.5 (3B)', parent: 'conv_engine', tech: 'Ollama quant LLM', port: 'HTTP 11434', purpose: 'Generates helpful 2-sentence conversational voice replies', latency: '650ms', status: 'READY', protocol: 'HTTP JSON' },
  { id: 'piper', name: 'Piper TTS', parent: 'conv_engine', tech: 'Piper voice synth', port: 'HTTP 5500', purpose: 'Synthesizes textual replies back into Hindi/MR/EN voice WAVs', latency: '190ms', status: 'ONLINE', protocol: 'HTTP WAV stream' },
  { id: 'mongodb', name: 'MongoDB Atlas', parent: 'backend', tech: 'NoSQL Database', port: 'TCP 27017', purpose: 'Persists supervisor metadata, tickets, and call histories', latency: '15ms', status: 'CONNECTED', protocol: 'Mongoose driver' },
  { id: 'qdrant', name: 'Qdrant Vector DB', parent: 'conv_engine', tech: 'Vector DB', port: 'HTTP 6333', purpose: 'Conducts semantic RAG lookup of municipal circular documents', latency: '10ms', status: 'CONNECTED', protocol: 'HTTP REST' },
  { id: 'grafana', name: 'Grafana Cockpit', parent: 'backend', tech: 'Data Visualization', port: 'HTTP 3001', purpose: 'Visualizes live latency, VRAM load, and SIP call counters', latency: 'N/A', status: 'ACTIVE', protocol: 'PromQL' }
];

export default function MasterLandingPage() {
  const router = useRouter();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [selectedLang, setSelectedLang] = useState<'en' | 'hi' | 'mr'>('en');

  // Interactive Live Call Demo Simulator
  const [demoState, setDemoState] = useState<'idle' | 'ringing' | 'connected' | 'speaking' | 'thinking' | 'responded' | 'done'>('idle');
  const [demoTranscript, setDemoTranscript] = useState('');
  const [demoResponse, setDemoResponse] = useState('');
  const [demoTicket, setDemoTicket] = useState<any>(null);

  // Hover states for interactive sections
  const [hoveredArchCard, setHoveredArchCard] = useState<string | null>(null);
  const [hoveredFeature, setHoveredFeature] = useState<string | null>(null);
  const [hoveredCommandTab, setHoveredCommandTab] = useState<string>('Overview');

  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    if (token) {
      setIsLoggedIn(true);
    }
  }, []);

  // Multi-lingual conversation dataset
  const conversations = {
    en: {
      flag: '🇬🇧',
      langChip: 'English (US/UK)',
      caller: 'I want to report a streetlight out near the central bus stop. It is dark and unsafe.',
      response: 'I have logged a complaint for the broken streetlight near the central bus stop. The Electricity Dept will resolve it. Ticket: GRV-2026-104.',
      intent: 'electricity',
      confidence: '98% match',
      safety: 'Grounded & Safe'
    },
    hi: {
      flag: '🇮🇳',
      langChip: 'Hindi (Devanagari)',
      caller: 'हमारे घर के सामने नाली बंद है और गंदा पानी सड़क पर आ रहा है। बदबू आ रही है।',
      response: 'नमस्ते, मैंने नाली ब्लॉक होने की शिकायत दर्ज कर ली है। स्वच्छता विभाग जल्द ही कार्रवाई करेगा। टिकट संख्या: GRV-2026-108.',
      intent: 'sanitation',
      confidence: '97% match',
      safety: 'Grounded & Safe'
    },
    mr: {
      flag: '🇮🇳',
      langChip: 'Marathi',
      caller: 'नमस्कार, आमच्या भागात पाणी वेळेवर येत नाहीये, कृपया पाणी पुरवठा तपासा.',
      response: 'नमस्कार, पाणी पुरवठा विस्कळीत तक्रार मी नोंदवून घेतली आहे. पाणी पुरवठा विभागाकडे काम पाठवण्यात आले आहे. तिकिट क्र: GRV-2026-112.',
      intent: 'water',
      confidence: '96% match',
      safety: 'Grounded & Safe'
    }
  };

  const startDemoCall = () => {
    setDemoState('ringing');
    setDemoTranscript('');
    setDemoResponse('');
    setDemoTicket(null);

    setTimeout(() => {
      setDemoState('connected');
      setTimeout(() => {
        setDemoState('speaking');
        setDemoTranscript("Hello, water is overflowing continuously from a broken pipe near the municipal park.");
        setTimeout(() => {
          setDemoState('thinking');
          setTimeout(() => {
            setDemoState('responded');
            setDemoResponse("I have recorded the water overflow near the municipal park. The Jal Board division has been notified. Ticket ID: GRV-2026-042.");
            setTimeout(() => {
              setDemoState('done');
              setDemoTicket({
                id: 'GRV-2026-042',
                category: 'water supply',
                priority: 'urgent',
                status: 'OPEN'
              });
            }, 1000);
          }, 2000);
        }, 2000);
      }, 1500);
    }, 1500);
  };

  return (
    <div className="min-h-screen bg-[#faf8f0] text-[#1c1813] font-sans antialiased overflow-x-hidden p-4 md:p-8 relative selection:bg-slate-200">
      
      {/* Background blobs for premium depth */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute top-[-10%] left-[-10%] w-[50vw] h-[50vw] rounded-full bg-indigo-500/5 blur-[120px]" />
        <div className="absolute bottom-[-15%] right-[-10%] w-[60vw] h-[60vw] rounded-full bg-emerald-500/5 blur-[150px]" />
        <div className="absolute top-[40%] right-[10%] w-[35vw] h-[35vw] rounded-full bg-amber-500/5 blur-[100px]" />
      </div>

      <div className="max-w-6xl mx-auto space-y-24 relative z-10">
        
        {/* Top Navbar */}
        <header className="clay-card p-4 md:px-8 flex justify-between items-center bg-[#faf8f0]/80 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="bg-[#f4efe2] p-2.5 rounded-xl border border-slate-700/10 text-slate-700 shadow-sm">
              <ShieldAlert className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <span className="text-[10px] font-black text-slate-500 tracking-wider uppercase block">CIVIC INNOVATION</span>
              <h1 className="text-sm font-black tracking-tight text-[#1c1813] uppercase">Sahaayata AI</h1>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <Link 
              href={isLoggedIn ? "/dashboard" : "/login"} 
              className="clay-btn px-5 py-2 flex items-center gap-2 text-xs"
            >
              <span>{isLoggedIn ? "Ops Console" : "Sign In"}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </header>

        {/* SECTION 1: HERO */}
        <section className="clay-card p-8 md:p-12 relative overflow-hidden min-h-[85vh] flex items-center">
          <div className="absolute top-0 right-0 w-96 h-96 bg-indigo-500/5 rounded-full blur-[80px] pointer-events-none" />
          
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center w-full">
            <div className="lg:col-span-7 space-y-6 text-left">
              <span className="clay-badge px-3 py-1.5 text-[9px] font-black uppercase tracking-widest inline-block text-indigo-600">
                Next-Generation Civic Helpline
              </span>
              <h2 className="text-4xl md:text-6xl font-black tracking-tight leading-tight text-[#1c1813]">
                One Phone Call.<br />Every Citizen Heard.
              </h2>
              <p className="text-slate-400 text-xs md:text-sm leading-relaxed max-w-xl">
                A multilingual AI Government Calling Agent that understands citizens, registers complaints, answers public service questions, and connects to human officers only when necessary.
              </p>
              
              <div className="flex flex-wrap gap-4 pt-2">
                <a href="#architecture" className="clay-btn clay-btn-emerald px-6 py-3.5 text-xs flex items-center gap-2.5">
                  Explore Architecture
                </a>
                <a href="#simulator" className="clay-btn px-6 py-3.5 text-xs flex items-center gap-2.5">
                  Watch Live Demo
                </a>
              </div>
            </div>

            {/* Right side animated floating phone mockup */}
            <div className="lg:col-span-5 flex flex-col items-center">
              <div className="w-72 h-[480px] clay-card bg-[#faf8f0] border-slate-700/20 p-4 relative flex flex-col justify-between shadow-3xl animate-float">
                <div className="w-24 h-4 bg-slate-900/10 rounded-full mx-auto mb-2 flex items-center justify-center">
                  <div className="w-8 h-1 bg-slate-900/20 rounded-full" />
                </div>

                <div className="flex-1 rounded-2xl bg-[#faf8f0]/40 border border-slate-700/5 p-4 flex flex-col justify-between overflow-hidden relative">
                  <div className="flex justify-between items-center text-[9px] font-bold text-slate-400">
                    <span>9:41 AM</span>
                    <span className="flex items-center gap-1 text-emerald-600">
                      <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
                      <span>INCOMING CALL</span>
                    </span>
                  </div>

                  {/* Dialing Details */}
                  <div className="space-y-4 my-auto pt-4 flex-1 flex flex-col justify-center">
                    <div className="text-center space-y-2">
                      <div className="w-14 h-14 rounded-full bg-indigo-500/10 border border-indigo-500/20 mx-auto flex items-center justify-center animate-bounce">
                        <Phone className="w-5 h-5 text-indigo-600" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-slate-200">Sahaayata Helpline</h4>
                        <span className="text-[8px] text-slate-400 uppercase tracking-widest font-mono">Dialing Extension 900</span>
                      </div>
                    </div>

                    {/* Speech Bubbles */}
                    <div className="space-y-2 text-[10px]">
                      <div className="bg-[#f4efe2] p-2.5 rounded-xl rounded-tl-none border border-slate-700/10 text-slate-450 mr-4">
                        <span className="font-bold text-[8px] uppercase tracking-wider block text-indigo-600 mb-0.5">Citizen</span>
                        " streetlight out near central bus stop. It is dark and unsafe."
                      </div>
                      <div className="bg-indigo-500/10 p-2.5 rounded-xl rounded-tr-none border border-indigo-500/20 text-slate-350 ml-4">
                        <span className="font-bold text-[8px] uppercase tracking-wider block text-indigo-600 mb-0.5">Sahaayata AI</span>
                        "I am registering a repair complaint for the broken streetlight."
                      </div>
                    </div>
                  </div>

                  {/* Accept / Decline */}
                  <div className="flex justify-around items-center pt-2">
                    <div className="w-9 h-9 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-600">
                      <Phone className="w-3.5 h-3.5 rotate-135" />
                    </div>
                    <div className="w-9 h-9 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 animate-pulse">
                      <Phone className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Technology Chips */}
              <div className="flex flex-wrap justify-center gap-2 max-w-sm mt-6">
                {['Asterisk', 'Whisper', 'Qwen', 'Piper', 'Qdrant', 'MongoDB', 'Docker', 'ARI'].map((chip) => (
                  <span 
                    key={chip}
                    className="clay-badge px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-slate-450"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: THE PROBLEM */}
        <section className="space-y-6">
          <div className="text-center space-y-2">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-red-500">
              Helpline Assessment
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-slate-100 uppercase tracking-wider">
              What happens today?
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Old Helpline */}
            <div className="clay-card p-6 md:p-8 space-y-4 border-red-500/10 bg-[#faf8f0]/40">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-500/10 text-red-500 border border-red-500/20 flex items-center justify-center font-bold">
                  <HelpCircle className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-black text-slate-100 uppercase tracking-wider">Current Government Helpline</h3>
              </div>
              <div className="space-y-3 pt-2">
                {[
                  { label: 'Long waiting time', desc: 'Citizens wait on hold for minutes before an operator is available.' },
                  { label: 'Multiple transfers', desc: 'Routing calls manually across departments causes drops and drops.' },
                  { label: 'Repeated explanations', desc: 'Operators do not pass call histories or context forward.' },
                  { label: 'Missed complaints', desc: 'Calls get dropped or go unlogged during high volume utility cuts.' },
                  { label: 'No multilingual support', desc: 'Citizens struggle to report if they speak mixed dialects.' },
                  { label: 'No tracking', desc: 'No instant ticket ID or SLA tracking provided to the caller.' }
                ].map((item, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-400 mt-1.5 shrink-0" />
                    <div>
                      <strong className="text-slate-200 block mb-0.5">{item.label}</strong>
                      <p className="text-slate-450 text-[10px]">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Our AI Platform */}
            <div className="clay-card p-6 md:p-8 space-y-4 border-emerald-500/15">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center font-bold">
                  <CheckCircle className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-black text-slate-100 uppercase tracking-wider">Our AI Platform</h3>
              </div>
              <div className="space-y-3 pt-2">
                {[
                  { label: 'Instant pickup', desc: 'Sahaayata AI answers incoming calls on the first ring, handling 100+ channels.' },
                  { label: 'Natural conversation', desc: 'Speaks with citizen empathy, no rigid keypad dial tone choices.' },
                  { label: 'Automatic ticket creation', desc: 'Creates tickets, category, location, and severity in database.' },
                  { label: 'Real-time routing', desc: 'Forwards critical escalations directly back to support teams.' },
                  { label: 'Multilingual Support', desc: 'Understands mixed regional languages (Hindi, English, Marathi) instantly.' },
                  { label: 'Live analytics & dashboard', desc: 'Supervisors audit conversations, hotspots, and SLA metrics.' }
                ].map((item, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-1.5 shrink-0" />
                    <div>
                      <strong className="text-slate-200 block mb-0.5">{item.label}</strong>
                      <p className="text-slate-450 text-[10px]">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: THE JOURNEY (Timeline) */}
        <section id="journey" className="space-y-6">
          <div className="text-center space-y-2">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-indigo-600">
              Interactive Storyboard
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-slate-100 uppercase tracking-wider">
              The Citizen Call Journey
            </h2>
          </div>

          <div className="clay-card p-6 md:p-8 bg-[#faf8f0]/40 overflow-hidden">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6 relative">
              {[
                { step: '1', title: 'Citizen calls', desc: 'Citizen dials extension 900. Phone rings.' },
                { step: '2', title: 'Asterisk PBX', desc: 'Receives SIP call and bridges audio channel.' },
                { step: '3', title: 'Whisper STT', desc: 'Audio streams to Whisper session UDP port.' },
                { step: '4', title: 'Speech to Text', desc: 'Speech becomes text with dialect translation.' },
                { step: '5', title: 'Intent Engine', desc: 'Conversation engine analyzes complaint category.' },
                { step: '6', title: 'RAG Lookup', desc: 'Vector queries scan Qdrant documents for rules.' },
                { step: '7', title: 'Qwen LLM', desc: 'Model generates natural 2-sentence response.' },
                { step: '8', title: 'Piper TTS', desc: 'Converts reply text to Hindi/MR/EN voice WAV.' },
                { step: '9', title: 'Citizen Hears', desc: 'WAV is played back directly over the call bridge.' },
                { step: '10', title: 'Ticket Generated', desc: 'Complaint is stored in MongoDB database.' }
              ].map((timeline) => (
                <div key={timeline.step} className="clay-card p-4 space-y-2 border-slate-700/10 relative hover:bg-[#faf8f0]">
                  <div className="absolute top-3 right-3 w-5 h-5 rounded bg-slate-950/40 border border-slate-800 flex items-center justify-center text-[9px] font-bold text-slate-400">
                    {timeline.step}
                  </div>
                  <span className="text-[8px] font-black text-indigo-600 uppercase tracking-wider">Step {timeline.step}</span>
                  <h4 className="text-xs font-bold text-slate-200">{timeline.title}</h4>
                  <p className="text-slate-450 text-[10px] leading-normal">{timeline.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 4: SYSTEM ARCHITECTURE */}
        <section id="architecture" className="space-y-6">
          <div className="text-center space-y-2">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-amber-500">
              Interactive System Map
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-slate-100 uppercase tracking-wider">
              Container System Architecture
            </h2>
            <p className="text-slate-450 text-[10px] uppercase font-bold tracking-wider">Hover over any card to inspect Docker ports, latency metrics, and protocols</p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {archCards.map((card) => (
              <div 
                key={card.id}
                onMouseEnter={() => setHoveredArchCard(card.id)}
                onMouseLeave={() => setHoveredArchCard(null)}
                className={`clay-card p-4 transition-all duration-300 cursor-help relative ${
                  hoveredArchCard === card.id 
                    ? 'border-indigo-500/40 bg-indigo-500/5 shadow-indigo-500/10 scale-[1.03]' 
                    : 'border-slate-700/10 bg-[#faf8f0]/40'
                }`}
              >
                <div className="space-y-2">
                  <span className="text-[8px] font-extrabold text-slate-400 uppercase tracking-wider block">{card.tech}</span>
                  <h4 className="text-xs font-black text-slate-200">{card.name}</h4>
                  <div className="space-y-1.5 pt-2 text-[9px] border-t border-slate-700/10 font-mono text-slate-450">
                    <div>
                      <span className="text-slate-500 font-bold block uppercase text-[8px]">Docker Port</span>
                      <span>{card.port}</span>
                    </div>
                    {hoveredArchCard === card.id && (
                      <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="space-y-1.5 pt-1.5 border-t border-slate-700/5"
                      >
                        <div>
                          <span className="text-slate-500 font-bold block uppercase text-[8px]">Status</span>
                          <span className="text-emerald-700 font-bold">{card.status}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 font-bold block uppercase text-[8px]">Avg Latency</span>
                          <span>{card.latency}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 font-bold block uppercase text-[8px]">Purpose</span>
                          <span className="font-sans leading-normal block text-slate-300">{card.purpose}</span>
                        </div>
                      </motion.div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 5: HOW AI THINKS */}
        <section className="space-y-6">
          <div className="text-center space-y-2">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-purple-600">
              Cognitive Flow
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-slate-100 uppercase tracking-wider">
              How the AI thinks
            </h2>
          </div>

          <div className="clay-card p-6 md:p-8 bg-[#faf8f0]/40">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              {[
                { node: 'Language Classification', time: '18ms', desc: 'Identifies regional dialect (Hindi, Marathi, English).' },
                { node: 'Intent Parsing', time: '42ms', desc: 'Identifies core grievance (e.g. water leakage).' },
                { node: 'State Tracking', time: '90ms', desc: 'Maintains context across last 10 dialog turns.' },
                { node: 'RAG Doc Search', time: '140ms', desc: 'Fetches grounded PDF scheme parameters.' },
                { node: 'Safety Filter', time: '210ms', desc: 'Checks response against civic guidelines.' }
              ].map((step, idx) => (
                <div key={idx} className="clay-card p-4 text-center space-y-2 border-slate-700/10 hover:bg-[#faf8f0]">
                  <div className="mx-auto w-8 h-8 rounded-xl bg-slate-950/50 border border-slate-800 flex items-center justify-center font-mono text-[10px] font-black text-slate-350">
                    {step.time}
                  </div>
                  <h4 className="text-xs font-bold text-slate-200">{step.node}</h4>
                  <p className="text-slate-450 text-[10px] leading-normal">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 6: MULTILINGUAL EXPERIENCE */}
        <section className="space-y-6">
          <div className="text-center space-y-2">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-indigo-600">
              Interactive Translation
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-slate-100 uppercase tracking-wider">
              Multilingual Experience
            </h2>
            <p className="text-slate-450 text-[10px] uppercase font-bold tracking-wider">Click any language card to swap conversations</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {(['en', 'hi', 'mr'] as const).map((lang) => (
              <button 
                key={lang}
                onClick={() => setSelectedLang(lang)}
                className={`clay-card p-6 text-left transition-all duration-300 relative ${
                  selectedLang === lang 
                    ? 'border-indigo-500/40 bg-indigo-500/5 shadow-indigo-500/5 scale-[1.02]' 
                    : 'border-slate-700/10 bg-[#faf8f0]/40'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <span className="text-3xl">{conversations[lang].flag}</span>
                    <span className="clay-badge px-2 py-0.5 text-[8px] font-extrabold uppercase">{conversations[lang].langChip}</span>
                  </div>
                  
                  <div className="space-y-3 text-xs">
                    <div className="p-3 bg-[#faf8f0]/90 rounded-xl border border-slate-700/5 space-y-1">
                      <span className="text-[8px] font-black text-indigo-600 uppercase tracking-wider block">Citizen speaks</span>
                      <p className="text-slate-350 leading-relaxed truncate">"{conversations[lang].caller}"</p>
                    </div>
                    <div className="p-3 bg-[#faf8f0]/90 rounded-xl border border-slate-700/5 space-y-1">
                      <span className="text-[8px] font-black text-emerald-700 uppercase tracking-wider block">AI voice response</span>
                      <p className="text-slate-300 leading-relaxed truncate">"{conversations[lang].response}"</p>
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* SECTION 7: LIVE CALL DEMO */}
        <section id="simulator" className="space-y-6">
          <div className="text-center space-y-2">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-emerald-600">
              Interactive Simulator
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-slate-100 uppercase tracking-wider">
              Live call Simulator
            </h2>
          </div>

          <div className="clay-card p-8 md:p-12 relative overflow-hidden bg-[#faf8f0]/40">
            <div className="max-w-xl mx-auto text-center space-y-6">
              {demoState === 'idle' && (
                <div className="space-y-4">
                  <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/20 mx-auto flex items-center justify-center animate-pulse">
                    <Phone className="w-6 h-6 text-emerald-600" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-100 uppercase tracking-wider">Start Call Simulation</h3>
                    <p className="text-slate-450 text-xs mt-1.5 leading-normal max-w-sm mx-auto">
                      Test the pipeline loop: Ringing &rarr; Citizen speech translation &rarr; LLM thinking &rarr; response audio formulation &rarr; Ticket registered.
                    </p>
                  </div>
                  <button 
                    onClick={startDemoCall}
                    className="clay-btn clay-btn-emerald px-8 py-3.5 text-xs mx-auto flex items-center gap-2"
                  >
                    <span>Start Demo</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {demoState !== 'idle' && (
                <div className="space-y-6 text-left">
                  <div className="flex justify-between items-center border-b border-slate-700/10 pb-4">
                    <div className="flex items-center gap-3">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-ping" />
                      <span className="text-xs font-bold text-slate-200 capitalize font-mono">Status: {demoState}</span>
                    </div>
                  </div>

                  <div className="space-y-4 font-mono text-xs">
                    <div className="bg-[#faf8f0] p-4 rounded-xl border border-slate-700/15 space-y-1.5">
                      <span className="text-[9px] text-slate-500 uppercase tracking-wider block font-sans">Citizen speaks (STT)</span>
                      <p className="text-slate-200 italic">
                        {demoTranscript || 'Ringing phone, waiting to connect...'}
                      </p>
                    </div>

                    <div className="bg-[#faf8f0] p-4 rounded-xl border border-slate-700/15 space-y-1.5">
                      <span className="text-[9px] text-slate-500 uppercase tracking-wider block font-sans">AI response (TTS)</span>
                      <p className="text-slate-200 italic">
                        {demoResponse || 'Generating response voice packet...'}
                      </p>
                    </div>

                    {demoTicket && (
                      <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-emerald-500/10 p-4 rounded-xl border border-emerald-500/25 space-y-2 text-[11px]"
                      >
                        <span className="text-[9px] text-emerald-700 uppercase tracking-wider font-sans block">Grievance Ticket Generated</span>
                        <div className="grid grid-cols-2 gap-2 text-slate-250 font-sans">
                          <div><span className="font-bold">Ticket ID:</span> {demoTicket.id}</div>
                          <div><span className="font-bold">Category:</span> {demoTicket.category}</div>
                          <div><span className="font-bold">Priority:</span> {demoTicket.priority}</div>
                          <div><span className="font-bold">Status:</span> {demoTicket.status}</div>
                        </div>
                      </motion.div>
                    )}
                  </div>

                  {demoState === 'done' && (
                    <button 
                      onClick={() => setDemoState('idle')}
                      className="clay-btn px-6 py-2.5 text-xs flex items-center gap-2 mx-auto"
                    >
                      <RotateCw className="w-3.5 h-3.5 text-slate-500" />
                      <span>Reset Simulator</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* SECTION 8: KNOWLEDGE ENGINE */}
        <section className="space-y-6">
          <div className="text-center space-y-2">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-indigo-600">
              Information Grounding
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-slate-100 uppercase tracking-wider">
              Knowledge Engine (RAG)
            </h2>
          </div>

          <div className="clay-card p-6 md:p-8 bg-[#faf8f0]/40 space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
              {[
                { label: '1. Government Documents', desc: 'Official administrative PDFs loaded.' },
                { label: '2. Embedding', desc: 'Converts rules to vector coordinates.' },
                { label: '3. Qdrant Search', desc: 'Conducts semantic checks for match terms.' },
                { label: '4. Semantic Search', desc: 'Validates similarities and percentages.' },
                { label: '5. Context Injection', desc: 'Injects rules directly into Ollama prompt.' },
                { label: '6. Grounded Answer', desc: 'Prevents hallucinations.' }
              ].map((step, idx) => (
                <div key={idx} className="clay-card p-4 text-center space-y-2 border-slate-700/10 hover:bg-[#faf8f0]">
                  <span className="text-[9px] font-bold text-slate-400 block">{step.label}</span>
                  <p className="text-slate-450 text-[10px] leading-normal">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 9: COMMAND CENTER */}
        <section className="space-y-6">
          <div className="text-center space-y-2">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-amber-500">
              Supervisor Panel
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-slate-100 uppercase tracking-wider">
              Command Center Dashboard
            </h2>
            <p className="text-slate-450 text-[10px] uppercase font-bold tracking-wider">Hover over tabs to reveal supervisor console modules</p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            {['Overview', 'Live Calls', 'GIS Hotspots', 'Ticket Center', 'Analytics', 'System Health'].map((tab) => (
              <button
                key={tab}
                onMouseEnter={() => setHoveredCommandTab(tab)}
                className={`clay-card p-4 text-center transition-all duration-350 cursor-pointer ${
                  hoveredCommandTab === tab 
                    ? 'border-indigo-500/40 bg-indigo-500/5 shadow-indigo-500/5 scale-[1.02]' 
                    : 'border-slate-700/10 bg-[#faf8f0]/40'
                }`}
              >
                <span className="text-xs font-black text-slate-200 uppercase block">{tab}</span>
              </button>
            ))}
          </div>

          <div className="clay-card p-6 border-slate-700/10 bg-[#faf8f0]/40 min-h-[140px] flex items-center justify-center text-center">
            {hoveredCommandTab === 'Overview' && <p className="text-xs text-slate-400 max-w-lg leading-relaxed"><strong>Overview Module:</strong> Consolidated supervisor panel containing dynamic daily counters (total calls, average resolution times), category counts, and live recent citizen activities.</p>}
            {hoveredCommandTab === 'Live Calls' && <p className="text-xs text-slate-400 max-w-lg leading-relaxed"><strong>Live Calls Module:</strong> Telemetry cockpit monitoring active Asterisk SIP streams. Allows silent Snooping, supervisor whispering, or immediate taker call overrides.</p>}
            {hoveredCommandTab === 'GIS Hotspots' && <p className="text-xs text-slate-400 max-w-lg leading-relaxed"><strong>GIS Hotspots Module:</strong> Mapping coordinates extracted from citizen description text onto a spatial visual layout to identify neighborhood water and road incidents.</p>}
            {hoveredCommandTab === 'Ticket Center' && <p className="text-xs text-slate-400 max-w-lg leading-relaxed"><strong>Ticket Center Module:</strong> Fully searchable database of generated ticket codes (GRV-YYYY-NNNN) with priority tags, status updates, and history records.</p>}
            {hoveredCommandTab === 'Analytics' && <p className="text-xs text-slate-400 max-w-lg leading-relaxed"><strong>Analytics Module:</strong> Real-time charts mapping weekly call trends, escalation rates, sentiment splits, and language distributions.</p>}
            {hoveredCommandTab === 'System Health' && <p className="text-xs text-slate-400 max-w-lg leading-relaxed"><strong>System Health Module:</strong> Real-time CPU, RAM, and GPU/VRAM telemetry showing load splits across Ollama, Faster-Whisper, and Asterisk services.</p>}
          </div>
        </section>

        {/* SECTION 10: AI FEATURES */}
        <section className="space-y-6">
          <div className="text-center space-y-2">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-indigo-600">
              Features
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-slate-100 uppercase tracking-wider">
              Core Platform Features
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { title: 'Multilingual AI', desc: 'Handles English, Hindi, and Marathi inputs.' },
              { title: 'Real-time Transcription', desc: 'Transforms spoken linear PCM audio to text using CUDA-accelerated Whisper.' },
              { title: 'Human Escalation', desc: 'Identifies low confidence or keyword overrides to route callers directly.' },
              { title: 'Cross-call Memory', desc: 'Keeps context details (such as names and locations) across recent turns.' },
              { title: 'Duplicate Complaint detection', desc: 'Checks vector similarities in Qdrant to flag duplicate neighborhood issues.' },
              { title: 'Priority Engine', desc: 'Flags critical sewer overflows or power failures as high severity.' },
              { title: 'Live Monitoring', desc: 'Enables supervisors to track active voice streams.' },
              { title: 'Supervisor Whisper', desc: 'Coaches active calling agents without the citizen hearing.' },
              { title: 'Outbound Campaigns', desc: 'Automates callback updates on ticket statuses to citizens.' },
              { title: 'Safety Filter', desc: 'Filters offensive queries or hallucination requests.' },
              { title: 'Knowledge Base', desc: 'Grounds dialogs against municipal PDF circulars.' },
              { title: 'Ticket Tracking', desc: 'Submits grievance codes directly to departmental divisions.' },
              { title: 'Department Recommendation', desc: 'Assigns categories to PWD, Jal Board, Sanitation, or Health.' },
              { title: 'SLA Analytics', desc: 'Monitors ticket resolution timelines.' },
              { title: 'CSAT Analytics', desc: 'Evaluates call sentiment splits.' }
            ].map((feat) => (
              <div 
                key={feat.title}
                className="clay-card p-6 space-y-2 bg-[#faf8f0]/40 border-slate-700/10 hover:bg-[#faf8f0]"
              >
                <h4 className="text-xs font-black text-slate-200 uppercase tracking-wider">{feat.title}</h4>
                <p className="text-slate-450 text-[10px] leading-normal">{feat.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 11: TECHNOLOGY STACK */}
        <section className="space-y-6">
          <div className="text-center space-y-2">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-purple-600">
              Technology Stack
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-slate-100 uppercase tracking-wider">
              Platform Integration Stack
            </h2>
            <p className="text-slate-450 text-[10px] uppercase font-bold tracking-wider">Orbiting modules surrounding the central calling platform</p>
          </div>

          <div className="clay-card p-8 bg-[#faf8f0]/40 flex flex-wrap justify-center gap-3">
            {['Asterisk', 'PJSIP', 'ARI', 'Docker', 'Node.js', 'MongoDB', 'Qdrant', 'Whisper', 'Qwen', 'Piper', 'Next.js', 'Socket.IO', 'Prometheus', 'Grafana'].map((tech) => (
              <span 
                key={tech}
                className="clay-badge px-4 py-2 text-xs font-black uppercase text-slate-350 hover:bg-[#f4efe2]"
              >
                {tech}
              </span>
            ))}
          </div>
        </section>

        {/* SECTION 12: PERFORMANCE */}
        <section className="space-y-6">
          <div className="text-center space-y-2">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-emerald-600">
              Benchmarking
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-slate-100 uppercase tracking-wider">
              Performance telemetry
            </h2>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {[
              { val: '240ms', label: 'Average STT Latency' },
              { val: '98.2%', label: 'Intent Accuracy' },
              { val: '45s', label: 'Avg Call Duration' },
              { val: '45%', label: 'GPU VRAM Load' },
              { val: '12GB', label: 'Memory Footprint' },
              { val: '42ms', label: 'RAG Retrieval Time' },
              { val: '1.2s', label: 'Ticket Logging Time' },
              { val: '3+', label: 'Languages Supported' }
            ].map((perf, idx) => (
              <div key={idx} className="clay-card p-6 text-center space-y-1 bg-[#faf8f0]/40 border-slate-700/10">
                <h3 className="text-2xl font-black text-slate-100">{perf.val}</h3>
                <span className="text-[9px] font-extrabold text-slate-500 uppercase tracking-wider block">{perf.label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 13: WHY THIS IS DIFFERENT */}
        <section className="space-y-6">
          <div className="text-center space-y-2">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-amber-500">
              Helpline Comparison
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-slate-100 uppercase tracking-wider">
              Why this is different
            </h2>
          </div>

          <div className="clay-card p-6 md:p-8 bg-[#faf8f0]/40 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[600px]">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase tracking-wider text-[9px]">
                  <th className="pb-3">Feature</th>
                  <th className="pb-3">Traditional IVR / Helpline</th>
                  <th className="pb-3 text-emerald-700 font-black">Our AI Platform</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-850">
                {[
                  { feat: 'Conversation Style', ivr: 'Rigid keypad menus ("Press 1 for water")', ai: 'Natural spoken dialogue' },
                  { feat: 'Citizen Understanding', ivr: 'Requires operator manual routing', ai: 'Automatic intent and dialect classification' },
                  { feat: 'Knowledge Lookup', ivr: 'Operator flips through papers manually', ai: 'Semantic vectors (RAG) search municipal documents' },
                  { feat: 'Ticket Filing', ivr: 'Operator writes logs slowly after call', ai: 'Instantly filed in MongoDB Atlas queue' },
                  { feat: 'Supervisor Tools', ivr: 'None or post-call recordings', ai: 'Real-time Snoop, Whisper, and Takeover dashboard' },
                  { feat: 'Analytics Feed', ivr: 'Manual weekly summaries', ai: 'Live hotspot charts and category maps' }
                ].map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-900/30 transition-colors">
                    <td className="py-3.5 font-bold text-slate-200">{row.feat}</td>
                    <td className="py-3.5 text-slate-450">{row.ivr}</td>
                    <td className="py-3.5 text-emerald-700 font-bold">{row.ai}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* SECTION 14: PROJECT TIMELINE */}
        <section className="space-y-6">
          <div className="text-center space-y-2">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-indigo-600">
              Roadmap
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-slate-100 uppercase tracking-wider">
              Project Timeline
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {[
              { layer: 'Layer 1: Telephony Bridge', desc: 'Established asterisk connection, PJSIP routes, and ARI ExternalMedia channels.' },
              { layer: 'Layer 2: AI Intelligence', desc: 'Integrated Whisper STT, Qwen LLM conversation routing, Qdrant vectors, and Piper TTS.' },
              { layer: 'Layer 3: Command Center', desc: 'Designed next-gen supervisor console monitoring active streams and SLA statistics.' },
              { layer: 'Layer 4: Production Ready', desc: 'Configured Docker-compose quantizations, CUDA caches, and live alerts.' }
            ].map((timeline, idx) => (
              <div key={idx} className="clay-card p-5 space-y-2 bg-[#faf8f0]/40 border-slate-700/10">
                <span className="text-[8px] font-extrabold text-indigo-600 tracking-wider block">STAGE {idx + 1}</span>
                <h4 className="text-xs font-black text-slate-200 uppercase tracking-wider">{timeline.layer}</h4>
                <p className="text-slate-450 text-[10px] leading-normal">{timeline.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 15: FINAL CTA */}
        <section className="clay-card-amber p-8 md:p-12 border-amber-500/30 text-center space-y-6">
          <div className="max-w-xl mx-auto space-y-4">
            <span className="clay-badge px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-widest inline-block text-amber-700">
              Evaluator Access
            </span>
            <h2 className="text-3xl font-black text-slate-100 uppercase tracking-wider">
              Every Citizen Deserves To Be Heard.
            </h2>
            <p className="text-amber-800/80 text-xs leading-normal">
              Log in to the supervisor command center to view live call logs, check active channels, inspect GIS hotspots, and audit filed citizen tickets.
            </p>
          </div>

          <div className="bg-[#faf8f0]/95 p-5 rounded-2xl border border-amber-500/20 font-mono text-xs max-w-sm mx-auto space-y-2 text-left">
            <div className="flex justify-between">
              <span className="text-slate-500 font-bold">Username:</span>
              <span className="text-slate-200 font-black">admin</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-bold">Password:</span>
              <span className="text-slate-200 font-black">passwordSecure123</span>
            </div>
            <div className="flex justify-between border-t border-slate-700/10 pt-2 text-[11px]">
              <span className="text-slate-550 font-bold">Access Role:</span>
              <span className="text-emerald-700 font-bold">SUPER_ADMIN</span>
            </div>
          </div>

          <div className="flex justify-center gap-4 pt-2">
            <Link 
              href={isLoggedIn ? "/dashboard" : "/login"} 
              className="clay-btn px-8 py-3.5 text-xs flex items-center gap-2.5"
            >
              <span>Launch Live Ops Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
            </Link>
          </div>
        </section>

        {/* Footer */}
        <footer className="text-center pb-8 pt-4">
          <p className="text-[10px] text-slate-500 font-extrabold uppercase tracking-widest">
            Sahaayata AI • Developed for Municipal helpline Automation • 2026
          </p>
        </footer>

      </div>
    </div>
  );
}
