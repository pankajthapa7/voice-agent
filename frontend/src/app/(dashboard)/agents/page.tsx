'use client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { 
  Mic, 
  Plus, 
  Trash2, 
  Edit3, 
  Save, 
  Settings2, 
  Wrench, 
  FileText 
} from 'lucide-react';
import { api, Agent } from '@/lib/api';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Selection and edit states
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  
  // Form states
  const [name, setName] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [voice, setVoice] = useState('en-US-Journey-F');
  const [temperature, setTemperature] = useState(0.7);
  const [model, setModel] = useState('gemini-2.5-flash');
  const [tools, setTools] = useState<string[]>([]);

  useEffect(() => {
    fetchAgents();
  }, []);

  const fetchAgents = async () => {
    setLoading(true);
    try {
      const list = await api.getAgents();
      setAgents(list);
      if (list.length > 0) {
        selectAgent(list[0]);
      }
    } catch (err) {
      console.error('Failed to load agents:', err);
    } finally {
      setLoading(false);
    }
  };

  const selectAgent = (agent: Agent) => {
    setSelectedAgent(agent);
    setIsEditing(false);
    setIsCreating(false);
    
    // Set form fields
    setName(agent.name);
    setSystemPrompt(agent.systemPrompt || (agent as any).system_prompt || '');
    setVoice(agent.voice);
    setTemperature(agent.temperature);
    setModel(agent.model);
    
    // Support parsing backend keys
    let tList: string[] = [];
    if (Array.isArray(agent.tools)) {
      tList = agent.tools;
    } else if (typeof agent.tools === 'string') {
      try { tList = JSON.parse(agent.tools); } catch {}
    }
    setTools(tList);
  };

  const handleCreateNew = () => {
    setIsCreating(true);
    setIsEditing(true);
    setSelectedAgent(null);
    
    // Clear form fields
    setName('New Voice Agent');
    setSystemPrompt('You are a helpful virtual voice assistant. Keep answers short.');
    setVoice('en-US-Journey-F');
    setTemperature(0.7);
    setModel('gemini-2.5-flash');
    setTools([]);
  };

  const handleToolToggle = (toolName: string) => {
    if (tools.includes(toolName)) {
      setTools(tools.filter(t => t !== toolName));
    } else {
      setTools([...tools, toolName]);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !systemPrompt) return;

    try {
      if (isCreating) {
        const newAgent = await api.createAgent({
          name,
          systemPrompt,
          voice,
          temperature,
          tools,
          model,
        });
        setAgents([newAgent, ...agents]);
        selectAgent(newAgent);
      } else if (selectedAgent) {
        const updated = await api.updateAgent(selectedAgent.id, {
          name,
          systemPrompt,
          voice,
          temperature,
          tools,
          model,
        });
        setAgents(agents.map(a => a.id === selectedAgent.id ? updated : a));
        selectAgent(updated);
      }
    } catch (err) {
      console.error('Failed to save agent persona:', err);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this agent persona?')) return;
    try {
      await api.deleteAgent(id);
      const remaining = agents.filter(a => a.id !== id);
      setAgents(remaining);
      if (remaining.length > 0) {
        selectAgent(remaining[0]);
      } else {
        setSelectedAgent(null);
        setIsEditing(false);
      }
    } catch (err) {
      console.error('Failed to delete agent:', err);
    }
  };

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center py-20">
        <div className="w-10 h-10 rounded-full border-4 border-t-primary border-zinc-800 animate-spin" />
        <span className="text-xs text-zinc-400 mt-3 font-mono">Loading active voice profiles...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Mic className="w-6 h-6 text-primary" />
            Voice Agent Personas
          </h1>
          <p className="text-zinc-400 text-xs mt-1">
            Build, edit, and configure custom system instructions and tools for voice assistants.
          </p>
        </div>
        <button 
          onClick={handleCreateNew}
          className="flex items-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-xl grad-primary text-white hover:opacity-95 shadow-md shadow-primary/10"
        >
          <Plus className="w-4 h-4" />
          <span>New Agent</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Side: Agents List */}
        <div className="lg:col-span-1 space-y-4">
          <Card className="border-white/5">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Configured Personas</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {agents.length === 0 ? (
                <div className="text-center py-8 text-xs text-zinc-500 italic">No agents created yet.</div>
              ) : (
                agents.map((agent) => {
                  const isActive = selectedAgent?.id === agent.id;
                  return (
                    <div 
                      key={agent.id}
                      onClick={() => selectAgent(agent)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all duration-200 group flex items-center justify-between ${
                        isActive 
                          ? 'bg-zinc-900 border-primary/45 text-white' 
                          : 'bg-zinc-950/20 border-card-border/50 text-zinc-450 hover:bg-zinc-900/40 hover:border-white/10'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-white group-hover:text-primary transition-colors">{agent.name}</div>
                        <div className="text-[10px] text-zinc-500 mt-1 font-mono">{agent.model} • {agent.voice}</div>
                      </div>
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(agent.id);
                        }}
                        className="p-1.5 rounded bg-zinc-950/40 border border-card-border text-zinc-500 hover:text-red-400 hover:border-red-500/30 transition-all opacity-0 group-hover:opacity-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Side: Configuration Wizard / Form */}
        <div className="lg:col-span-2">
          {isEditing || isCreating ? (
            <Card className="border-white/5">
              <form onSubmit={handleSave}>
                <CardHeader>
                  <CardTitle>{isCreating ? 'Create New Voice Persona' : `Configure: ${name}`}</CardTitle>
                  <CardDescription>
                    Tweak model parameters, voices, system routing prompts, and API tools.
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Name field */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] uppercase font-mono text-zinc-400 mb-1.5">Agent Name</label>
                      <input 
                        type="text" 
                        value={name} 
                        onChange={(e) => setName(e.target.value)} 
                        className="w-full bg-zinc-950 border border-card-border/80 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-primary"
                        placeholder="Customer Service Agent"
                        required
                      />
                    </div>

                    {/* Model drop down */}
                    <div>
                      <label className="block text-[10px] uppercase font-mono text-zinc-400 mb-1.5">AI Engine Model</label>
                      <select 
                        value={model} 
                        onChange={(e) => setModel(e.target.value)}
                        className="w-full bg-zinc-950 border border-card-border/80 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-primary"
                      >
                        <option value="gemini-2.5-flash">Google Gemini 2.5 Flash (Default)</option>
                        <option value="gpt-4o">OpenAI GPT-4o (Stub)</option>
                        <option value="claude-3-5-sonnet">Anthropic Claude 3.5 Sonnet (Stub)</option>
                      </select>
                    </div>
                  </div>

                  {/* System Instruction Prompt */}
                  <div>
                    <label className="block text-[10px] uppercase font-mono text-zinc-400 mb-1.5">System Prompt Instructions</label>
                    <textarea 
                      value={systemPrompt} 
                      onChange={(e) => setSystemPrompt(e.target.value)} 
                      rows={5}
                      className="w-full bg-zinc-950 border border-card-border/80 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-primary leading-relaxed"
                      placeholder="You are Jordan, a customer billing representative..."
                      required
                    />
                  </div>

                  {/* Voice and parameters block */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] uppercase font-mono text-zinc-400 mb-1.5">Voice Accent Style</label>
                      <select 
                        value={voice} 
                        onChange={(e) => setVoice(e.target.value)}
                        className="w-full bg-zinc-950 border border-card-border/80 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-primary"
                      >
                        <option value="en-US-Journey-F">US Journey Female (en-US)</option>
                        <option value="en-US-Journey-M">US Journey Male (en-US)</option>
                        <option value="en-GB-Wavenet-B">UK Wavenet Male (en-GB)</option>
                        <option value="en-AU-Neural-A">AU Neural Female (en-AU)</option>
                      </select>
                    </div>

                    <div>
                      <div className="flex justify-between items-center mb-1.5">
                        <label className="block text-[10px] uppercase font-mono text-zinc-400">Temperature: {temperature}</label>
                        <span className="text-[10px] text-zinc-500 font-mono">Balanced</span>
                      </div>
                      <input 
                        type="range" 
                        min="0" 
                        max="1" 
                        step="0.1" 
                        value={temperature} 
                        onChange={(e) => setTemperature(parseFloat(e.target.value))}
                        className="w-full accent-primary bg-zinc-950 py-2"
                      />
                    </div>
                  </div>

                  {/* Tools checklist block */}
                  <div className="pt-2">
                    <label className="block text-[10px] uppercase font-mono text-zinc-400 mb-2.5 flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5 text-zinc-500" />
                      Function Calling / Agent Tools
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        { key: 'CreateTicket', label: 'Create Support Ticket', desc: 'Auto-creates customer tickets' },
                        { key: 'BookAppointment', label: 'Book Appointment', desc: 'Schedules sales call calendar' },
                        { key: 'CheckStatus', label: 'Check Order Status', desc: 'Checks logistics/system health' }
                      ].map((t) => {
                        const checked = tools.includes(t.key);
                        return (
                          <div 
                            key={t.key}
                            onClick={() => handleToolToggle(t.key)}
                            className={`p-3 rounded-xl border cursor-pointer select-none transition-all flex flex-col justify-between ${
                              checked 
                                ? 'bg-primary/5 border-primary/40 text-white' 
                                : 'bg-zinc-950 border-card-border/80 text-zinc-400 hover:bg-zinc-900/35'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-white">{t.label}</span>
                              <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center text-[8px] ${
                                checked ? 'bg-primary border-primary text-white' : 'border-card-border'
                              }`}>
                                {checked && '✓'}
                              </span>
                            </div>
                            <span className="text-[9px] text-zinc-500 mt-2">{t.desc}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </CardContent>

                <div className="p-5 border-t border-card-border/40 flex items-center justify-end gap-3 bg-zinc-950/20">
                  <button 
                    type="button" 
                    onClick={() => {
                      setIsEditing(false);
                      setIsCreating(false);
                      if (selectedAgent) selectAgent(selectedAgent);
                    }}
                    className="px-4 py-2 rounded-xl border border-card-border text-xs text-zinc-350 hover:bg-zinc-900 transition-colors"
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit"
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl grad-primary text-white text-xs font-bold hover:opacity-95 shadow-md shadow-primary/10"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Persona</span>
                  </button>
                </div>
              </form>
            </Card>
          ) : selectedAgent ? (
            /* Selected Agent Readonly View */
            <Card className="border-white/5">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>{selectedAgent.name}</CardTitle>
                  <CardDescription>
                    ID: {selectedAgent.id} • Status: <span className="text-emerald-400 font-medium">Active</span>
                  </CardDescription>
                </div>
                <button 
                  onClick={() => setIsEditing(true)}
                  className="flex items-center gap-1 text-xs px-3.5 py-2 border border-card-border rounded-xl bg-zinc-950 text-zinc-300 hover:text-white hover:bg-zinc-900 transition-all"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Persona</span>
                </button>
              </CardHeader>

              <CardContent className="space-y-5">
                <div>
                  <div className="text-[10px] uppercase font-mono text-zinc-500 mb-1">System Instructions Prompt</div>
                  <div className="p-3 bg-zinc-950/80 border border-card-border/50 rounded-xl text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap">
                    {selectedAgent.systemPrompt || (selectedAgent as any).system_prompt}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <div className="text-[10px] uppercase font-mono text-zinc-500 mb-1">Voice Style</div>
                    <div className="text-xs text-white font-medium">{selectedAgent.voice}</div>
                  </div>

                  <div>
                    <div className="text-[10px] uppercase font-mono text-zinc-500 mb-1">Temperature</div>
                    <div className="text-xs text-white font-medium">{selectedAgent.temperature}</div>
                  </div>

                  <div>
                    <div className="text-[10px] uppercase font-mono text-zinc-500 mb-1">Engine model</div>
                    <div className="text-xs text-white font-medium">{selectedAgent.model}</div>
                  </div>

                  <div>
                    <div className="text-[10px] uppercase font-mono text-zinc-500 mb-1">Status</div>
                    <div className="text-xs text-emerald-400 font-medium">Ready</div>
                  </div>
                </div>

                <div>
                  <div className="text-[10px] uppercase font-mono text-zinc-500 mb-2">Available tools calling</div>
                  <div className="flex gap-2">
                    {tools.length === 0 ? (
                      <span className="text-[10px] text-zinc-500 italic">No tools activated for this agent.</span>
                    ) : (
                      tools.map(tool => (
                        <span key={tool} className="px-2.5 py-1 rounded bg-zinc-950 border border-card-border/60 text-zinc-300 font-mono text-[9px]">
                          🧰 {tool}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="text-center py-20 text-xs text-zinc-500 italic border border-dashed border-card-border rounded-2xl glass">
              Select or create an agent persona to configure.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
