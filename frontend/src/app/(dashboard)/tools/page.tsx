'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Zap, Send, Calendar, Mail, CalendarDays, CheckCircle2,
  AlertCircle, Loader2, ChevronDown, Clock, ArrowRight,
  Sparkles, Activity, RefreshCw, Hash, TerminalSquare,
  Info, X, Copy, Check
} from 'lucide-react';
import { api, ToolCallRecord, ToolMetadata } from '@/lib/api';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

// ─── Tool Icon Map ────────────────────────────────────────────────────────────
const TOOL_ICONS: Record<string, React.ComponentType<any>> = {
  Calendar: Calendar,
  CalendarDays: CalendarDays,
  Mail: Mail,
};

const TOOL_COLORS: Record<string, { text: string; bg: string; border: string; ring: string }> = {
  violet:  { text: 'text-violet-400',  bg: 'bg-violet-500/10',  border: 'border-violet-500/25', ring: 'ring-violet-500/40' },
  sky:     { text: 'text-sky-400',     bg: 'bg-sky-500/10',     border: 'border-sky-500/25',    ring: 'ring-sky-500/40' },
  emerald: { text: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/25',ring: 'ring-emerald-500/40' },
};

// ─── Workflow Steps ───────────────────────────────────────────────────────────
const WORKFLOW_STEPS = [
  { key: 'request',  label: 'User Request',    icon: Send },
  { key: 'intent',   label: 'Intent Detect',   icon: Sparkles },
  { key: 'call',     label: 'Tool Call',        icon: Zap },
  { key: 'execute',  label: 'Execute',          icon: Activity },
  { key: 'result',   label: 'Result',           icon: CheckCircle2 },
  { key: 'respond',  label: 'AI Response',      icon: TerminalSquare },
];

function WorkflowBar({ active }: { active: string | null }) {
  const activeIdx = WORKFLOW_STEPS.findIndex(s => s.key === active);
  return (
    <div className="flex items-center w-full gap-0">
      {WORKFLOW_STEPS.map((step, idx) => {
        const StepIcon = step.icon;
        const isDone   = active && idx < activeIdx;
        const isCur    = step.key === active;
        return (
          <React.Fragment key={step.key}>
            <div className="flex flex-col items-center gap-1 flex-1">
              <div className={`w-8 h-8 rounded-xl border-2 flex items-center justify-center transition-all duration-400 ${
                isCur  ? 'border-primary bg-primary/15 text-primary scale-110 shadow-[0_0_12px_rgba(139,92,246,0.4)]' :
                isDone ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400' :
                         'border-white/5 bg-zinc-900/40 text-zinc-600'
              }`}>
                <StepIcon className={`w-3.5 h-3.5 ${isCur ? 'animate-pulse' : ''}`} />
              </div>
              <span className={`text-[9px] font-mono text-center ${isCur ? 'text-primary' : isDone ? 'text-emerald-400' : 'text-zinc-600'}`}>
                {step.label}
              </span>
            </div>
            {idx < WORKFLOW_STEPS.length - 1 && (
              <div className={`h-px flex-1 mx-1 transition-all duration-500 ${isDone ? 'bg-emerald-500/40' : isCur ? 'bg-primary/30' : 'bg-zinc-800'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Tool Card (definition display) ──────────────────────────────────────────
function ToolCard({ tool, active, onSelect }: { tool: ToolMetadata; active: boolean; onSelect: (ex: string) => void }) {
  const [open, setOpen] = useState(false);
  const Icon = TOOL_ICONS[tool.icon] || Zap;
  const colors = TOOL_COLORS[tool.color] || TOOL_COLORS.violet;

  return (
    <motion.div
      layout
      className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
        active ? `${colors.bg} ${colors.border}` : 'bg-zinc-950/30 border-white/5 hover:border-white/10'
      }`}
    >
      <button onClick={() => setOpen(!open)} className="w-full flex items-start justify-between p-4 text-left">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl ${colors.bg} border ${colors.border} flex items-center justify-center`}>
            <Icon className={`w-5 h-5 ${colors.text}`} />
          </div>
          <div>
            <h3 className={`text-xs font-bold ${colors.text}`}>{tool.name}</h3>
            <p className="text-[10px] text-zinc-400 mt-0.5 max-w-[200px] truncate">{tool.description}</p>
          </div>
        </div>
        <ChevronDown className={`w-4 h-4 text-zinc-500 mt-1 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
            <div className="px-4 pb-4 space-y-3 border-t border-white/5 pt-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider mb-1.5">Inputs</p>
                  <div className="flex flex-wrap gap-1">
                    {tool.inputs.map(inp => (
                      <span key={inp} className="text-[9px] font-mono px-1.5 py-0.5 rounded-md bg-zinc-900 border border-white/5 text-zinc-400">{inp}</span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider mb-1.5">Outputs</p>
                  <div className="flex flex-wrap gap-1">
                    {tool.outputs.map(out => (
                      <span key={out} className="text-[9px] font-mono px-1.5 py-0.5 rounded-md bg-zinc-900 border border-white/5 text-zinc-400">{out}</span>
                    ))}
                  </div>
                </div>
              </div>
              <div>
                <p className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider mb-1.5">Try These</p>
                <div className="space-y-1">
                  {tool.examples.map(ex => (
                    <button key={ex} onClick={() => onSelect(ex)}
                      className={`w-full text-left text-[10px] font-mono px-2.5 py-2 rounded-lg ${colors.bg} border ${colors.border} ${colors.text} hover:opacity-90 transition-all truncate`}>
                      "{ex}"
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─── Result Record Card ───────────────────────────────────────────────────────
function ResultCard({ record, idx }: { record: ToolCallRecord; idx: number }) {
  const [open, setOpen] = useState(idx === 0);
  const [copied, setCopied] = useState(false);

  const colors = record.toolName === 'booking_tool' ? TOOL_COLORS.violet :
                 record.toolName === 'calendar_tool' ? TOOL_COLORS.sky :
                 record.toolName === 'email_tool'    ? TOOL_COLORS.emerald :
                 { text: 'text-zinc-400', bg: 'bg-zinc-500/10', border: 'border-zinc-500/20', ring: '' };

  const toolLabel = record.toolName === 'booking_tool' ? 'Booking Tool' :
                    record.toolName === 'calendar_tool' ? 'Calendar Tool' :
                    record.toolName === 'email_tool'    ? 'Email Tool' : 'No Tool';

  const copyOutput = () => {
    navigator.clipboard.writeText(JSON.stringify(record.outputs, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const timeAgo = (iso: string) => {
    const diff = Date.now() - new Date(iso).getTime();
    if (diff < 60000) return `${Math.round(diff / 1000)}s ago`;
    if (diff < 3600000) return `${Math.round(diff / 60000)}m ago`;
    return new Date(iso).toLocaleTimeString();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: idx * 0.06 }}
      className={`rounded-2xl border overflow-hidden ${
        record.status === 'success' ? `${colors.bg} ${colors.border}` : 'bg-red-500/5 border-red-500/20'
      }`}
    >
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between p-4 text-left">
        <div className="flex items-center gap-3">
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-mono font-semibold ${
            record.status === 'success' ? `${colors.bg} ${colors.border} ${colors.text}` : 'bg-red-500/10 border-red-500/25 text-red-400'
          }`}>
            {record.status === 'success' ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
            {toolLabel}
          </div>
          <p className="text-[11px] text-zinc-300 truncate max-w-[240px]">"{record.userRequest}"</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-[10px] font-mono text-zinc-500">{record.latencyMs}ms</span>
          <span className="text-[10px] font-mono text-zinc-600">{timeAgo(record.calledAt)}</span>
          <ChevronDown className={`w-4 h-4 text-zinc-500 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
            <div className="px-4 pb-4 space-y-3 border-t border-white/5 pt-3">

              {/* AI Response */}
              {record.aiResponse && (
                <div className="p-3 rounded-xl bg-zinc-950/60 border border-white/5">
                  <p className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider mb-1.5 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> AI Response
                  </p>
                  <p className="text-xs text-zinc-200 leading-relaxed">{record.aiResponse}</p>
                </div>
              )}

              {/* Inputs / Outputs */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider mb-1.5">Tool Inputs</p>
                  <pre className="text-[10px] text-zinc-300 font-mono bg-zinc-950/60 p-2.5 rounded-lg border border-white/5 overflow-auto max-h-40">
                    {JSON.stringify(record.inputs, null, 2)}
                  </pre>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <p className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider">Tool Outputs</p>
                    <button onClick={copyOutput} className="text-[9px] font-mono text-zinc-500 hover:text-zinc-300 flex items-center gap-1 transition-colors">
                      {copied ? <><Check className="w-3 h-3 text-emerald-400" /> Copied</> : <><Copy className="w-3 h-3" /> Copy</>}
                    </button>
                  </div>
                  <pre className={`text-[10px] font-mono bg-zinc-950/60 p-2.5 rounded-lg border border-white/5 overflow-auto max-h-40 ${
                    record.outputs.success === false ? 'text-red-400' : `${colors.text}`
                  }`}>
                    {JSON.stringify(record.outputs, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function ToolsPage() {
  const [tools, setTools] = useState<ToolMetadata[]>([]);
  const [logs, setLogs] = useState<ToolCallRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState('');
  const [running, setRunning] = useState(false);
  const [activeStep, setActiveStep] = useState<string | null>(null);
  const [latestResults, setLatestResults] = useState<ToolCallRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    init();
  }, []);

  const init = async () => {
    try {
      const [defRes, logRes] = await Promise.all([
        api.getToolDefinitions(),
        api.getToolLogs(20),
      ]);
      setTools(Array.isArray(defRes.tools) ? defRes.tools : []);
      setLogs(Array.isArray(logRes) ? logRes : []);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const handleRun = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim() || running) return;
    setRunning(true);
    setError(null);
    setLatestResults([]);

    // Animate pipeline
    const steps = ['request', 'intent', 'call', 'execute', 'result', 'respond'];
    let si = 0;
    setActiveStep('request');
    const interval = setInterval(() => {
      si++;
      if (si < steps.length) setActiveStep(steps[si]);
      else clearInterval(interval);
    }, 700);

    try {
      const records = await api.runTool(query.trim());
      clearInterval(interval);
      setActiveStep('respond');
      setLatestResults(records);
      setLogs(prev => [...records, ...prev].slice(0, 50));
      setTimeout(() => setActiveStep(null), 1800);
    } catch (err: any) {
      clearInterval(interval);
      setActiveStep(null);
      setError(err.message || 'Tool execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const activeToolId = latestResults[0]?.toolName || null;

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Zap className="w-6 h-6 text-primary" />
            Tool Calling System
          </h1>
          <p className="text-zinc-400 text-xs mt-1">
            Gemini Function Calling — test Booking, Calendar, and Email tools with natural language.
          </p>
        </div>
        <button onClick={init} disabled={loading}
          className="flex items-center gap-1.5 text-xs px-3.5 py-2.5 rounded-xl border border-white/10 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 transition-all">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Workflow Bar */}
      <Card className="bg-zinc-950/20 border-white/5">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-primary" />
            Execution Pipeline
          </CardTitle>
        </CardHeader>
        <CardContent className="pb-5">
          <WorkflowBar active={activeStep} />
          {running && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
              className="mt-4 p-3 rounded-xl border border-primary/20 bg-primary/5 flex items-center gap-2 text-xs text-primary/80 font-mono">
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              Gemini is detecting intent and invoking the appropriate tool...
            </motion.div>
          )}
          {latestResults.length > 0 && !running && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
              className="mt-4 p-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 flex items-center justify-between text-xs font-mono">
              <span className="flex items-center gap-2 text-emerald-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                {latestResults.length > 0 ? `${latestResults[0].toolName.replace('_', ' ').replace('tool', 'Tool').trim()} executed successfully` : 'Pipeline complete'}
              </span>
              <span className="text-zinc-500">{latestResults[0]?.latencyMs}ms</span>
            </motion.div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">

        {/* Left: Tools + Query */}
        <div className="xl:col-span-2 space-y-4">

          {/* Query Box */}
          <Card className="bg-zinc-950/20 border-white/5">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                <TerminalSquare className="w-4 h-4 text-zinc-400" />
                Natural Language Query
              </CardTitle>
              <CardDescription className="text-xs text-zinc-400">
                Describe what you need. Gemini will detect which tool to call and execute it.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={handleRun} className="flex gap-2">
                <input
                  ref={inputRef}
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder='e.g. "Book a demo for John tomorrow at 2 PM"'
                  className="flex-1 bg-zinc-900/60 border border-white/8 rounded-xl px-4 py-3 text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all"
                />
                <button type="submit" disabled={running || !query.trim()}
                  className="flex items-center gap-1.5 px-4 py-3 rounded-xl grad-primary text-white font-semibold text-xs hover:opacity-90 disabled:opacity-40 transition-all shadow-lg shadow-primary/15">
                  {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </button>
              </form>
              {error && (
                <div className="p-3 rounded-xl border border-red-500/25 bg-red-500/8 flex items-center gap-2 text-xs text-red-400">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />{error}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Tool Definitions */}
          {loading ? (
            <div className="flex justify-center py-10"><Loader2 className="w-7 h-7 text-primary animate-spin" /></div>
          ) : (
            <div className="space-y-3">
              <p className="text-[10px] text-zinc-500 font-mono uppercase tracking-widest">Available Tools</p>
              {tools.map(tool => (
                <ToolCard
                  key={tool.id}
                  tool={tool}
                  active={activeToolId === tool.id}
                  onSelect={q => { setQuery(q); inputRef.current?.focus(); }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Right: Results + History */}
        <div className="xl:col-span-3 space-y-4">

          {/* Latest Results */}
          {latestResults.length > 0 && (
            <div className="space-y-3">
              <p className="text-[10px] text-zinc-400 font-mono uppercase tracking-widest flex items-center gap-2">
                <Hash className="w-3 h-3" /> Latest Execution Results
              </p>
              {latestResults.map((r, i) => <ResultCard key={r.id} record={r} idx={i} />)}
            </div>
          )}

          {/* Call History */}
          <Card className="bg-zinc-950/20 border-white/5">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-zinc-400" />
                Call History
                <span className="text-[10px] font-mono text-zinc-500 bg-zinc-900 border border-white/5 px-2 py-0.5 rounded-md">
                  {logs.length} records
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {logs.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <Zap className="w-8 h-8 text-zinc-700 mx-auto" />
                  <p className="text-xs text-zinc-500 font-mono">No tool calls yet. Run a query above.</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
                  {logs.map((r, i) => <ResultCard key={r.id + i} record={r} idx={i} />)}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
