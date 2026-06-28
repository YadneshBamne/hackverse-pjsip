'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Monitor, Ticket, Map, Clock, BarChart3, Settings, ShieldAlert } from 'lucide-react';

export default function CommandPalette() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');

  const actions = [
    { name: 'Go to Dashboard Overview', path: '/dashboard', icon: Monitor, category: 'Navigation' },
    { name: 'Inspect Live Calls', path: '/dashboard/live', icon: ShieldAlert, category: 'Navigation' },
    { name: 'View Grievance Tickets Box', path: '/dashboard/tickets', icon: Ticket, category: 'Navigation' },
    { name: 'Open GIS Hotspots Map', path: '/dashboard/gis', icon: Map, category: 'Navigation' },
    { name: 'Check SLA Countdown Timers', path: '/dashboard/sla', icon: Clock, category: 'Navigation' },
    { name: 'View Analytics & Performance', path: '/dashboard/analytics', icon: BarChart3, category: 'Navigation' },
    { name: 'System Settings', path: '/dashboard?tab=settings', icon: Settings, category: 'Settings' },
  ];

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const filtered = query === '' 
    ? actions 
    : actions.filter((act) => act.name.toLowerCase().includes(query.toLowerCase()));

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-start justify-center pt-24 px-4">
      <div 
        className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative border-b border-slate-800 p-4 flex items-center gap-3">
          <Search className="w-5 h-5 text-slate-500 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or page name..."
            className="flex-1 bg-transparent text-slate-200 outline-none text-sm placeholder:text-slate-655"
            autoFocus
          />
          <span className="text-[10px] bg-slate-800 text-slate-400 font-bold px-1.5 py-0.5 rounded border border-slate-700">ESC</span>
        </div>

        <div className="max-h-72 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="text-xs text-slate-500 p-4 text-center">No commands found matching "{query}"</p>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.name}
                  onClick={() => {
                    router.push(item.path);
                    setIsOpen(false);
                  }}
                  className="w-full text-left p-3 hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors group"
                >
                  <div className="p-2 rounded-lg bg-slate-950/60 border border-slate-850 group-hover:bg-slate-900 text-slate-400 group-hover:text-slate-350 transition-colors">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-200 block">{item.name}</span>
                    <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">{item.category}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
