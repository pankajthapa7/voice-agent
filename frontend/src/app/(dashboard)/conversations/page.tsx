'use client';

import React, { useState, useEffect } from 'react';
import { 
  MessageSquare, 
  Calendar, 
  Clock, 
  Cpu, 
  RefreshCw,
  Search,
  User,
  Bot,
  Activity,
  Trash2,
  AlertCircle
} from 'lucide-react';
import { api, Conversation, Message } from '@/lib/api';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

export default function ConversationsPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  
  const [selectedSession, setSelectedSession] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    fetchConversations();
  }, []);

  const fetchConversations = async () => {
    setLoading(true);
    try {
      const list = await api.getConversations();
      setConversations(list);
      if (list.length > 0) {
        selectSession(list[0]);
      } else {
        setSelectedSession(null);
        setMessages([]);
      }
    } catch (err) {
      console.error('Failed to load conversations:', err);
    } finally {
      setLoading(false);
    }
  };

  const selectSession = async (session: Conversation) => {
    setSelectedSession(session);
    setLoadingMessages(true);
    try {
      const msgs = await api.getConversationMessages(session.id);
      setMessages(msgs);
    } catch (err) {
      console.error('Failed to load message transcript:', err);
    } finally {
      setLoadingMessages(false);
    }
  };

  const handleDeleteConversation = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation(); // Prevent selecting the conversation when clicking delete in list
    if (!confirm('Are you sure you want to permanently delete this conversation? This will clear all transcripts and database records.')) return;
    
    setDeletingId(id);
    try {
      await api.deleteConversation(id);
      const updatedList = conversations.filter(c => c.id !== id);
      setConversations(updatedList);
      
      if (selectedSession?.id === id) {
        if (updatedList.length > 0) {
          selectSession(updatedList[0]);
        } else {
          setSelectedSession(null);
          setMessages([]);
        }
      }
    } catch (err) {
      console.error('Failed to delete conversation:', err);
      alert('Failed to delete the conversation. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredConversations = conversations.filter(c => 
    c.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (c.agent_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    c.status.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const formatDuration = (seconds: number) => {
    if (seconds < 60) return `${seconds}s`;
    const mm = Math.floor(seconds / 60);
    const ss = seconds % 60;
    return `${mm}m ${ss}s`;
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center py-20">
        <div className="w-10 h-10 rounded-full border-4 border-t-primary border-zinc-800 animate-spin" />
        <span className="text-xs text-zinc-400 mt-3 font-mono">Loading call histories...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <MessageSquare className="w-6 h-6 text-primary" />
            Conversations History
          </h1>
          <p className="text-zinc-400 text-xs mt-1">
            Browse recordings, audio transcriptions, and telemetry details of completed voice sessions.
          </p>
        </div>
        <button 
          onClick={fetchConversations}
          className="p-2.5 border border-card-border rounded-xl bg-zinc-950 text-zinc-400 hover:text-white hover:bg-zinc-900 transition-all flex items-center gap-1.5 text-xs font-medium"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column: Session list */}
        <div className="lg:col-span-1 space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-zinc-500" />
            <input 
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ID, agent, or status..."
              className="w-full bg-zinc-950 border border-card-border/80 rounded-xl pl-9 pr-4 py-2 text-xs text-white focus:outline-none focus:border-primary placeholder-zinc-500"
            />
          </div>

          <Card className="border-white/5 bg-zinc-950/20 backdrop-blur-md">
            <CardHeader className="pb-3 border-b border-white/5">
              <CardTitle className="text-sm font-semibold text-zinc-200">Call Sessions ({filteredConversations.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 max-h-[550px] overflow-y-auto pr-1 pt-3">
              {filteredConversations.length === 0 ? (
                <div className="text-center py-12 text-xs text-zinc-550 italic border border-dashed border-card-border rounded-xl">
                  No conversations found.
                </div>
              ) : (
                filteredConversations.map((c) => {
                  const isSelected = selectedSession?.id === c.id;
                  const isDeleting = deletingId === c.id;
                  return (
                    <div 
                      key={c.id}
                      onClick={() => selectSession(c)}
                      className={`p-4 rounded-xl border cursor-pointer transition-all duration-250 flex flex-col space-y-3 relative group ${
                        isSelected 
                          ? 'bg-zinc-900/90 border-primary/50 text-white shadow-[0_4px_20px_-2px_rgba(var(--primary-rgb),0.15)]' 
                          : 'bg-zinc-950/30 border-card-border/40 text-zinc-400 hover:bg-zinc-900/40 hover:border-white/10'
                      }`}
                    >
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-mono text-zinc-500 tracking-wider font-semibold group-hover:text-zinc-350 transition-colors">
                          {c.id.replace('sess_', '#')}
                        </span>
                        
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded-full text-[8px] font-bold font-mono tracking-wider ${
                            c.status === 'completed' 
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/15' 
                              : 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/15'
                          }`}>
                            {c.status.toUpperCase()}
                          </span>

                          <button 
                            onClick={(e) => handleDeleteConversation(e, c.id)}
                            disabled={isDeleting}
                            className="p-1 border border-transparent rounded bg-transparent text-zinc-600 hover:text-red-400 hover:border-red-500/20 hover:bg-red-500/5 transition-all opacity-0 group-hover:opacity-100 focus:opacity-100"
                            title="Delete Conversation"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      
                      <div className="text-xs font-bold text-white group-hover:text-primary transition-colors">{c.agent_name || 'Voice Assistant'}</div>
                      
                      <div className="flex items-center justify-between text-[9px] text-zinc-500 font-mono pt-1 border-t border-white/5">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3 text-zinc-550" />
                          {formatDuration(c.duration)}
                        </span>
                        <span className="flex items-center gap-1">
                          <Cpu className="w-3 h-3 text-zinc-550" />
                          {c.token_count} tokens
                        </span>
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-zinc-550" />
                          {formatDate(c.created_at)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right column: Session Transcripts details */}
        <div className="lg:col-span-2">
          {selectedSession ? (
            <Card className="border-white/5 bg-zinc-950/20 backdrop-blur-md flex flex-col h-full overflow-hidden">
              <CardHeader className="border-b border-card-border/40 pb-4">
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                  <div>
                    <div className="flex items-center gap-3">
                      <CardTitle className="text-lg font-bold text-white">Call Transcript</CardTitle>
                      <button
                        onClick={(e) => handleDeleteConversation(e, selectedSession.id)}
                        className="p-1.5 rounded-lg border border-red-500/20 bg-red-500/5 text-red-400 hover:bg-red-500 hover:text-white transition-all flex items-center gap-1.5 text-[10px] font-semibold"
                        title="Delete Session"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Conversation</span>
                      </button>
                    </div>
                    <CardDescription className="font-mono mt-1 text-[11px] text-zinc-500">
                      ID: {selectedSession.id} • Started: {new Date(selectedSession.created_at).toLocaleString()}
                    </CardDescription>
                  </div>
                  
                  <div className="flex items-center gap-4 bg-zinc-900/40 border border-white/5 px-4 py-2 rounded-xl">
                    <div className="text-left">
                      <div className="text-[8px] text-zinc-550 uppercase font-mono tracking-wider">Duration</div>
                      <div className="text-sm font-bold text-white font-mono">{formatDuration(selectedSession.duration)}</div>
                    </div>
                    <div className="h-6 w-px bg-white/5" />
                    <div className="text-left">
                      <div className="text-[8px] text-zinc-550 uppercase font-mono tracking-wider">Telemetry</div>
                      <div className="text-sm font-bold text-teal-400 font-mono">{selectedSession.token_count} tkn</div>
                    </div>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="flex-1 overflow-y-auto p-5 max-h-[500px] min-h-[400px] space-y-4 bg-zinc-900/10">
                {loadingMessages ? (
                  <div className="flex flex-col items-center justify-center py-20 space-y-2">
                    <div className="w-8 h-8 rounded-full border-3 border-t-primary border-zinc-800 animate-spin" />
                    <span className="text-[10px] text-zinc-550">Retrieving transcript logs...</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-center text-zinc-500 space-y-2">
                    <AlertCircle className="w-8 h-8 text-zinc-650" />
                    <span className="text-xs italic">No messages recorded in this call session yet.</span>
                  </div>
                ) : (
                  messages.map((m) => {
                    if (m.role === 'system' || m.role === 'tool') {
                      return (
                        <div key={m.id} className="flex justify-center my-2">
                          <span className="px-3 py-1 rounded-full bg-zinc-950 border border-card-border/60 text-[9px] font-mono text-amber-500/95 tracking-wide shadow-sm">
                            ⚙️ {m.content}
                          </span>
                        </div>
                      );
                    }
                    const isUser = m.role === 'user';
                    return (
                      <div key={m.id} className={`flex items-start gap-3.5 ${isUser ? 'flex-row-reverse' : ''}`}>
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border transition-all duration-300 shadow-md ${
                          isUser 
                            ? 'bg-primary/15 border-primary/20 text-primary shadow-primary/5' 
                            : 'bg-teal-500/10 border-teal-500/20 text-teal-400 shadow-teal-500/5'
                        }`}>
                          {isUser ? <User className="w-4.5 h-4.5" /> : <Bot className="w-4.5 h-4.5" />}
                        </div>
                        <div className={`max-w-[75%] px-4.5 py-3.5 rounded-2xl text-xs border relative group ${
                          isUser 
                            ? 'bg-zinc-900/90 border-zinc-800 text-white rounded-tr-none shadow-sm' 
                            : 'bg-zinc-950 border-card-border/70 text-zinc-200 rounded-tl-none shadow-sm'
                        }`}>
                          <div className="font-mono text-[9px] text-zinc-500 mb-1.5 flex justify-between items-center gap-6">
                            <span className={`font-bold tracking-wider ${isUser ? 'text-primary/70' : 'text-teal-400/80'}`}>
                              {isUser ? 'USER' : (selectedSession.agent_name?.toUpperCase() || 'AI ASSISTANT')}
                            </span>
                            {m.duration ? (
                              <span className="text-zinc-600 font-mono text-[8px]">latency: {m.duration}s</span>
                            ) : null}
                          </div>
                          <p className="leading-relaxed whitespace-pre-wrap font-medium">{m.content}</p>
                          <div className="absolute bottom-1 right-2.5 text-[8px] text-zinc-600 font-mono opacity-0 group-hover:opacity-100 transition-opacity">
                            {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="text-center py-32 text-xs text-zinc-500 italic border border-dashed border-card-border rounded-2xl glass flex flex-col items-center justify-center space-y-3">
              <MessageSquare className="w-8 h-8 text-zinc-650" />
              <span>Select a call log on the left to view the full conversational transcript.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
