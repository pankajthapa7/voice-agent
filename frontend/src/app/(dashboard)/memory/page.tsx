'use client';

import React, { useState, useEffect } from 'react';
import { 
  Brain, 
  Trash2, 
  Plus, 
  RefreshCw,
  Sparkles,
  Search,
  MessageSquare
} from 'lucide-react';
import { api, Agent, Memory } from '@/lib/api';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

export default function MemoryPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  
  const [memories, setMemories] = useState<Memory[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMemories, setLoadingMemories] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  
  // New memory input
  const [newFact, setNewFact] = useState('');
  const [addingFact, setAddingFact] = useState(false);

  useEffect(() => {
    fetchAgents();
  }, []);

  const fetchAgents = async () => {
    try {
      const list = await api.getAgents();
      setAgents(list);
      if (list.length > 0) {
        setSelectedAgent(list[0]);
        fetchMemories(list[0].id);
      } else {
        setLoading(false);
      }
    } catch (err) {
      console.error('Failed to fetch agents:', err);
      setLoading(false);
    }
  };

  const fetchMemories = async (agentId: string) => {
    setLoadingMemories(true);
    try {
      const data = await api.getAgentMemories(agentId);
      setMemories(data);
    } catch (err) {
      console.error('Failed to load agent memories:', err);
    } finally {
      setLoadingMemories(false);
      setLoading(false);
    }
  };

  const handleSelectAgent = (agent: Agent) => {
    setSelectedAgent(agent);
    fetchMemories(agent.id);
  };

  const handleDeleteFact = async (memoryId: string) => {
    if (!confirm('Are you sure you want the agent to forget this fact?')) return;
    try {
      await api.deleteMemory(memoryId);
      setMemories(memories.filter(m => m.id !== memoryId));
    } catch (err) {
      console.error('Failed to delete memory fact:', err);
    }
  };

  const handleAddFact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgent || !newFact.trim()) return;
    setAddingFact(true);
    try {
      const added = await api.addMemory(selectedAgent.id, newFact);
      setMemories([added, ...memories]);
      setNewFact('');
    } catch (err) {
      console.error('Failed to add memory fact:', err);
    } finally {
      setAddingFact(false);
    }
  };

  const filteredMemories = memories.filter(m => 
    m.fact.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center py-20">
        <div className="w-10 h-10 rounded-full border-4 border-t-primary border-zinc-800 animate-spin" />
        <span className="text-xs text-zinc-400 mt-3 font-mono">Loading long-term memory logs...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Brain className="w-6 h-6 text-primary" />
            Agent Memories
          </h1>
          <p className="text-zinc-400 text-xs mt-1">
            Browse and manage facts extracted automatically by the AI provider in the background of voice calls.
          </p>
        </div>
        
        {selectedAgent && (
          <button 
            onClick={() => fetchMemories(selectedAgent.id)}
            disabled={loadingMemories}
            className="p-2 border border-card-border rounded-xl bg-zinc-950 text-zinc-400 hover:text-white hover:bg-zinc-900 transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loadingMemories ? 'animate-spin' : ''}`} />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Left Side: Selector list */}
        <div className="lg:col-span-1 space-y-4">
          <Card className="border-white/5">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Select Agent Persona</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {agents.length === 0 ? (
                <div className="text-center py-8 text-xs text-zinc-550 italic">No agents created.</div>
              ) : (
                agents.map((a) => {
                  const active = selectedAgent?.id === a.id;
                  return (
                    <div 
                      key={a.id}
                      onClick={() => handleSelectAgent(a)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all duration-200 flex items-center justify-between ${
                        active 
                          ? 'bg-zinc-900 border-primary/45 text-white' 
                          : 'bg-zinc-950/20 border-card-border/50 text-zinc-450 hover:bg-zinc-900/40 hover:border-white/10'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-white">{a.name}</div>
                        <div className="text-[10px] text-zinc-500 mt-1 font-mono">{a.model}</div>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Side: Memory Facts list */}
        <div className="lg:col-span-3 space-y-4">
          {selectedAgent ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* List of facts */}
              <div className="lg:col-span-2 space-y-4">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 w-4 h-4 text-zinc-500" />
                  <input 
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search facts..."
                    className="w-full bg-zinc-950 border border-card-border/80 rounded-xl pl-9 pr-4 py-2 text-xs text-white focus:outline-none focus:border-primary"
                  />
                </div>

                <Card className="border-white/5">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm">Learnt Facts Database</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                    {loadingMemories ? (
                      <div className="flex flex-col items-center justify-center py-12 space-y-2">
                        <div className="w-6 h-6 rounded-full border-2 border-t-primary border-zinc-800 animate-spin" />
                        <span className="text-[10px] text-zinc-500">Querying memories...</span>
                      </div>
                    ) : filteredMemories.length === 0 ? (
                      <div className="text-center py-12 text-xs text-zinc-550 italic border border-dashed border-card-border rounded-xl">
                        No facts extracted yet. Connect a telephone session to populate automatically.
                      </div>
                    ) : (
                      filteredMemories.map((m) => (
                        <div 
                          key={m.id}
                          className="p-3.5 rounded-xl border border-card-border/60 bg-zinc-950/20 flex justify-between items-start gap-4 transition-all hover:border-white/10"
                        >
                          <div className="flex items-start gap-3">
                            <span className="text-sm shrink-0 mt-0.5">🧠</span>
                            <div>
                              <p className="text-xs text-zinc-200 leading-relaxed font-medium">{m.fact}</p>
                              <div className="text-[9px] font-mono text-zinc-550 mt-2">
                                Scope: {m.user_key} • Date: {new Date(m.created_at).toLocaleDateString()}
                              </div>
                            </div>
                          </div>
                          
                          <button 
                            onClick={() => handleDeleteFact(m.id)}
                            className="p-1.5 border border-card-border bg-zinc-950/40 rounded-lg text-zinc-550 hover:text-red-400 hover:border-red-500/30 transition-all"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Add manual fact */}
              <div className="lg:col-span-1">
                <Card className="border-white/5">
                  <form onSubmit={handleAddFact}>
                    <CardHeader>
                      <CardTitle className="text-sm">Inject Memory Fact</CardTitle>
                      <CardDescription>
                        Directly add a background preference fact about the user.
                      </CardDescription>
                    </CardHeader>
                    
                    <CardContent className="space-y-4">
                      <div>
                        <textarea 
                          value={newFact}
                          onChange={(e) => setNewFact(e.target.value)}
                          rows={4}
                          className="w-full bg-zinc-950 border border-card-border/80 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-primary leading-relaxed"
                          placeholder="e.g. User runs call centers on AWS. Prefers email follow-ups over telephone calls."
                          required
                        />
                      </div>
                      
                      <button 
                        type="submit"
                        disabled={addingFact}
                        className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl grad-primary text-white font-semibold text-xs transition-all disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Inject Fact</span>
                      </button>
                    </CardContent>
                  </form>
                </Card>
              </div>
            </div>
          ) : (
            <div className="text-center py-20 text-xs text-zinc-500 italic border border-dashed border-card-border rounded-2xl glass">
              Please create an agent first in the Voice Agents tab to track memories.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
