'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bot, Plus, Trash2, Send, Zap, Clock, CheckCircle2,
  TrendingUp, Activity, ArrowDown, Circle, Sparkles,
  Network, ChevronRight, Loader2, X, RefreshCw, User,
  Shield, Calendar, Database, GitBranch, MessageSquare,
  AlertCircle
} from 'lucide-react';
import { api, MultiAgent, MultiAgentResult, AgentTraceStep } from '@/lib/api';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

// ─── Role Metadata ────────────────────────────────────────────────────────────

const ROLE_META: Record<string, { color: string; bg: string; border: string; icon: React.ComponentType<any>; label: string }> = {
  coordinator: { color: 'text-violet-400', bg: 'bg-violet-500/10', border: 'border-violet-500/25', icon: Network, label: 'Coordinator' },
  faq:         { color: 'text-sky-400',    bg: 'bg-sky-500/10',    border: 'border-sky-500/25',    icon: MessageSquare, label: 'FAQ' },
  booking:     { color: 'text-emerald-400',bg: 'bg-emerald-500/10',border: 'border-emerald-500/25',icon: Calendar, label: 'Booking' },
  crm:         { color: 'text-amber-400',  bg: 'bg-amber-500/10',  border: 'border-amber-500/25',  icon: Database, label: 'CRM' },
  workflow:    { color: 'text-pink-400',   bg: 'bg-pink-500/10',   border: 'border-pink-500/25',   icon: GitBranch, label: 'Workflow' },
  response:    { color: 'text-teal-400',   bg: 'bg-teal-500/10',   border: 'border-teal-500/25',   icon: Sparkles, label: 'Response' },
};

function getRoleMeta(role: string) {
  return ROLE_META[role] ?? {
    color: 'text-zinc-400', bg: 'bg-zinc-500/10', border: 'border-zinc-500/25', icon: Bot, label: role,
  };
}

// ─── Pipeline Flow Diagram ────────────────────────────────────────────────────

const PIPELINE_STEPS = [
  { key: 'user',        label: 'User Request',    icon: User,          color: 'text-zinc-300', ring: 'ring-zinc-600' },
  { key: 'coordinator', label: 'Coordinator',     icon: Network,       color: 'text-violet-400', ring: 'ring-violet-500/50' },
  { key: 'specialist',  label: 'Selected Agent',  icon: Bot,           color: 'text-sky-400', ring: 'ring-sky-500/50' },
  { key: 'response',    label: 'Response Agent',  icon: Sparkles,      color: 'text-teal-400', ring: 'ring-teal-500/50' },
  { key: 'output',      label: 'Final Output',    icon: CheckCircle2,  color: 'text-emerald-400', ring: 'ring-emerald-500/50' },
];

function PipelineDiagram({ activeStep, selectedAgentName }: { activeStep: string | null; selectedAgentName?: string }) {
  return (
    <div className="flex flex-col md:flex-row items-center justify-between gap-0 w-full relative">
      {/* background rail */}
      <div className="absolute hidden md:block left-12 right-12 top-1/2 -translate-y-1/2 h-[2px] bg-zinc-800 -z-10" />

      {PIPELINE_STEPS.map((step, idx) => {
        const StepIcon = step.icon;
        const isActive = activeStep === step.key;
        const isPast = activeStep && PIPELINE_STEPS.findIndex(s => s.key === activeStep) > idx;
        const label = step.key === 'specialist' && selectedAgentName ? selectedAgentName : step.label;

        return (
          <React.Fragment key={step.key}>
            <div className="flex flex-col items-center gap-2 z-10">
              <div className={`relative w-14 h-14 rounded-2xl border-2 flex items-center justify-center transition-all duration-500 ${
                isActive
                  ? `${step.ring} ring-4 ring-offset-2 ring-offset-zinc-950 bg-zinc-900 border-transparent shadow-[0_0_20px_rgba(139,92,246,0.4)] scale-110`
                  : isPast
                  ? 'bg-zinc-900 border-white/10 opacity-80'
                  : 'bg-zinc-950 border-white/5 opacity-50'
              }`}>
                {isActive && (
                  <motion.div
                    className="absolute inset-0 rounded-2xl"
                    animate={{ opacity: [0.3, 0.7, 0.3] }}
                    transition={{ duration: 1.4, repeat: Infinity }}
                    style={{ background: 'radial-gradient(circle, rgba(139,92,246,0.2) 0%, transparent 70%)' }}
                  />
                )}
                <StepIcon className={`w-6 h-6 ${isActive ? step.color : isPast ? 'text-zinc-400' : 'text-zinc-600'} ${isActive ? 'animate-pulse' : ''}`} />
              </div>
              <span className={`text-[10px] font-mono font-semibold text-center leading-tight max-w-[80px] ${
                isActive ? step.color : isPast ? 'text-zinc-400' : 'text-zinc-600'
              }`}>{label}</span>
            </div>

            {idx < PIPELINE_STEPS.length - 1 && (
              <div className="flex items-center justify-center my-2 md:my-0 md:flex-1">
                <motion.div
                  animate={isActive || isPast ? { x: [0, 4, 0], opacity: [0.5, 1, 0.5] } : {}}
                  transition={{ duration: 1, repeat: Infinity }}
                >
                  <ChevronRight className={`w-5 h-5 rotate-90 md:rotate-0 ${
                    isPast ? 'text-violet-400' : isActive ? 'text-violet-400' : 'text-zinc-700'
                  }`} />
                </motion.div>
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Agent Status Card ────────────────────────────────────────────────────────

function AgentCard({
  agent,
  isActive,
  onDelete,
}: {
  agent: MultiAgent;
  isActive: boolean;
  onDelete?: (id: string) => void;
}) {
  const meta = getRoleMeta(agent.role);
  const MetaIcon = meta.icon;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className={`relative rounded-2xl border p-4 transition-all duration-300 overflow-hidden ${
        isActive
          ? `${meta.bg} ${meta.border} shadow-lg`
          : 'bg-zinc-950/40 border-white/5 hover:border-white/10'
      }`}
    >
      {/* Glow blob on active */}
      {isActive && (
        <motion.div
          className={`absolute top-0 right-0 w-32 h-32 rounded-full blur-[60px] opacity-20 pointer-events-none`}
          animate={{ opacity: [0.15, 0.35, 0.15] }}
          transition={{ duration: 2, repeat: Infinity }}
          style={{ background: 'radial-gradient(circle, #8b5cf6 0%, transparent 70%)' }}
        />
      )}

      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className={`w-9 h-9 rounded-xl ${meta.bg} border ${meta.border} flex items-center justify-center`}>
            <MetaIcon className={`w-4.5 h-4.5 ${meta.color}`} />
          </div>
          <div>
            <h3 className="text-xs font-bold text-white leading-tight">{agent.name}</h3>
            <span className={`text-[10px] font-mono uppercase tracking-wider ${meta.color}`}>{meta.label}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Live status badge */}
          <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-mono ${
            agent.status === 'busy'
              ? 'bg-amber-500/15 text-amber-400 border border-amber-500/25'
              : agent.status === 'error'
              ? 'bg-red-500/15 text-red-400 border border-red-500/25'
              : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
          }`}>
            <span className={`w-1.5 h-1.5 rounded-full ${
              agent.status === 'busy' ? 'bg-amber-400 animate-ping' :
              agent.status === 'error' ? 'bg-red-400' : 'bg-emerald-400'
            }`} />
            {agent.status === 'busy' ? 'Busy' : agent.status === 'error' ? 'Error' : 'Idle'}
          </div>

          {agent.is_builtin === 0 && onDelete && (
            <button
              onClick={() => onDelete(agent.id)}
              className="w-7 h-7 rounded-lg bg-zinc-900 border border-white/5 flex items-center justify-center text-zinc-500 hover:text-red-400 hover:border-red-500/30 transition-all"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Current Task */}
      <p className="text-[10px] text-zinc-400 font-mono italic mb-3 truncate">{agent.current_task}</p>

      {/* Metrics Grid */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-zinc-900/60 rounded-lg px-2 py-1.5 text-center border border-white/5">
          <div className="flex items-center justify-center gap-1 mb-0.5">
            <Clock className="w-3 h-3 text-zinc-500" />
          </div>
          <div className="text-xs font-bold text-white">{agent.response_time > 0 ? `${agent.response_time}ms` : '—'}</div>
          <div className="text-[9px] text-zinc-500 font-mono">Avg Time</div>
        </div>
        <div className="bg-zinc-900/60 rounded-lg px-2 py-1.5 text-center border border-white/5">
          <div className="flex items-center justify-center gap-1 mb-0.5">
            <TrendingUp className="w-3 h-3 text-zinc-500" />
          </div>
          <div className={`text-xs font-bold ${agent.success_rate >= 90 ? 'text-emerald-400' : agent.success_rate >= 70 ? 'text-amber-400' : 'text-red-400'}`}>
            {agent.success_rate.toFixed(0)}%
          </div>
          <div className="text-[9px] text-zinc-500 font-mono">Success</div>
        </div>
        <div className="bg-zinc-900/60 rounded-lg px-2 py-1.5 text-center border border-white/5">
          <div className="flex items-center justify-center gap-1 mb-0.5">
            <Activity className="w-3 h-3 text-zinc-500" />
          </div>
          <div className="text-xs font-bold text-white">{agent.usage_count}</div>
          <div className="text-[9px] text-zinc-500 font-mono">Calls</div>
        </div>
      </div>
    </motion.div>
  );
}

// ─── Trace Step Item ─────────────────────────────────────────────────────────

function TraceItem({ step, index }: { step: AgentTraceStep; index: number }) {
  const meta = getRoleMeta(step.role);
  const MetaIcon = meta.icon;
  const [expanded, setExpanded] = useState(true);

  return (
    <motion.div
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.12 }}
      className={`rounded-xl border ${meta.border} ${meta.bg} overflow-hidden`}
    >
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between p-3.5 text-left"
      >
        <div className="flex items-center gap-3">
          <div className={`w-7 h-7 rounded-lg ${meta.bg} border ${meta.border} flex items-center justify-center`}>
            <MetaIcon className={`w-3.5 h-3.5 ${meta.color}`} />
          </div>
          <div>
            <span className={`text-xs font-bold ${meta.color}`}>{step.agent}</span>
            <span className="text-[10px] text-zinc-500 font-mono ml-2 uppercase">{step.role}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900/80 px-2 py-0.5 rounded-md border border-white/5">
            {step.latencyMs}ms
          </span>
          <ChevronRight className={`w-4 h-4 text-zinc-500 transition-transform ${expanded ? 'rotate-90' : ''}`} />
        </div>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 space-y-3 border-t border-white/5 pt-3">
              <div>
                <div className="text-[9px] text-zinc-500 font-mono uppercase font-semibold mb-1">Input</div>
                <p className="text-[11px] text-zinc-300 leading-relaxed font-mono bg-zinc-950/60 p-2.5 rounded-lg border border-white/5 max-h-24 overflow-y-auto">
                  {step.input}
                </p>
              </div>
              <div>
                <div className="text-[9px] text-zinc-500 font-mono uppercase font-semibold mb-1">Output</div>
                <p className={`text-[11px] ${meta.color} leading-relaxed font-mono bg-zinc-950/60 p-2.5 rounded-lg border border-white/5 max-h-36 overflow-y-auto`}>
                  {step.output}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function MultiAgentPage() {
  const [agents, setAgents] = useState<MultiAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Query sandbox
  const [query, setQuery] = useState('');
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<MultiAgentResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState<string | null>(null);

  // Create agent wizard
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [creating, setCreating] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    loadAgents(true);
    const interval = setInterval(() => loadAgents(false), 3500);
    return () => clearInterval(interval);
  }, []);

  const loadAgents = async (initial = false) => {
    if (initial) setLoading(true);
    else setRefreshing(true);
    try {
      const data = await api.getMultiAgents();
      setAgents(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('Failed to load multi-agents:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleProcess = async () => {
    if (!query.trim() || processing) return;
    setProcessing(true);
    setResult(null);
    setError(null);

    // Animate pipeline steps
    const steps = ['user', 'coordinator', 'specialist', 'response', 'output'];
    let stepIdx = 0;
    setActiveStep('user');

    const stepInterval = setInterval(() => {
      stepIdx++;
      if (stepIdx < steps.length) {
        setActiveStep(steps[stepIdx]);
      } else {
        clearInterval(stepInterval);
      }
    }, 1200);

    try {
      const res = await api.processMultiAgent(query.trim());
      clearInterval(stepInterval);
      setActiveStep('output');
      setResult(res);
      await loadAgents(false);
      // Freeze output step then clear
      setTimeout(() => setActiveStep(null), 2000);
    } catch (err: any) {
      clearInterval(stepInterval);
      setActiveStep(null);
      setError(err.message || 'Failed to process query through multi-agent pipeline.');
    } finally {
      setProcessing(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName || !newRole || !newPrompt) return;
    setCreating(true);
    try {
      await api.createMultiAgent({ name: newName, role: newRole, systemPrompt: newPrompt });
      setShowCreate(false);
      setNewName(''); setNewRole(''); setNewPrompt('');
      await loadAgents(false);
    } catch (err) {
      console.error('Failed to create agent:', err);
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this custom agent?')) return;
    try {
      await api.deleteMultiAgent(id);
      await loadAgents(false);
    } catch (err) {
      console.error('Failed to delete agent:', err);
    }
  };

  const busyAgent = agents.find(a => a.status === 'busy');
  const selectedAgentName = result?.coordinatorDecision?.selectedAgentName;

  // Categorised agents for display
  const coordinatorAgent = agents.find(a => a.role === 'coordinator');
  const responseAgentItem = agents.find(a => a.role === 'response');
  const specialistAgents = agents.filter(a => a.role !== 'coordinator' && a.role !== 'response');

  return (
    <div className="space-y-6">

      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Network className="w-6 h-6 text-primary" />
            Multi-Agent Architecture
          </h1>
          <p className="text-zinc-400 text-xs mt-1">
            Coordinator-driven pipeline routing user queries through specialized AI agents dynamically.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => loadAgents(false)}
            disabled={refreshing}
            className="flex items-center gap-1.5 text-xs px-3.5 py-2.5 rounded-xl border border-white/10 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-xl grad-primary text-white hover:opacity-90 shadow-md shadow-primary/20 transition-all"
          >
            <Plus className="w-4 h-4" />
            New Agent
          </button>
        </div>
      </div>

      {loading ? (
        <div className="h-64 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
          <span className="text-xs text-zinc-400 font-mono">Initializing agent registry...</span>
        </div>
      ) : (
        <div className="space-y-6">

          {/* ── Pipeline Flow Diagram ─────────────────────────────────────────── */}
          <Card className="bg-zinc-950/20 border-white/5 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-72 h-72 rounded-full bg-violet-500/5 blur-[100px] pointer-events-none" />
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                <Zap className="w-4 h-4 text-primary" />
                Live Execution Pipeline
              </CardTitle>
              <CardDescription className="text-xs text-zinc-400">
                Visual representation of user query routing through the multi-agent system.
              </CardDescription>
            </CardHeader>
            <CardContent className="pb-6">
              <PipelineDiagram activeStep={activeStep} selectedAgentName={selectedAgentName} />

              {/* Status Banner */}
              {processing && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-5 p-3 rounded-xl border border-violet-500/20 bg-violet-500/5 flex items-center gap-2 text-xs text-violet-300 font-mono"
                >
                  <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
                  <span>Pipeline processing — routing through agents...</span>
                </motion.div>
              )}
              {result && !processing && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-5 p-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 flex items-center justify-between text-xs font-mono"
                >
                  <div className="flex items-center gap-2 text-emerald-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Pipeline complete — routed via <strong>{result.coordinatorDecision.selectedAgentName}</strong></span>
                  </div>
                  <span className="text-zinc-500">{result.totalLatencyMs}ms total</span>
                </motion.div>
              )}
            </CardContent>
          </Card>

          {/* ── Query Sandbox + Trace ─────────────────────────────────────────── */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">

            {/* Query Input Panel */}
            <div className="lg:col-span-2 space-y-4">
              <Card className="bg-zinc-950/20 border-white/5">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                    <Send className="w-4 h-4 text-zinc-400" />
                    Query Sandbox
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-400">
                    Test your multi-agent pipeline with any user query.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <textarea
                    ref={textareaRef}
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && e.ctrlKey) handleProcess(); }}
                    placeholder="e.g. What are your pricing plans?&#10;     Schedule a demo for Monday.&#10;     Update my company name to Acme Corp."
                    rows={5}
                    className="w-full bg-zinc-900/60 border border-white/8 rounded-xl p-3.5 text-xs text-zinc-200 placeholder-zinc-600 font-mono resize-none outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all"
                  />

                  <button
                    onClick={handleProcess}
                    disabled={processing || !query.trim()}
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-xl grad-primary text-white font-semibold text-sm hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-lg shadow-primary/15"
                  >
                    {processing ? (
                      <><Loader2 className="w-4 h-4 animate-spin" /> Processing Pipeline...</>
                    ) : (
                      <><Send className="w-4 h-4" /> Run Multi-Agent Pipeline</>
                    )}
                  </button>

                  <p className="text-[10px] text-zinc-600 font-mono text-center">Ctrl+Enter to submit</p>

                  {/* Quick prompts */}
                  <div className="space-y-1.5">
                    <p className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider">Quick Queries</p>
                    {[
                      'What are SaaSify\'s enterprise pricing tiers?',
                      'Schedule a product demo for next Tuesday at 2 PM.',
                      'Update my CRM: company is TechCorp, cloud is Azure.',
                      'Trigger the onboarding automation workflow.',
                    ].map((q) => (
                      <button
                        key={q}
                        onClick={() => setQuery(q)}
                        className="w-full text-left text-[11px] text-zinc-400 hover:text-zinc-200 font-mono p-2.5 rounded-lg bg-zinc-900/40 border border-white/5 hover:border-white/10 transition-all truncate"
                      >
                        "{q}"
                      </button>
                    ))}
                  </div>

                  {/* Error display */}
                  {error && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="p-3 rounded-xl border border-red-500/25 bg-red-500/8 flex items-start gap-2 text-xs text-red-400"
                    >
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                      <span>{error}</span>
                    </motion.div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Trace Output Panel */}
            <div className="lg:col-span-3 space-y-4">
              <Card className="bg-zinc-950/20 border-white/5 min-h-[400px]">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                    <Activity className="w-4 h-4 text-zinc-400" />
                    Execution Trace
                  </CardTitle>
                  {result && (
                    <CardDescription className="text-xs text-zinc-400">
                      Coordinator chose <span className="text-violet-400 font-semibold">{result.coordinatorDecision.selectedAgentName}</span>
                      {' '}— {result.coordinatorDecision.reasoning}
                    </CardDescription>
                  )}
                </CardHeader>
                <CardContent className="space-y-3">
                  {!result && !processing && (
                    <div className="py-16 text-center space-y-2">
                      <Network className="w-10 h-10 text-zinc-700 mx-auto" />
                      <p className="text-xs text-zinc-500 font-mono">Submit a query to see the execution trace</p>
                    </div>
                  )}
                  {processing && !result && (
                    <div className="py-16 text-center space-y-3">
                      <Loader2 className="w-10 h-10 text-violet-400 mx-auto animate-spin" />
                      <p className="text-xs text-zinc-400 font-mono">Routing through agents...</p>
                    </div>
                  )}
                  {result && (
                    <>
                      <div className="space-y-3">
                        {result.trace.map((step, idx) => (
                          <TraceItem key={idx} step={step} index={idx} />
                        ))}
                      </div>

                      {/* Final Response */}
                      <div className="mt-4 p-4 rounded-xl border border-teal-500/20 bg-teal-500/5 space-y-2">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-teal-400" />
                          <span className="text-xs font-semibold text-teal-400 uppercase tracking-wider font-mono">Final Voice Response</span>
                        </div>
                        <p className="text-sm text-teal-200 leading-relaxed italic">"{result.finalResponse}"</p>
                        <div className="flex items-center justify-end gap-3 text-[10px] text-zinc-500 font-mono pt-1 border-t border-white/5">
                          <span>{result.trace.length} agent steps</span>
                          <span>·</span>
                          <span>{result.totalLatencyMs}ms total</span>
                        </div>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          {/* ── Agent Registry ────────────────────────────────────────────────── */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Shield className="w-4 h-4 text-primary" />
                Agent Registry
                <span className="text-[10px] font-mono text-zinc-500 bg-zinc-900 border border-white/5 px-2 py-0.5 rounded-md">
                  {agents.length} agents
                </span>
              </h2>
            </div>

            {/* Coordinator row */}
            {coordinatorAgent && (
              <div className="space-y-2">
                <p className="text-[10px] text-zinc-500 font-mono uppercase tracking-widest">Core Routing</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <AgentCard agent={coordinatorAgent} isActive={coordinatorAgent.status === 'busy'} />
                  {responseAgentItem && (
                    <AgentCard agent={responseAgentItem} isActive={responseAgentItem.status === 'busy'} />
                  )}
                </div>
              </div>
            )}

            {/* Specialists */}
            {specialistAgents.length > 0 && (
              <div className="space-y-2">
                <p className="text-[10px] text-zinc-500 font-mono uppercase tracking-widest">Specialist Agents</p>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                  {specialistAgents.map(agent => (
                    <AgentCard
                      key={agent.id}
                      agent={agent}
                      isActive={agent.status === 'busy'}
                      onDelete={handleDelete}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Create Agent Modal ─────────────────────────────────────────────── */}
      <AnimatePresence>
        {showCreate && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.6 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowCreate(false)}
              className="fixed inset-0 bg-black z-40"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ type: 'spring', bounce: 0.2, duration: 0.4 }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
            >
              <div className="w-full max-w-lg bg-zinc-950 border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
                {/* Modal Header */}
                <div className="flex items-center justify-between p-5 border-b border-white/5">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Plus className="w-4 h-4 text-primary" />
                      Register New Agent
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">Add a custom specialist to the multi-agent pool. The Coordinator will automatically discover and route to it.</p>
                  </div>
                  <button
                    onClick={() => setShowCreate(false)}
                    className="w-8 h-8 rounded-lg bg-zinc-900 border border-white/5 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleCreate} className="p-5 space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Agent Name *</label>
                      <input
                        value={newName}
                        onChange={e => setNewName(e.target.value)}
                        placeholder="e.g. Security Audit Agent"
                        className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:border-primary/50 transition-all"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Role Slug *</label>
                      <input
                        value={newRole}
                        onChange={e => setNewRole(e.target.value)}
                        placeholder="e.g. security_audit"
                        className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-600 font-mono outline-none focus:border-primary/50 transition-all"
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">System Prompt *</label>
                    <textarea
                      value={newPrompt}
                      onChange={e => setNewPrompt(e.target.value)}
                      placeholder="Describe this agent's personality, domain expertise, and behavior in detail. The Coordinator will read this description to decide when to route to you."
                      rows={5}
                      className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-600 resize-none outline-none focus:border-primary/50 transition-all"
                      required
                    />
                  </div>

                  {/* Role-color preview */}
                  {newRole && (
                    <div className={`flex items-center gap-2 p-2.5 rounded-lg border ${getRoleMeta(newRole).border} ${getRoleMeta(newRole).bg}`}>
                      {React.createElement(getRoleMeta(newRole).icon, { className: `w-4 h-4 ${getRoleMeta(newRole).color}` })}
                      <span className={`text-[11px] font-mono ${getRoleMeta(newRole).color}`}>
                        Preview: <strong>{newRole}</strong> role styling
                      </span>
                    </div>
                  )}

                  <div className="flex gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowCreate(false)}
                      className="flex-1 py-2.5 rounded-xl border border-white/10 text-xs text-zinc-300 hover:bg-zinc-900 transition-all"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={creating || !newName || !newRole || !newPrompt}
                      className="flex-1 py-2.5 rounded-xl grad-primary text-white text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-40 transition-all"
                    >
                      {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                      {creating ? 'Registering...' : 'Register Agent'}
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
