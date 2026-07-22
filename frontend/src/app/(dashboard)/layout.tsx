'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  LayoutDashboard, 
  Mic, 
  MessageSquare, 
  Database, 
  GitBranch, 
  Brain, 
  BarChart3, 
  Settings, 
  Menu, 
  X, 
  Radio, 
  Activity,
  Network,
  Cpu,
  Zap,
  CalendarDays
} from 'lucide-react';

interface SidebarItem {
  name: string;
  href: string;
  icon: React.ComponentType<any>;
}

const sidebarItems: SidebarItem[] = [
  { name: 'Dashboard',    href: '/dashboard',    icon: LayoutDashboard },
  { name: 'Voice Agents', href: '/agents',        icon: Mic },
  { name: 'Conversations',href: '/conversations', icon: MessageSquare },
  { name: 'Orchestrator', href: '/orchestration', icon: Network },
  { name: 'Multi-Agent',  href: '/multi-agent',   icon: Cpu },
  { name: 'Tools',        href: '/tools',         icon: Zap },
  { name: 'Bookings',     href: '/bookings',      icon: CalendarDays },
  { name: 'Knowledge Base',href: '/knowledge',    icon: Database },
  { name: 'Workflows',    href: '/workflows',     icon: GitBranch },
  { name: 'Memory',       href: '/memory',        icon: Brain },
  { name: 'Analytics',    href: '/analytics',     icon: BarChart3 },
  { name: 'Settings',     href: '/settings',      icon: Settings },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [backendStatus, setBackendStatus] = useState<'online' | 'offline' | 'checking'>('checking');

  useEffect(() => {
    const checkHealth = async () => {
      try {
        const res = await fetch('http://localhost:5000/health');
        if (res.ok) {
          setBackendStatus('online');
        } else {
          setBackendStatus('offline');
        }
      } catch {
        setBackendStatus('offline');
      }
    };
    checkHealth();
    const interval = setInterval(checkHealth, 10000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex min-h-screen bg-background text-foreground font-sans">
      {/* Sidebar - Desktop */}
      <aside className="hidden md:flex flex-col w-64 bg-sidebar border-r border-card-border p-5 z-20 shrink-0">
        <div className="flex items-center gap-3 mb-8 px-2">
          <div className="w-8 h-8 rounded-lg grad-primary flex items-center justify-center glow-active">
            <Radio className="w-5 h-5 text-white animate-pulse" />
          </div>
          <div>
            <span className="font-bold text-lg tracking-wider bg-gradient-to-r from-white via-zinc-200 to-zinc-400 bg-clip-text text-transparent">VOCALIST AI</span>
            <div className="text-[10px] text-zinc-500 font-mono tracking-widest uppercase">Console v1.0</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5">
          {sidebarItems.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link key={item.href} href={item.href} className="block group">
                <div className={`relative flex items-center gap-3 px-3.5 py-3 rounded-xl transition-all duration-300 ${
                  active 
                    ? 'text-white font-medium bg-zinc-900/80 border border-white/10' 
                    : 'text-zinc-400 hover:text-zinc-150 hover:bg-zinc-900/30'
                }`}>
                  {active && (
                    <motion.div 
                      layoutId="sidebar-active-pill"
                      className="absolute left-0 w-1 h-6 rounded-r grad-primary"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    />
                  )}
                  <item.icon className={`w-5 h-5 transition-transform duration-300 group-hover:scale-105 ${active ? 'text-primary' : 'text-zinc-400'}`} />
                  <span className="text-sm">{item.name}</span>
                </div>
              </Link>
            );
          })}
        </nav>

        {/* Backend Status Tracker */}
        <div className="mt-auto pt-4 border-t border-card-border">
          <div className="flex items-center justify-between px-2 text-xs">
            <div className="flex items-center gap-2 text-zinc-400">
              <Activity className="w-3.5 h-3.5" />
              <span>Core Service:</span>
            </div>
            <div className="flex items-center gap-1.5 font-medium">
              <span className={`w-2 h-2 rounded-full ${
                backendStatus === 'online' ? 'bg-teal-400 animate-pulse' :
                backendStatus === 'offline' ? 'bg-red-400' : 'bg-yellow-400'
              }`} />
              <span className={
                backendStatus === 'online' ? 'text-teal-400' :
                backendStatus === 'offline' ? 'text-red-400' : 'text-yellow-400'
              }>
                {backendStatus === 'online' ? 'Online' :
                 backendStatus === 'offline' ? 'Offline' : 'Connecting'}
              </span>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Header Nav */}
      <div className="flex md:hidden fixed top-0 left-0 w-full h-16 bg-sidebar/90 border-b border-card-border items-center justify-between px-5 z-30 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded grad-primary flex items-center justify-center">
            <Radio className="w-4 h-4 text-white" />
          </div>
          <span className="font-bold text-sm tracking-wider">VOCALIST</span>
        </div>
        <button 
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-1 rounded bg-zinc-900 border border-card-border text-zinc-400 hover:text-white"
        >
          {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Mobile Drawer menu */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.5 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="md:hidden fixed inset-0 bg-black z-40"
            />
            <motion.div 
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
              className="md:hidden fixed top-0 left-0 h-full w-64 bg-sidebar border-r border-card-border p-5 z-50 flex flex-col"
            >
              <div className="flex items-center justify-between mb-8">
                <span className="font-bold text-lg tracking-wider">VOCALIST AI</span>
                <button 
                  onClick={() => setMobileOpen(false)}
                  className="p-1 rounded bg-zinc-900 border border-card-border text-zinc-400"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="flex-1 space-y-2">
                {sidebarItems.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(item.href + '/');
                  return (
                    <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} className="block">
                      <div className={`flex items-center gap-3 px-3 py-2.5 rounded-xl ${
                        active 
                          ? 'text-white bg-zinc-900 border border-white/10' 
                          : 'text-zinc-400'
                      }`}>
                        <item.icon className="w-5 h-5" />
                        <span className="text-sm">{item.name}</span>
                      </div>
                    </Link>
                  );
                })}
              </nav>

              <div className="mt-auto pt-4 border-t border-card-border text-xs flex justify-between text-zinc-400">
                <span>Status:</span>
                <span className="text-teal-400">Online</span>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Main Page Area */}
      <main className="flex-1 flex flex-col min-w-0 pt-16 md:pt-0 overflow-y-auto h-screen relative z-10">
        {/* Glow Effects */}
        <div className="absolute top-0 right-0 w-[500px] h-[500px] rounded-full bg-primary/5 blur-[120px] pointer-events-none -z-10" />
        <div className="absolute bottom-0 left-0 w-[400px] h-[400px] rounded-full bg-secondary/5 blur-[100px] pointer-events-none -z-10" />

        <div className="p-6 md:p-8 flex-1 max-w-7xl w-full mx-auto">
          {children}
        </div>
      </main>
    </div>
  );
}
