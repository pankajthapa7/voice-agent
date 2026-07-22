'use client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { 
  GitBranch, 
  Plus, 
  Trash2, 
  HelpCircle,
  Play,
  Save,
  Network,
  Activity
} from 'lucide-react';
import { api, Workflow } from '@/lib/api';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

export default function WorkflowsPage() {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedWf, setSelectedWf] = useState<Workflow | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  // Local active nodes state for visualization
  const [nodes, setNodes] = useState<any[]>([]);
  const [edges, setEdges] = useState<any[]>([]);

  useEffect(() => {
    fetchWorkflows();
  }, []);

  const fetchWorkflows = async () => {
    try {
      const data = await api.getWorkflows();
      setWorkflows(data);
      if (data.length > 0) {
        selectWorkflow(data[0]);
      }
    } catch (err) {
      console.error('Failed to load workflows:', err);
    } finally {
      setLoading(false);
    }
  };

  const selectWorkflow = (wf: Workflow) => {
    setSelectedWf(wf);
    setName(wf.name);
    setDescription(wf.description || '');
    setNodes(wf.nodes || []);
    setEdges(wf.edges || []);
    setIsEditing(false);
  };

  const handleCreateNew = () => {
    const defaultNodes = [
      { id: '1', type: 'input', data: { label: 'Inbound Customer Call' }, position: { x: 200, y: 15 } },
      { id: '2', type: 'default', data: { label: 'Detect Intent (AI Classifier)' }, position: { x: 200, y: 100 } },
      { id: '3', type: 'default', data: { label: 'Execute Context Sync' }, position: { x: 200, y: 190 } },
      { id: '4', type: 'output', data: { label: 'Call Resolution & Memory Update' }, position: { x: 200, y: 280 } },
    ];
    const defaultEdges = [
      { id: 'e1-2', source: '1', target: '2' },
      { id: 'e2-3', source: '2', target: '3' },
      { id: 'e3-4', source: '3', target: '4' },
    ];

    setSelectedWf(null);
    setName('New Call Route');
    setDescription('Visual flow for resolving inquiries.');
    setNodes(defaultNodes);
    setEdges(defaultEdges);
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (!name) return;
    try {
      if (selectedWf) {
        // Update
        const updated = await api.updateWorkflow(selectedWf.id, { name, description, nodes, edges });
        setWorkflows(workflows.map(w => w.id === selectedWf.id ? updated : w));
        selectWorkflow(updated);
      } else {
        // Create
        const created = await api.createWorkflow({ name, description, nodes, edges });
        setWorkflows([created, ...workflows]);
        selectWorkflow(created);
      }
    } catch (err) {
      console.error('Failed to save workflow:', err);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this visual flow?')) return;
    try {
      await api.deleteWorkflow(id);
      const remaining = workflows.filter(w => w.id !== id);
      setWorkflows(remaining);
      if (remaining.length > 0) {
        selectWorkflow(remaining[0]);
      } else {
        setSelectedWf(null);
        setNodes([]);
        setEdges([]);
      }
    } catch (err) {
      console.error('Failed to delete workflow:', err);
    }
  };

  const addCustomNode = () => {
    const newId = (nodes.length + 1).toString();
    const lastNode = nodes[nodes.length - 1];
    const yPos = lastNode ? lastNode.position.y + 85 : 100;
    
    const newNode = {
      id: newId,
      type: 'default',
      data: { label: `Action Block #${newId}` },
      position: { x: 200, y: yPos }
    };

    const newEdge = lastNode ? {
      id: `e${lastNode.id}-${newId}`,
      source: lastNode.id,
      target: newId
    } : null;

    setNodes([...nodes, newNode]);
    if (newEdge) {
      setEdges([...edges, newEdge]);
    }
  };

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center py-20">
        <div className="w-10 h-10 rounded-full border-4 border-t-primary border-zinc-800 animate-spin" />
        <span className="text-xs text-zinc-400 mt-3 font-mono">Loading flow configurations...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <GitBranch className="w-6 h-6 text-primary" />
            Voice Workflows
          </h1>
          <p className="text-zinc-400 text-xs mt-1">
            Design decision paths and integrations triggered during customer telephone conversations.
          </p>
        </div>
        
        <button 
          onClick={handleCreateNew}
          className="flex items-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-xl grad-primary text-white hover:opacity-95 shadow-md shadow-primary/10"
        >
          <Plus className="w-4 h-4" />
          <span>New Flow</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Left Side: Workflows listing */}
        <div className="lg:col-span-1 space-y-4">
          <Card className="border-white/5">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Available Channels</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {workflows.length === 0 ? (
                <div className="text-center py-8 text-xs text-zinc-550 italic">No flows created.</div>
              ) : (
                workflows.map((wf) => {
                  const isActive = selectedWf?.id === wf.id;
                  return (
                    <div 
                      key={wf.id}
                      onClick={() => selectWorkflow(wf)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all duration-200 group flex items-center justify-between ${
                        isActive 
                          ? 'bg-zinc-900 border-primary/45 text-white' 
                          : 'bg-zinc-950/20 border-card-border/50 text-zinc-450 hover:bg-zinc-900/40 hover:border-white/10'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-white group-hover:text-primary transition-colors">{wf.name}</div>
                        <div className="text-[9px] text-zinc-500 mt-1">{nodes.length} decision nodes mapped</div>
                      </div>
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(wf.id);
                        }}
                        className="p-1.5 rounded bg-zinc-950/40 border border-card-border text-zinc-550 hover:text-red-400 hover:border-red-500/35 transition-all opacity-0 group-hover:opacity-100"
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

        {/* Right Side: Flow graph canvas */}
        <div className="lg:col-span-3 space-y-4">
          <Card className="border-white/5 flex flex-col h-full">
            <CardHeader className="border-b border-card-border/40 flex flex-row justify-between items-center bg-zinc-950/25">
              <div>
                {isEditing ? (
                  <input 
                    type="text" 
                    value={name} 
                    onChange={(e) => setName(e.target.value)}
                    className="bg-zinc-900 border border-card-border text-xs rounded px-2.5 py-1 text-white font-bold max-w-[200px]"
                  />
                ) : (
                  <CardTitle>{name || 'Routing Canvas'}</CardTitle>
                )}
                <CardDescription className="mt-1">
                  {isEditing ? (
                    <input 
                      type="text" 
                      value={description} 
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Flow description..."
                      className="bg-zinc-900 border border-card-border text-[10px] rounded px-2.5 py-1 text-zinc-400 w-full mt-1.5"
                    />
                  ) : (
                    description || 'Visual diagram mapping AI decisions.'
                  )}
                </CardDescription>
              </div>

              <div className="flex gap-2 shrink-0">
                {isEditing ? (
                  <button 
                    onClick={handleSave}
                    className="flex items-center gap-1 text-[11px] font-bold px-3 py-2 rounded-lg grad-primary text-white hover:opacity-95"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Flow</span>
                  </button>
                ) : selectedWf ? (
                  <button 
                    onClick={() => setIsEditing(true)}
                    className="flex items-center gap-1 text-[11px] font-bold px-3.5 py-2 border border-card-border rounded-lg bg-zinc-950 text-zinc-350 hover:text-white hover:bg-zinc-900"
                  >
                    <span>Edit Path</span>
                  </button>
                ) : null}
              </div>
            </CardHeader>

            <CardContent className="p-0 flex-1 relative min-h-[460px] bg-zinc-950/40 overflow-hidden flex flex-col">
              {/* Visual Grid canvas */}
              <div className="absolute inset-0 bg-grid opacity-30 pointer-events-none" />

              {/* Action buttons */}
              {isEditing && (
                <div className="absolute top-4 left-4 z-10 flex gap-2">
                  <button 
                    onClick={addCustomNode}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-primary/30 bg-primary/10 text-[10px] font-semibold text-primary hover:bg-primary/15 transition-all"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Append Action Block</span>
                  </button>
                </div>
              )}

              {nodes.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center text-zinc-550 py-20 z-10">
                  <Network className="w-12 h-12 mb-3 opacity-20" />
                  <p className="text-xs max-w-[240px]">
                    Create a new flow or select one from the list to preview routing decision trees.
                  </p>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 overflow-y-auto space-y-9 relative z-10">
                  {nodes.map((node, index) => {
                    const isInput = node.type === 'input';
                    const isOutput = node.type === 'output';
                    return (
                      <React.Fragment key={node.id}>
                        {/* Node Card */}
                        <motion.div 
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.3, delay: index * 0.05 }}
                          className={`w-64 p-4 rounded-xl border relative shadow-md ${
                            isInput ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-300' :
                            isOutput ? 'bg-purple-500/10 border-purple-500/30 text-purple-300' :
                            'bg-zinc-950 border-card-border/80 text-white'
                          }`}
                        >
                          <div className="flex justify-between items-start">
                            <span className="text-[8px] font-mono text-zinc-500 uppercase tracking-widest">
                              {isInput ? 'INBOUND TRIGGERS' : isOutput ? 'CALL FINALIZATION' : `DECISION NODE #${node.id}`}
                            </span>
                            <span className={`w-1.5 h-1.5 rounded-full ${
                              isInput ? 'bg-indigo-400' : isOutput ? 'bg-purple-400' : 'bg-zinc-400'
                            }`} />
                          </div>
                          
                          {isEditing ? (
                            <input 
                              type="text" 
                              value={node.data.label} 
                              onChange={(e) => {
                                const label = e.target.value;
                                setNodes(nodes.map(n => n.id === node.id ? { ...n, data: { ...n.data, label } } : n));
                              }}
                              className="w-full bg-zinc-900 border border-card-border text-xs rounded px-2 py-1 text-white font-medium mt-2 focus:outline-none focus:border-primary"
                            />
                          ) : (
                            <div className="text-xs font-bold mt-2.5 leading-relaxed">{node.data.label}</div>
                          )}

                          {isEditing && nodes.length > 2 && (
                            <button 
                              onClick={() => {
                                setNodes(nodes.filter(n => n.id !== node.id));
                                setEdges(edges.filter(e => e.source !== node.id && e.target !== node.id));
                              }}
                              className="absolute top-2 right-2 text-zinc-550 hover:text-red-400 opacity-0 hover:opacity-100 transition-opacity p-0.5"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </motion.div>

                        {/* Connection Cable / SVG path arrow (except for final node) */}
                        {index < nodes.length - 1 && (
                          <div className="h-9 w-0.5 bg-gradient-to-b from-card-border/80 to-card-border flex items-center justify-center relative">
                            <div className="absolute bottom-0 w-1.5 h-1.5 border-r border-b border-card-border rotate-45 transform -translate-y-[1px]" />
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
