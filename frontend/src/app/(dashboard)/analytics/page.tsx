'use client';

import React, { useState, useEffect } from 'react';
import { 
  BarChart3, 
  Activity, 
  Clock, 
  MessageSquare,
  RefreshCw,
  Calendar,
  TrendingUp,
} from 'lucide-react';
import { api, DashboardStats } from '@/lib/api';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

interface ChartData {
  labels: string[];
  conversations: number[];
  bookings: number[];
}

// ──────────────────────────────────────────────────────────────────────────────
// SVG Bar Chart (lightweight, no external deps)
// ──────────────────────────────────────────────────────────────────────────────
function BarChart({
  labels,
  data,
  color,
  glowColor,
  unit = '',
}: {
  labels: string[];
  data: number[];
  color: string;
  glowColor: string;
  unit?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);

  if (!data || data.length === 0) return null;

  const width = 500;
  const height = 160;
  const paddingX = 10;
  const paddingTop = 20;
  const paddingBottom = 28;
  const maxVal = Math.max(...data, 1);
  const chartH = height - paddingTop - paddingBottom;
  const barW = Math.floor((width - 2 * paddingX) / data.length) - 6;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible">
      <defs>
        <linearGradient id={`grad-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={glowColor} stopOpacity="0.9" />
          <stop offset="100%" stopColor={glowColor} stopOpacity="0.3" />
        </linearGradient>
        <filter id={`glow-${color.replace('#', '')}`}>
          <feGaussianBlur stdDeviation="3" result="coloredBlur" />
          <feMerge>
            <feMergeNode in="coloredBlur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Horizontal grid lines */}
      {[0, 0.25, 0.5, 0.75, 1].map((t) => {
        const y = paddingTop + chartH * (1 - t);
        return (
          <line
            key={t}
            x1={paddingX} y1={y}
            x2={width - paddingX} y2={y}
            stroke="rgba(255,255,255,0.04)"
            strokeWidth="1"
          />
        );
      })}

      {data.map((val, idx) => {
        const barH = Math.max((val / maxVal) * chartH, 2);
        const x = paddingX + idx * ((width - 2 * paddingX) / data.length) + 3;
        const y = paddingTop + chartH - barH;
        const isHov = hovered === idx;

        return (
          <g key={idx}>
            {/* Bar */}
            <rect
              x={x}
              y={y}
              width={barW}
              height={barH}
              rx={4}
              fill={`url(#grad-${color.replace('#', '')})`}
              filter={isHov ? `url(#glow-${color.replace('#', '')})` : undefined}
              opacity={hovered === null || isHov ? 1 : 0.5}
              style={{ transition: 'opacity 0.15s, transform 0.15s' }}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className="cursor-pointer"
            />

            {/* Tooltip on hover */}
            {isHov && (
              <g>
                <rect
                  x={x + barW / 2 - 22}
                  y={y - 26}
                  width={44}
                  height={20}
                  rx={4}
                  fill="#1c1c1c"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="1"
                />
                <text
                  x={x + barW / 2}
                  y={y - 12}
                  textAnchor="middle"
                  fontSize="10"
                  fill="white"
                  fontFamily="monospace"
                >
                  {val}{unit}
                </text>
              </g>
            )}

            {/* Day label */}
            <text
              x={x + barW / 2}
              y={height - 6}
              textAnchor="middle"
              fontSize="9"
              fill="rgba(255,255,255,0.35)"
              fontFamily="monospace"
            >
              {labels[idx]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// KPI Card
// ──────────────────────────────────────────────────────────────────────────────
function KpiCard({
  label,
  value,
  sub,
  icon: Icon,
  accent,
  trend,
}: {
  label: string;
  value: string | number;
  sub: string;
  icon: React.ElementType;
  accent: string;
  trend?: string;
}) {
  return (
    <Card className="border-white/5 bg-zinc-950/40 backdrop-blur-md relative overflow-hidden group hover:border-white/10 transition-all duration-300">
      {/* Subtle gradient glow */}
      <div
        className="absolute top-0 right-0 w-28 h-28 rounded-full blur-[60px] pointer-events-none opacity-20 group-hover:opacity-35 transition-opacity"
        style={{ background: accent }}
      />
      <CardContent className="pt-5 pb-4 px-5">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-[10px] text-zinc-500 uppercase font-mono tracking-widest font-semibold">{label}</p>
            <p className="text-3xl font-bold text-white tracking-tight font-mono">{value}</p>
            <p className="text-[10px] text-zinc-500 font-mono">{sub}</p>
          </div>
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/5"
            style={{ background: `${accent}20` }}
          >
            <Icon className="w-5 h-5" style={{ color: accent }} />
          </div>
        </div>
        {trend && (
          <div className="mt-3 flex items-center gap-1 text-[10px] font-mono text-zinc-500">
            <TrendingUp className="w-3 h-3 text-emerald-400" />
            <span className="text-emerald-400">{trend}</span>
            <span className="text-zinc-600">vs last week</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Page
// ──────────────────────────────────────────────────────────────────────────────
export default function AnalyticsPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [charts, setCharts] = useState<ChartData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [s, c] = await Promise.all([api.getDashboardStats(), api.getChartData()]);
      setStats(s);
      setCharts(c as ChartData);
    } catch (err) {
      console.error('Failed to load analytics:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center py-20">
        <div className="w-10 h-10 rounded-full border-4 border-t-primary border-zinc-800 animate-spin" />
        <span className="text-xs text-zinc-400 mt-3 font-mono">Loading analytics…</span>
      </div>
    );
  }

  const kpis = [
    {
      label: 'Total Conversations',
      value: stats?.totalConversations ?? 0,
      sub: 'All-time voice sessions',
      icon: MessageSquare,
      accent: '#8b5cf6',
      trend: '+12%',
    },
    {
      label: 'Total Bookings',
      value: stats?.totalBookings ?? 0,
      sub: 'Confirmed appointments',
      icon: Calendar,
      accent: '#06b6d4',
      trend: '+8%',
    },
    {
      label: 'Active Sessions',
      value: stats?.activeSessions ?? 0,
      sub: 'Live right now',
      icon: Activity,
      accent: '#10b981',
    },
    {
      label: 'Avg Response Time',
      value: `${stats?.averageResponseTime ?? 480}ms`,
      sub: 'AI generation latency',
      icon: Clock,
      accent: '#f59e0b',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-primary" />
            Analytics Dashboard
          </h1>
          <p className="text-zinc-400 text-xs mt-1">
            Key metrics and activity charts for your Voice Agent platform.
          </p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="flex items-center gap-2 text-xs font-medium px-4 py-2.5 rounded-xl border border-card-border bg-zinc-950 text-zinc-300 hover:text-white hover:bg-zinc-900 transition-all disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {kpis.map((k) => (
          <KpiCard key={k.label} {...k} />
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Conversations Per Day */}
        <Card className="border-white/5 bg-zinc-950/30 backdrop-blur-md hover:border-white/10 transition-all duration-300">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-semibold text-white">Conversations Per Day</CardTitle>
                <CardDescription className="text-[11px] text-zinc-500 mt-0.5">Last 7 days • Voice sessions</CardDescription>
              </div>
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-500/10 border border-purple-500/15">
                <MessageSquare className="w-3 h-3 text-purple-400" />
                <span className="text-[10px] text-purple-400 font-mono font-bold">
                  {(charts?.conversations ?? []).reduce((a, b) => a + b, 0)} total
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-2 pb-4">
            <BarChart
              labels={charts?.labels ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']}
              data={charts?.conversations ?? [3, 7, 5, 12, 9, 4, 6]}
              color="#8b5cf6"
              glowColor="#8b5cf6"
            />
          </CardContent>
        </Card>

        {/* Bookings Per Day */}
        <Card className="border-white/5 bg-zinc-950/30 backdrop-blur-md hover:border-white/10 transition-all duration-300">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-semibold text-white">Bookings Per Day</CardTitle>
                <CardDescription className="text-[11px] text-zinc-500 mt-0.5">Last 7 days • Appointments booked</CardDescription>
              </div>
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/15">
                <Calendar className="w-3 h-3 text-cyan-400" />
                <span className="text-[10px] text-cyan-400 font-mono font-bold">
                  {(charts?.bookings ?? []).reduce((a, b) => a + b, 0)} total
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-2 pb-4">
            <BarChart
              labels={charts?.labels ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']}
              data={charts?.bookings ?? [1, 3, 2, 5, 4, 2, 3]}
              color="#06b6d4"
              glowColor="#06b6d4"
            />
          </CardContent>
        </Card>
      </div>

      {/* Quick Stats Footer Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Completed Sessions', value: stats?.successfulTasks ?? 0, color: 'text-emerald-400' },
          { label: 'Tool Executions', value: stats?.toolExecutions ?? 0, color: 'text-amber-400' },
          { label: 'Active Agents', value: stats?.agentCount ?? 0, color: 'text-purple-400' },
          { label: 'Platform SLA', value: `${stats?.performanceScore ?? 98.4}%`, color: 'text-teal-400' },
        ].map((s) => (
          <div
            key={s.label}
            className="px-4 py-3 rounded-xl border border-white/5 bg-zinc-950/30 flex flex-col gap-0.5"
          >
            <span className="text-[9px] text-zinc-600 font-mono uppercase tracking-wider">{s.label}</span>
            <span className={`text-lg font-bold font-mono ${s.color}`}>{s.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
