'use strict';
'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { 
  LayoutDashboard, 
  PhoneCall, 
  Ticket, 
  Map, 
  Clock, 
  BarChart3, 
  Bell, 
  LogOut, 
  User, 
  ShieldAlert, 
  CheckCircle2, 
  AlertTriangle,
  Cpu,
  Activity,
  Database,
  Search,
  Settings,
  ShieldCheck,
  FileCode2
} from 'lucide-react';
import { useSocket } from '@/lib/socket';
import CommandPalette from '@/components/CommandPalette';

interface NotificationItem {
  _id: string;
  title: string;
  message: string;
  priority: 'low' | 'medium' | 'high' | 'emergency';
  category: string;
  createdAt: string;
  readStatus: boolean;
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const socket = useSocket();

  const [user, setUser] = useState<any>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [rightSidebarOpen, setRightSidebarOpen] = useState(true);

  // Authenticate user
  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    const token = localStorage.getItem('accessToken');
    if (!storedUser || !token) {
      router.push('/login');
    } else {
      try {
        setUser(JSON.parse(storedUser));
      } catch (err) {
        router.push('/login');
      }
    }
  }, [router]);

  // Load existing notifications and listen to socket
  useEffect(() => {
    if (!user) return;

    // Load initial notifications from API
    const loadNotifications = async () => {
      try {
        const token = localStorage.getItem('accessToken');
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/auth/notifications`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.success) {
          setNotifications(data.notifications);
          setUnreadCount(data.notifications.filter((n: any) => !n.readStatus).length);
        }
      } catch (err) {
        console.error('Failed to load notifications:', err);
      }
    };

    loadNotifications();

    if (socket) {
      socket.emit('join_notifications', user._id || user.id);

      socket.on('new_notification', (notification: NotificationItem) => {
        setNotifications(prev => [notification, ...prev].slice(0, 50));
        setUnreadCount(prev => prev + 1);
      });

      return () => {
        socket.off('new_notification');
      };
    }
  }, [socket, user]);

  const markAllAsRead = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'}/auth/notifications/read-all`, {
        method: 'PUT',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      setNotifications(prev => prev.map(n => ({ ...n, readStatus: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to read all notifications:', err);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('user');
    router.push('/login');
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400">
        <div className="flex flex-col items-center gap-4">
          <svg className="animate-spin h-8 w-8 text-blue-500" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          <span className="text-sm font-semibold tracking-wider uppercase text-slate-500">Loading Command Center...</span>
        </div>
      </div>
    );
  }

  // Navigation Items by Role
  const navItems = [
    { name: 'Overview', path: '/dashboard', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'DEPARTMENT_MANAGER', 'ANALYST'] },
    { name: 'Live Calls', path: '/dashboard/live', icon: PhoneCall, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'SUPERVISOR_AGENT'] },
    { name: 'Tickets Center', path: '/dashboard/tickets', icon: Ticket, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'DEPARTMENT_MANAGER', 'SUPERVISOR_AGENT', 'AUDITOR'] },
    { name: 'GIS Hotspots', path: '/dashboard/gis', icon: Map, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'ANALYST'] },
    { name: 'SLA Engine', path: '/dashboard/sla', icon: Clock, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'DEPARTMENT_MANAGER'] },
    { name: 'Analytics', path: '/dashboard/analytics', icon: BarChart3, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'DEPARTMENT_MANAGER', 'ANALYST', 'AUDITOR'] },
  ];

  const secondaryItems = [
    { name: 'Simulation Play', path: '/demo', icon: Activity, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'ANALYST', 'AUDITOR'] },
    { name: 'Knowledge Base', path: '/dashboard?tab=kb', icon: Database, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'ANALYST'] },
    { name: 'Outbound Dial', path: '/dashboard?tab=outbound', icon: Activity, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR'] },
    { name: 'Settings', path: '/dashboard?tab=settings', icon: Settings, roles: ['SUPER_ADMIN', 'ADMIN'] },
    { name: 'Audit Logs', path: '/dashboard?tab=audit', icon: ShieldCheck, roles: ['SUPER_ADMIN', 'ADMIN', 'AUDITOR'] }
  ];

  const allowedNav = navItems.filter(item => item.roles.includes(user.role));
  const allowedSec = secondaryItems.filter(item => item.roles.includes(user.role));

  const getPriorityColor = (p: string) => {
    switch(p) {
      case 'emergency': return 'bg-red-500/20 text-red-400 border-red-500/30';
      case 'high': return 'bg-orange-500/20 text-orange-400 border-orange-500/30';
      case 'medium': return 'bg-blue-500/20 text-blue-400 border-blue-500/30';
      default: return 'bg-slate-500/20 text-slate-400 border-slate-500/30';
    }
  };

  const getNotificationIcon = (cat: string) => {
    switch(cat) {
      case 'HUMAN_ESCALATION': return <ShieldAlert className="w-4 h-4 text-red-400" />;
      case 'NEW_COMPLAINT': return <Ticket className="w-4 h-4 text-blue-400" />;
      case 'SLA_BREACH': return <Clock className="w-4 h-4 text-orange-400" />;
      default: return <Bell className="w-4 h-4 text-slate-400" />;
    }
  };

  // Critical items for Right Sidebar
  const criticalNotifications = notifications.filter(n => 
    n.priority === 'emergency' || n.priority === 'high' || n.category === 'HUMAN_ESCALATION'
  ).slice(0, 8);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex overflow-hidden">
      {/* Search Command Palette Shortcut */}
      <CommandPalette />

      {/* Left Sidebar Navigation */}
      <aside className="w-64 bg-slate-900 border-r border-slate-800 flex flex-col shrink-0">
        <div className="p-6 border-b border-slate-800 flex items-center gap-3">
          <div className="bg-blue-600/20 p-2.5 rounded-xl border border-blue-500/20 text-blue-400">
            <ShieldAlert className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <h2 className="text-sm font-black tracking-wider uppercase text-slate-100">Ops Console</h2>
            <span className="text-[9px] text-blue-500 font-extrabold uppercase tracking-widest block">GOVT COMMAND</span>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-6 overflow-y-auto">
          <div className="space-y-1.5">
            <span className="px-3 text-[9px] font-extrabold text-slate-500 uppercase tracking-widest block mb-2">OPERATIONS MENU</span>
            {allowedNav.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.path || (item.path !== '/dashboard' && pathname.startsWith(item.path));
              return (
                <Link
                  key={item.path}
                  href={item.path}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition-all group ${
                    isActive 
                      ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/10' 
                      : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500 group-hover:text-slate-300'}`} />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <span className="px-3 text-[9px] font-extrabold text-slate-500 uppercase tracking-widest block mb-2">SYSTEM UTILITIES</span>
            {allowedSec.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.name}
                  href={item.path}
                  className="flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold text-slate-450 hover:bg-slate-800/50 hover:text-slate-250 transition-all group"
                >
                  <Icon className="w-4 h-4 text-slate-500 group-hover:text-slate-350 shrink-0" />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        {/* User Card */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/40">
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80 mb-3">
            <div className="w-8 h-8 rounded-lg bg-blue-600/10 border border-blue-500/30 text-blue-400 flex items-center justify-center text-xs font-bold">
              {user.username.substring(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-slate-200 truncate">{user.username}</p>
              <p className="text-[9px] font-bold text-blue-500 uppercase tracking-wider truncate">{user.role.replace('_', ' ')}</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-xl text-xs font-semibold text-slate-400 border border-slate-800 hover:bg-red-950/20 hover:text-red-400 hover:border-red-900/30 transition-all active:scale-[0.98]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out Session</span>
          </button>
        </div>
      </aside>

      {/* Center Dynamic Panel */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        {/* Top Header */}
        <header className="h-16 bg-slate-900/40 backdrop-blur-md border-b border-slate-800 px-6 flex items-center justify-between shrink-0 relative z-20">
          <div className="flex items-center gap-4">
            <div>
              <span className="text-[9px] font-extrabold text-slate-500 tracking-wider uppercase">Live Operations Console</span>
              <h1 className="text-sm font-black text-slate-100 tracking-tight capitalize">
                {pathname === '/dashboard' ? 'Overview' : pathname.split('/').slice(2).join(' / ').replace('-', ' ')}
              </h1>
            </div>
            {/* Quick search shortcut notification */}
            <span className="hidden sm:inline-block text-[10px] text-slate-550 border border-slate-800 bg-slate-950/40 px-2 py-1 rounded-lg">
              Press <kbd className="font-mono font-bold text-slate-400">Ctrl + K</kbd> to search console
            </span>
          </div>

          {/* Infrastructure Health Panel */}
          <div className="hidden lg:flex items-center gap-6 text-xs border-r border-slate-800 pr-6 mr-6">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-slate-500 animate-pulse" />
              <div>
                <span className="text-[9px] text-slate-500 font-bold uppercase block leading-none">GPU VRAM</span>
                <span className="font-mono text-slate-300 font-bold leading-none">72% load</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-500" />
              <div>
                <span className="text-[9px] text-slate-500 font-bold uppercase block leading-none">Asterisk PBX</span>
                <span className="font-mono text-emerald-400 font-bold leading-none">Connected</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-500" />
              <div>
                <span className="text-[9px] text-slate-500 font-bold uppercase block leading-none">Model pipeline</span>
                <span className="text-blue-400 font-bold leading-none">Qwen 3B / Whisper</span>
              </div>
            </div>
          </div>

          {/* Alarm Notifications */}
          <div className="flex items-center gap-3">
            <div className="relative">
              <button
                onClick={() => setShowNotifications(!showNotifications)}
                className="relative p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700 transition-all active:scale-95 flex items-center justify-center"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 bg-red-600 text-white text-[10px] font-bold h-5 w-5 rounded-full border border-slate-950 flex items-center justify-center animate-pulse">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-3 w-80 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden z-50">
                  <div className="p-4 border-b border-slate-800 flex justify-between items-center bg-slate-950/40">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">Operations Alerts</h3>
                    {unreadCount > 0 && (
                      <button
                        onClick={markAllAsRead}
                        className="text-[10px] text-blue-500 hover:text-blue-400 font-bold transition-all"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="max-h-96 overflow-y-auto divide-y divide-slate-800">
                    {notifications.length === 0 ? (
                      <div className="p-8 text-center text-slate-500 text-xs flex flex-col items-center gap-2">
                        <CheckCircle2 className="w-8 h-8 text-slate-600" />
                        <span>No pending operations alerts.</span>
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n._id}
                          className={`p-4 hover:bg-slate-800/40 transition-colors flex gap-3 ${
                            !n.readStatus ? 'bg-blue-600/5' : ''
                          }`}
                        >
                          <div className="mt-0.5 shrink-0">
                            {getNotificationIcon(n.category)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex justify-between items-start gap-2 mb-1">
                              <span className="text-xs font-bold text-slate-200 truncate">{n.title}</span>
                              <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold border uppercase shrink-0 ${getPriorityColor(n.priority)}`}>
                                {n.priority}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400 leading-normal">{n.message}</p>
                            <span className="text-[9px] text-slate-600 font-semibold mt-1.5 block">
                              {new Date(n.createdAt).toLocaleTimeString()}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Toggle Right Panel */}
            <button 
              onClick={() => setRightSidebarOpen(!rightSidebarOpen)}
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 transition-colors text-xs font-semibold uppercase tracking-wider"
            >
              Alarms ({criticalNotifications.length})
            </button>
          </div>
        </header>

        {/* Dynamic Content */}
        <main className="flex-1 overflow-y-auto p-6 bg-slate-950 relative z-10">
          {children}
        </main>
      </div>

      {/* Right Sidebar: Critical Alarms Feed */}
      {rightSidebarOpen && (
        <aside className="w-80 bg-slate-900 border-l border-slate-800 flex flex-col shrink-0 z-10 overflow-y-auto">
          <div className="p-5 border-b border-slate-800 bg-slate-950/20 flex justify-between items-center">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-red-500 animate-pulse" />
              <h3 className="text-xs font-extrabold uppercase tracking-widest text-slate-200">Critical Alarms</h3>
            </div>
            <span className="text-[9px] bg-red-950/20 text-red-400 border border-red-900/30 px-2 py-0.5 rounded-md font-bold uppercase tracking-wider animate-pulse">
              Live Feed
            </span>
          </div>

          <div className="p-4 space-y-4">
            {criticalNotifications.length === 0 ? (
              <div className="py-16 text-center text-slate-600 text-xs flex flex-col items-center gap-2">
                <CheckCircle2 className="w-8 h-8 text-slate-700" />
                <span>No high-priority alerts reported.</span>
              </div>
            ) : (
              criticalNotifications.map((n) => (
                <div 
                  key={n._id} 
                  className={`p-4 rounded-xl border flex flex-col gap-2.5 transition-all hover:scale-[1.01] ${
                    n.priority === 'emergency' 
                      ? 'bg-red-500/5 border-red-500/25 animate-pulse-red' 
                      : 'bg-orange-500/5 border-orange-500/25 animate-pulse-amber'
                  }`}
                >
                  <div className="flex justify-between items-start gap-3">
                    <span className="text-xs font-black text-slate-200 leading-snug">{n.title}</span>
                    <span className="text-[8px] bg-slate-950 border border-slate-800 text-slate-400 font-extrabold px-1.5 py-0.5 rounded uppercase">
                      {n.category.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-400">{n.message}</p>
                  <span className="text-[9px] text-slate-600 font-mono font-bold">
                    {new Date(n.createdAt).toLocaleTimeString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
