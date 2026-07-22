'use client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { 
  PhoneCall, 
  MessageSquare, 
  Clock, 
  Cpu, 
  Database, 
  Brain, 
  Award,
  RefreshCw,
  Sparkles
} from 'lucide-react';
import { api, Agent, DashboardStats } from '@/lib/api';
import VoiceSimulator from '@/components/voice-simulator';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = async () => {
    try {
      const fetchedStats = await api.getDashboardStats();
      const fetchedAgents = await api.getAgents();
      setStats(fetchedStats);
      setAgents(fetchedAgents);
      
      // Default select first agent if none selected
      if (fetchedAgents.length > 0 && !selectedAgent) {
        setSelectedAgent(fetchedAgents[0]);
      }
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const handleCallEnded = () => {
    // Refresh stats when call finishes to reflect new messages/duration/memories
    fetchData();
  };

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center py-20 space-y-4">
        <div className="w-12 h-12 rounded-full border-4 border-t-primary border-zinc-800 animate-spin" />
        <span className="text-sm text-zinc-400 font-mono">Loading Vocalist dashboard telemetry...</span>
      </div>
    );
  }

  // Grid container configurations
  const containerVariants = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: {
        staggerChildren: 0.05
      }
    }
  };

  const itemVariants = {
    hidden: { y: 15, opacity: 0 },
    show: { y: 0, opacity: 1 }
  };

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-primary animate-pulse" />
            Dashboard
          </h1>
          <p className="text-zinc-400 text-xs mt-1">
            Real-time operations, analytics, and interactive simulation environment.
          </p>
        </div>
        <button 
          onClick={handleRefresh}
          disabled={refreshing}
          className="flex items-center gap-2 text-xs font-medium px-4 py-2.5 rounded-xl border border-card-border bg-zinc-950 text-zinc-300 hover:text-white hover:bg-zinc-900 transition-all disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Refresh Console</span>
        </button>
      </div>

      {/* Metrics Cards Grid */}
      <motion.div 
        variants={containerVariants}
        initial="hidden"
        animate="show"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {/* Metric 1: Total Conversations */}
        <motion.div variants={itemVariants}>
          <Card className="p-5 border-white/5 relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-24 h-24 rounded-full bg-primary/5 blur-xl group-hover:bg-primary/10 transition-all duration-500" />
            <div className="flex justify-between items-start">
              <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">Total Conversations</span>
              <MessageSquare className="w-4 h-4 text-primary" />
            </div>
            <div className="text-3xl font-bold text-white mt-3">{stats?.totalConversations ?? 0}</div>
            <div className="text-[10px] text-zinc-500 mt-2 flex items-center gap-1.5">
              <span className="text-teal-400 font-medium">↑ 12.4%</span>
              <span>vs last week</span>
            </div>
          </Card>
        </motion.div>

        {/* Metric 2: Active Sessions */}
        <motion.div variants={itemVariants}>
          <Card className="p-5 border-white/5 relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-24 h-24 rounded-full bg-emerald-500/5 blur-xl group-hover:bg-emerald-500/10 transition-all duration-500" />
            <div className="flex justify-between items-start">
              <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">Active Sessions</span>
              <PhoneCall className="w-4 h-4 text-emerald-400 animate-pulse" />
            </div>
            <div className="text-3xl font-bold text-white mt-3">{stats?.activeSessions ?? 0}</div>
            <div className="text-[10px] text-zinc-500 mt-2 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
              <span className="text-emerald-400">Live Simulator active</span>
            </div>
          </Card>
        </motion.div>

        {/* Metric 3: Response Time */}
        <motion.div variants={itemVariants}>
          <Card className="p-5 border-white/5 relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-24 h-24 rounded-full bg-yellow-500/5 blur-xl group-hover:bg-yellow-500/10 transition-all duration-500" />
            <div className="flex justify-between items-start">
              <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">Avg Response Time</span>
              <Clock className="w-4 h-4 text-yellow-400" />
            </div>
            <div className="text-3xl font-bold text-white mt-3">
              {stats?.averageResponseTime ?? 0}
              <span className="text-sm font-normal text-zinc-400 ml-1">ms</span>
            </div>
            <div className="text-[10px] text-zinc-500 mt-2 flex items-center gap-1.5">
              <span className="text-teal-400 font-medium">↓ 15ms</span>
              <span>SLA Target: 800ms</span>
            </div>
          </Card>
        </motion.div>

        {/* Metric 4: Success Ratio / SLA */}
        <motion.div variants={itemVariants}>
          <Card className="p-5 border-white/5 relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-24 h-24 rounded-full bg-indigo-500/5 blur-xl group-hover:bg-indigo-500/10 transition-all duration-500" />
            <div className="flex justify-between items-start">
              <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">Agent SLA Score</span>
              <Award className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="text-3xl font-bold text-white mt-3">
              {stats?.performanceScore ?? 98.4}
              <span className="text-sm font-normal text-zinc-400 ml-0.5">%</span>
            </div>
            <div className="text-[10px] text-zinc-500 mt-2 flex items-center gap-1.5">
              <span className="text-teal-400 font-medium">99.2%</span>
              <span>Call completion SLA</span>
            </div>
          </Card>
        </motion.div>
      </motion.div>

      {/* Main Workspace split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column: Agent selector / details */}
        <div className="lg:col-span-1 space-y-5">
          <Card className="border-white/5">
            <CardHeader>
              <CardTitle>Select Agent Persona</CardTitle>
              <CardDescription>
                Toggle the active speaker persona profile loaded by the simulator.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {agents.length === 0 ? (
                <div className="text-xs text-zinc-500 italic p-4 text-center border border-dashed border-card-border rounded-xl">
                  No agents found. Create one in the Voice Agents tab!
                </div>
              ) : (
                agents.map((agent) => {
                  const isSelected = selectedAgent?.id === agent.id;
                  return (
                    <div 
                      key={agent.id}
                      onClick={() => setSelectedAgent(agent)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all duration-200 flex items-center justify-between ${
                        isSelected 
                          ? 'bg-primary/10 border-primary/40 text-white' 
                          : 'bg-zinc-950/30 border-card-border/50 text-zinc-400 hover:bg-zinc-900/50 hover:border-white/10'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-white">{agent.name}</div>
                        <div className="text-[10px] text-zinc-400 mt-1 font-mono">{agent.model} • Voice: {agent.voice}</div>
                      </div>
                      <div className={`w-2.5 h-2.5 rounded-full ${isSelected ? 'bg-primary' : 'bg-transparent'}`} />
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          {/* Integration stats */}
          <Card className="border-white/5">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Platform Integrations</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-between items-center text-xs">
                <div className="flex items-center gap-2 text-zinc-400">
                  <Cpu className="w-4 h-4 text-purple-400" />
                  <span>Tool call Executions</span>
                </div>
                <span className="font-mono font-medium text-white">{stats?.toolExecutions ?? 0}</span>
              </div>

              <div className="flex justify-between items-center text-xs">
                <div className="flex items-center gap-2 text-zinc-400">
                  <Database className="w-4 h-4 text-teal-400" />
                  <span>Knowledge bases mapped</span>
                </div>
                <span className="font-mono font-medium text-white">{stats?.knowledgeBaseUsage ?? 0} synced</span>
              </div>

              <div className="flex justify-between items-center text-xs">
                <div className="flex items-center gap-2 text-zinc-400">
                  <Brain className="w-4 h-4 text-pink-400" />
                  <span>Configured AI Personas</span>
                </div>
                <span className="font-mono font-medium text-white">{stats?.agentCount ?? 0} active</span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right column: Interactive simulator */}
        <div className="lg:col-span-2">
          <VoiceSimulator 
            activeAgent={selectedAgent}
            onCallEnded={handleCallEnded}
          />
        </div>
      </div>
    </div>
  );
}
