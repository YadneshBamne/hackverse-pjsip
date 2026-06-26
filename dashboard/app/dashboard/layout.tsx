'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard, PhoneCall, Ticket, Map, Clock, BarChart3,
  Bell, LogOut, ShieldAlert, CheckCircle2, AlertTriangle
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

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const socket = useSocket();

  const [user, setUser] = useState<any>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    const token = localStorage.getItem('accessToken');
    if (!storedUser || !token) {
      router.push('/login');
    } else {
      try { setUser(JSON.parse(storedUser)); }
      catch { router.push('/login'); }
    }
  }, [router]);

  useEffect(() => {
    if (!user) return;
    const token = localStorage.getItem('accessToken');

    fetch(`${API}/auth/notifications`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setNotifications(d.notifications);
          setUnreadCount(d.notifications.filter((n: any) => !n.readStatus).length);
        }
      })
      .catch(() => {});

    if (!socket) return;
    socket.emit('join_notifications', user._id || user.id);
    socket.on('new_notification', (n: NotificationItem) => {
      setNotifications(prev => [n, ...prev].slice(0, 50));
      setUnreadCount(prev => prev + 1);
    });
    return () => { socket.off('new_notification'); };
  }, [socket, user]);

  const markAllAsRead = async () => {
    const token = localStorage.getItem('accessToken');
    await fetch(`${API}/auth/notifications/read-all`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    }).catch(() => {});
    setNotifications(prev => prev.map(n => ({ ...n, readStatus: true })));
    setUnreadCount(0);
  };

  const handleLogout = () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('user');
    router.push('/login');
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-500 text-sm">
        Loading...
      </div>
    );
  }

  const navItems = [
    { name: 'Overview', path: '/dashboard', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'DEPARTMENT_MANAGER', 'ANALYST'] },
    { name: 'Live Calls', path: '/dashboard/live', icon: PhoneCall, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'SUPERVISOR_AGENT'] },
    { name: 'Tickets', path: '/dashboard/tickets', icon: Ticket, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'DEPARTMENT_MANAGER', 'SUPERVISOR_AGENT', 'AUDITOR'] },
    { name: 'GIS', path: '/dashboard/gis', icon: Map, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'ANALYST'] },
    { name: 'SLA', path: '/dashboard/sla', icon: Clock, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'DEPARTMENT_MANAGER'] },
    { name: 'Analytics', path: '/dashboard/analytics', icon: BarChart3, roles: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'DEPARTMENT_MANAGER', 'ANALYST', 'AUDITOR'] },
  ];

  const allowedNav = navItems.filter(item => item.roles.includes(user.role));

  const priorityColor = (p: string) => {
    if (p === 'emergency') return 'text-red-400';
    if (p === 'high') return 'text-orange-400';
    return 'text-slate-400';
  };

  const notifIcon = (cat: string) => {
    if (cat === 'HUMAN_ESCALATION') return <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />;
    if (cat === 'SLA_BREACH') return <AlertTriangle className="w-4 h-4 text-orange-400 shrink-0" />;
    if (cat === 'NEW_COMPLAINT') return <Ticket className="w-4 h-4 text-blue-400 shrink-0" />;
    return <Bell className="w-4 h-4 text-slate-400 shrink-0" />;
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex overflow-hidden">
      <CommandPalette />

      {/* Sidebar */}
      <aside className="w-56 bg-slate-900 border-r border-slate-800 flex flex-col shrink-0">
        {/* Brand */}
        <div className="p-5 border-b border-slate-800">
          <h2 className="text-sm font-bold text-slate-100">Grievance Console</h2>
          <p className="text-xs text-slate-500 mt-0.5">Govt. Helpline Platform</p>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {allowedNav.map(item => {
            const Icon = item.icon;
            const isActive = pathname === item.path || (item.path !== '/dashboard' && pathname.startsWith(item.path));
            return (
              <Link
                key={item.path}
                href={item.path}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.name}
              </Link>
            );
          })}
        </nav>

        {/* User */}
        <div className="p-3 border-t border-slate-800 space-y-2">
          <div className="flex items-center gap-2 px-2 py-1.5">
            <div className="w-7 h-7 rounded-md bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-[11px] font-bold text-blue-400">
              {user.username.substring(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-200 truncate">{user.username}</p>
              <p className="text-[10px] text-slate-500 truncate">{user.role.replace(/_/g, ' ')}</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-red-400 hover:bg-red-950/20 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Header */}
        <header className="h-14 bg-slate-900/60 border-b border-slate-800 px-6 flex items-center justify-between shrink-0">
          <div>
            <h1 className="text-sm font-semibold text-slate-200 capitalize">
              {pathname === '/dashboard' ? 'Overview' : pathname.split('/').slice(2).join(' › ').replace(/-/g, ' ')}
            </h1>
          </div>

          {/* Notifications */}
          <div className="relative">
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative p-2 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] font-bold h-4 w-4 rounded-full flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-72 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-slate-800 flex justify-between items-center">
                  <span className="text-xs font-semibold text-slate-300">Alerts</span>
                  {unreadCount > 0 && (
                    <button onClick={markAllAsRead} className="text-[11px] text-blue-400 hover:text-blue-300">
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center flex flex-col items-center gap-2">
                      <CheckCircle2 className="w-7 h-7 text-slate-700" />
                      <span className="text-xs text-slate-600">No alerts</span>
                    </div>
                  ) : (
                    notifications.map(n => (
                      <div
                        key={n._id}
                        className={`px-4 py-3 flex gap-3 border-b border-slate-800/60 hover:bg-slate-800/30 transition-colors ${!n.readStatus ? 'bg-blue-600/5' : ''}`}
                      >
                        {notifIcon(n.category)}
                        <div className="min-w-0">
                          <p className={`text-xs font-semibold ${priorityColor(n.priority)}`}>{n.title}</p>
                          <p className="text-[11px] text-slate-400 leading-relaxed mt-0.5">{n.message}</p>
                          <p className="text-[10px] text-slate-600 mt-1">{new Date(n.createdAt).toLocaleTimeString()}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-y-auto p-6 bg-slate-950">
          {children}
        </main>
      </div>
    </div>
  );
}
