'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  MessageSquare, 
  Search, 
  ClipboardList, 
  ShieldCheck, 
  Zap, 
  CheckCircle2, 
  LogOut, 
  Bot, 
  User, 
  RefreshCw, 
  ArrowRight, 
  Activity, 
  Database,
  Cpu,
  History,
  Calendar,
  Ticket,
  Clock,
  Sparkles
} from 'lucide-react';
import { api, Conversation, OrchestrationLog, OrchestrationSession } from '@/lib/api';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

const ORCHESTRATION_STATES = [
  { name: 'Greeting', description: 'Welcome & Greeting', icon: MessageSquare },
  { name: 'Intent Detection', description: 'Detect Caller Needs', icon: Search },
  { name: 'Information Collection', description: 'Gather Entities', icon: ClipboardList },
  { name: 'Validation', description: 'Verify Credentials', icon: ShieldCheck },
  { name: 'Action Execution', description: 'Execute Active Tools', icon: Zap },
  { name: 'Confirmation', description: 'Confirm Results', icon: CheckCircle2 },
  { name: 'Conversation End', description: 'End Conversation', icon: LogOut },
] as const;

export default function OrchestrationDashboard() {
  const [sessions, setSessions] = useState<Conversation[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [sessionDetail, setSessionDetail] = useState<OrchestrationSession | null>(null);
  const [logs, setLogs] = useState<OrchestrationLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Load all sessions on mount
  useEffect(() => {
    fetchSessions(true);
  }, []);

  // Set up auto-refresh polling loop
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchLatestData();
    }, 3500);
    return () => clearInterval(interval);
  }, [autoRefresh, selectedSessionId]);

  // Fetch session details when selection changes
  useEffect(() => {
    if (selectedSessionId) {
      fetchSessionDetails(selectedSessionId);
    } else {
      setSessionDetail(null);
      setLogs([]);
    }
  }, [selectedSessionId]);

  const fetchSessions = async (initial = false) => {
    if (initial) setLoading(true);
    else setRefreshing(true);
    try {
      const convs = await api.getConversations();
      // Sort conversations so active ones or newest ones are on top
      const sorted = [...convs].sort((a, b) => {
        if (a.status === 'active' && b.status !== 'active') return -1;
        if (a.status !== 'active' && b.status === 'active') return 1;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
      setSessions(sorted);

      if (sorted.length > 0 && (!selectedSessionId || !sorted.find(s => s.id === selectedSessionId))) {
        setSelectedSessionId(sorted[0].id);
      }
    } catch (err) {
      console.error('Failed to load conversations for orchestrator:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const fetchSessionDetails = async (id: string) => {
    try {
      // Fetch session state from DB
      const detail = await api.getOrchestrationSession(id);
      setSessionDetail(detail);

      // Fetch audit logs
      const auditLogs = await api.getOrchestrationLogs(id);
      setLogs(auditLogs);
    } catch (err) {
      console.error('Error fetching orchestrator session details:', err);
    }
  };

  const fetchLatestData = async () => {
    try {
      const convs = await api.getConversations();
      const sorted = [...convs].sort((a, b) => {
        if (a.status === 'active' && b.status !== 'active') return -1;
        if (a.status !== 'active' && b.status === 'active') return 1;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
      setSessions(sorted);

      if (selectedSessionId) {
        fetchSessionDetails(selectedSessionId);
      }
    } catch (err) {
      console.warn('Silent auto-refresh failed:', err);
    }
  };

  // Helper to determine step visual state
  const getStepStatus = (stepName: string) => {
    if (!sessionDetail) return 'idle';
    const currentState = sessionDetail.currentState;

    const currentIndex = ORCHESTRATION_STATES.findIndex(s => s.name === currentState);
    const stepIndex = ORCHESTRATION_STATES.findIndex(s => s.name === stepName);

    if (stepIndex === currentIndex) return 'active';
    if (stepIndex < currentIndex) return 'completed';
    return 'pending';
  };

  const activeIndex = sessionDetail
    ? ORCHESTRATION_STATES.findIndex(s => s.name === sessionDetail.currentState)
    : -1;

  return (
    <div className="space-y-6">
      {/* Top Title Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Activity className="w-6 h-6 text-primary" />
            AI Voice Orchestrator
          </h1>
          <p className="text-zinc-400 text-xs mt-1">
            Real-time intent routing, state machine transitions, dynamic CRM variable extraction, and tool executions.
          </p>
        </div>

        {/* Action Bar */}
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer bg-zinc-900/40 border border-white/5 rounded-xl px-3.5 py-2.5 hover:bg-zinc-900/80 transition-all">
            <input 
              type="checkbox" 
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="accent-primary rounded bg-zinc-950 border-white/10"
            />
            <span className="font-mono">Auto-Refresh (3.5s)</span>
          </label>

          <button
            onClick={() => fetchSessions()}
            disabled={refreshing}
            className="flex items-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-xl border border-white/10 bg-zinc-900 text-white hover:bg-zinc-800 disabled:opacity-50 transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Reload</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="h-96 flex flex-col items-center justify-center">
          <div className="w-10 h-10 rounded-full border-4 border-t-primary border-zinc-800 animate-spin" />
          <span className="text-xs text-zinc-400 mt-3 font-mono">Querying orchestrator logs...</span>
        </div>
      ) : sessions.length === 0 ? (
        <Card className="bg-zinc-950/20 border-white/5 p-12 text-center">
          <div className="max-w-md mx-auto space-y-4">
            <div className="w-12 h-12 rounded-full grad-primary/10 border border-primary/20 flex items-center justify-center mx-auto text-primary">
              <Activity className="w-6 h-6 animate-pulse" />
            </div>
            <h3 className="text-md font-semibold text-white">No active orchestrator sessions</h3>
            <p className="text-zinc-400 text-xs leading-relaxed">
              No conversations have been recorded on the server yet. Start a simulated voice session in the Voice Simulator to watch the orchestrator analyze intents, run state transitions, and invoke CRM tools in real-time.
            </p>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          
          {/* Left Column: Active / Recent Sessions Selector */}
          <div className="lg:col-span-1 space-y-4">
            <Card className="bg-zinc-950/20 border-white/5 h-[700px] flex flex-col overflow-hidden">
              <CardHeader className="pb-3 border-b border-white/5">
                <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-zinc-400" />
                  Orchestrator Sessions
                </CardTitle>
                <CardDescription className="text-[11px] text-zinc-500">
                  Select a live or completed voice session
                </CardDescription>
              </CardHeader>
              <CardContent className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {sessions.map((sess) => {
                  const isSelected = selectedSessionId === sess.id;
                  const isActive = sess.status === 'active';
                  
                  return (
                    <div
                      key={sess.id}
                      onClick={() => setSelectedSessionId(sess.id)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all duration-200 flex flex-col gap-1.5 relative overflow-hidden group ${
                        isSelected
                          ? 'bg-zinc-900/90 border-primary/40 text-white shadow-lg'
                          : 'bg-zinc-950/35 border-white/5 text-zinc-400 hover:bg-zinc-900/35 hover:border-white/10'
                      }`}
                    >
                      {/* Pulse effect for active sessions */}
                      {isActive && (
                        <div className="absolute top-2 right-2 flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-teal-500"></span>
                        </div>
                      )}

                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono font-semibold tracking-wider group-hover:text-white transition-colors">
                          {sess.id.replace('sess_', '#')}
                        </span>
                        {!isActive && (
                          <span className="text-[9px] bg-zinc-800/80 text-zinc-400 px-2 py-0.5 rounded-md border border-white/5 font-mono">
                            Done
                          </span>
                        )}
                      </div>

                      <div className="text-[10px] text-zinc-500 font-mono truncate">
                        Agent: <span className="text-zinc-300">{sess.agent_name || sess.agent_id}</span>
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-zinc-500 pt-1 border-t border-white/5 mt-1 font-mono">
                        <div className="flex items-center gap-1">
                          <Clock className="w-3 h-3 text-zinc-500" />
                          <span>{sess.duration}s</span>
                        </div>
                        <span>{new Date(sess.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Visual State Machine + CRM Variables + Logs */}
          <div className="lg:col-span-3 space-y-6">
            
            {/* 1. Visual State Machine Flowchart */}
            <Card className="bg-zinc-950/20 border-white/5 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-[250px] h-[250px] rounded-full bg-primary/5 blur-[80px] pointer-events-none -z-10" />
              <CardHeader className="pb-4">
                <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-primary" />
                  Turn-Taking State Machine Flow
                </CardTitle>
                <CardDescription className="text-xs text-zinc-400">
                  Follow the pipeline progression dynamically driven by structured Gemini decisions.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-6">
                
                {/* Flow Nodes Map (Horizontal/Vertical) */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-y-4 md:gap-y-0 relative">
                  
                  {/* Connecting lines - background */}
                  <div className="absolute left-6 right-6 top-7 h-[2px] bg-zinc-850/60 hidden md:block -z-10" />
                  
                  {/* Glowing progress line overlay */}
                  {activeIndex >= 0 && (
                    <motion.div 
                      className="absolute left-6 top-7 h-[2px] bg-gradient-to-r from-primary to-teal-400 hidden md:block -z-10"
                      initial={{ width: 0 }}
                      animate={{ width: `${(activeIndex / (ORCHESTRATION_STATES.length - 1)) * 95}%` }}
                      transition={{ duration: 0.6, ease: 'easeInOut' }}
                    />
                  )}

                  {ORCHESTRATION_STATES.map((state, index) => {
                    const status = getStepStatus(state.name);
                    const StepIcon = state.icon;

                    return (
                      <div key={state.name} className="flex md:flex-col items-center gap-4 md:gap-2 z-10 text-left md:text-center md:flex-1 relative">
                        
                        {/* Glow and Pulse animation on Active step */}
                        <div className="relative">
                          {status === 'active' && (
                            <span className="absolute -inset-2 rounded-full bg-teal-400/25 blur-md animate-pulse"></span>
                          )}

                          <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center transition-all duration-300 ${
                            status === 'active'
                              ? 'bg-zinc-900 border-teal-400 text-teal-400 shadow-[0_0_15px_rgba(45,212,191,0.35)] scale-110'
                              : status === 'completed'
                              ? 'bg-zinc-900 border-primary/45 text-primary'
                              : 'bg-zinc-950/80 border-white/5 text-zinc-650'
                          }`}>
                            <StepIcon className={`w-5 h-5 ${status === 'active' ? 'animate-pulse' : ''}`} />
                          </div>

                          {/* Order index indicator */}
                          <span className={`absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full border text-[10px] font-mono flex items-center justify-center ${
                            status === 'active'
                              ? 'bg-teal-400 border-teal-500 text-zinc-950 font-bold'
                              : status === 'completed'
                              ? 'bg-zinc-900 border-primary/20 text-primary'
                              : 'bg-zinc-950 border-white/5 text-zinc-600'
                          }`}>
                            {index + 1}
                          </span>
                        </div>

                        {/* Title & Description */}
                        <div className="flex flex-col md:items-center">
                          <span className={`text-xs font-semibold ${
                            status === 'active' 
                              ? 'text-teal-400' 
                              : status === 'completed' 
                              ? 'text-zinc-200' 
                              : 'text-zinc-550'
                          }`}>
                            {state.name}
                          </span>
                          <span className="text-[9px] text-zinc-500 font-mono hidden md:block max-w-[90px] mx-auto mt-0.5 leading-tight">
                            {state.description}
                          </span>
                        </div>

                        {/* Vertical line indicator on mobile */}
                        {index < ORCHESTRATION_STATES.length - 1 && (
                          <div className="h-6 w-[2px] bg-zinc-800 md:hidden ml-6 mt-1" />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* State Machine Status Banner */}
                {sessionDetail && (
                  <div className="mt-8 p-3 rounded-xl border border-teal-500/10 bg-teal-500/5 flex items-center justify-between text-xs text-teal-400 font-mono">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-teal-400 animate-ping" />
                      <span>Active State Machine Node: <strong className="uppercase">{sessionDetail.currentState}</strong></span>
                    </div>
                    <span>Detected Intent: <strong>{sessionDetail.currentIntent || 'None'}</strong></span>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* 2. Content Row: CRM Variables + Active Agent */}
            <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
              
              {/* CRM Live Variables (3 cols) */}
              <Card className="md:col-span-3 bg-zinc-950/20 border-white/5">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                    <Database className="w-4 h-4 text-zinc-400" />
                    CRM Variable Extraction ({sessionDetail ? Object.keys(sessionDetail.sessionVariables).length : 0})
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-500">
                    Live variables extracted and mapped to customer profile during conversation.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {!sessionDetail || Object.keys(sessionDetail.sessionVariables).length === 0 ? (
                    <div className="py-8 text-center text-xs text-zinc-550 italic border border-dashed border-white/5 rounded-xl font-mono">
                      No parameters extracted yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {Object.entries(sessionDetail.sessionVariables).map(([key, val]) => (
                        <div 
                          key={key}
                          className="p-3.5 rounded-xl bg-zinc-900/30 border border-white/5 flex flex-col gap-1.5"
                        >
                          <span className="text-[10px] text-zinc-500 font-mono tracking-wider uppercase font-semibold">
                            {key.replace(/([A-Z])/g, ' $1').trim()}
                          </span>
                          <span className="text-xs font-semibold text-teal-400 truncate font-mono">
                            {String(val)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Selected Agent & Context Card (2 cols) */}
              <Card className="md:col-span-2 bg-zinc-950/20 border-white/5">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                    <Bot className="w-4 h-4 text-zinc-400" />
                    Routing Target Agent
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-500">
                    Agent selected by central brain for processing.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {sessionDetail ? (
                    <div className="p-4 rounded-xl border border-primary/20 bg-zinc-950/50 space-y-3 relative overflow-hidden group">
                      <div className="absolute top-0 right-0 w-[120px] h-[120px] rounded-full bg-primary/5 blur-[40px] pointer-events-none" />
                      
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl grad-primary flex items-center justify-center text-white font-bold">
                          <Bot className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                            {sessionDetail.chosenAgentId === 'default' ? 'Alex (Sales Agent)' : sessionDetail.chosenAgentId}
                          </h4>
                          <span className="text-[10px] font-mono text-zinc-500">Target Persona Assigned</span>
                        </div>
                      </div>

                      <div className="text-[11px] text-zinc-400 leading-relaxed font-mono bg-zinc-900/60 p-2.5 rounded-lg border border-white/5">
                        State transitions and dynamic tool calls will execute under this persona guidelines.
                      </div>
                    </div>
                  ) : (
                    <div className="py-8 text-center text-xs text-zinc-550 italic border border-dashed border-white/5 rounded-xl">
                      Select a session to view target agent
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* 3. Routing logs & audit trail (turn-by-turn) */}
            <Card className="bg-zinc-950/20 border-white/5">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-zinc-400" />
                  Routing Logs & Decision Audit Trail
                </CardTitle>
                <CardDescription className="text-xs text-zinc-500">
                  Detailed structured step-by-step logic detailing user input routing.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-white/5">
                  {logs.length === 0 ? (
                    <div className="py-12 text-center text-xs text-zinc-550 italic font-mono">
                      No orchestration turns logged yet for this session.
                    </div>
                  ) : (
                    logs.map((log, index) => (
                      <div key={log.id || index} className="p-5 space-y-4 hover:bg-zinc-900/10 transition-colors">
                        
                        {/* User Input row */}
                        <div className="flex items-start gap-3">
                          <div className="w-6 h-6 rounded-full bg-zinc-900 border border-white/10 flex items-center justify-center text-zinc-400 mt-0.5 text-xs font-bold">
                            <User className="w-3.5 h-3.5" />
                          </div>
                          <div className="space-y-1">
                            <span className="text-[10px] text-zinc-550 font-mono uppercase tracking-wider font-semibold">User Speech / Text</span>
                            <p className="text-xs font-medium text-zinc-200 leading-relaxed">{log.userInput}</p>
                          </div>
                        </div>

                        {/* Middle Routing Logic Badges */}
                        <div className="flex flex-wrap items-center gap-3 pl-9">
                          
                          {/* Intent Badge */}
                          <div className="flex items-center gap-1.5 bg-purple-500/10 text-purple-400 border border-purple-500/20 px-2.5 py-1 rounded-lg text-[10px] font-mono">
                            <Sparkles className="w-3 h-3" />
                            <span>Intent: <strong>{log.intentDetected}</strong></span>
                          </div>

                          {/* Agent Chosen Badge */}
                          <div className="flex items-center gap-1.5 bg-blue-500/10 text-blue-400 border border-blue-500/20 px-2.5 py-1 rounded-lg text-[10px] font-mono">
                            <Bot className="w-3 h-3" />
                            <span>Route: <strong>{log.agentChosen}</strong></span>
                          </div>

                          {/* Tool Invocation logs */}
                          {log.toolInvoked && (
                            <div className="flex items-center gap-1.5 bg-amber-500/10 text-amber-400 border border-amber-500/20 px-2.5 py-1 rounded-lg text-[10px] font-mono">
                              <Zap className="w-3 h-3 animate-bounce" />
                              <span>Tool Call: <strong>{log.toolInvoked}</strong></span>
                            </div>
                          )}
                        </div>

                        {/* Tool Result if present */}
                        {log.toolResult && (
                          <div className="ml-9 p-3 rounded-xl border border-amber-500/10 bg-amber-500/5 text-xs text-amber-400/90 font-mono space-y-1 flex items-start gap-2">
                            <Cpu className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                            <div>
                              <div className="text-[10px] text-amber-500/70 uppercase font-semibold">Tool Execution Output:</div>
                              <div className="text-xs">{log.toolResult}</div>
                            </div>
                          </div>
                        )}

                        {/* AI Response row */}
                        <div className="flex items-start gap-3 pl-9 border-t border-white/5 pt-3 mt-3">
                          <div className="w-6 h-6 rounded-full grad-primary flex items-center justify-center text-white mt-0.5 text-xs font-bold shadow-md shadow-primary/20">
                            <Bot className="w-3 h-3" />
                          </div>
                          <div className="space-y-1">
                            <span className="text-[10px] text-zinc-550 font-mono uppercase tracking-wider font-semibold">Agent Voice Response</span>
                            <p className="text-xs font-medium text-teal-350 leading-relaxed italic">"{log.aiResponse}"</p>
                          </div>
                        </div>

                        {/* Timestamp row */}
                        <div className="text-[9px] text-zinc-650 text-right font-mono">
                          {new Date(log.createdAt).toLocaleString()}
                        </div>

                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

          </div>

        </div>
      )}
    </div>
  );
}
