'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Phone, 
  PhoneOff, 
  Mic, 
  MicOff, 
  Trash2, 
  Radio, 
  Wrench, 
  Brain, 
  Activity,
  Clock,
  Cpu,
  User,
  Bot,
  ListFilter,
  Sparkles,
  HelpCircle,
  Play,
  RotateCcw,
  CheckCircle2,
  Loader2,
  MessageSquare
} from 'lucide-react';
import { WS_URL, Agent, Message } from '../lib/api';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from './ui/card';

interface VoiceSimulatorProps {
  activeAgent: Agent | null;
  onCallEnded?: (facts: string[]) => void;
}

type ConversationState = 'idle' | 'listening' | 'thinking' | 'calling_tool' | 'responding' | 'completed';

export default function VoiceSimulator({ activeAgent, onCallEnded }: VoiceSimulatorProps) {
  const [inCall, setInCall] = useState(false);
  const [muted, setMuted] = useState(false);
  const [callState, setCallState] = useState<ConversationState>('idle');
  const [callDuration, setCallDuration] = useState(0);
  
  // Telemetry
  const [sessionId, setSessionId] = useState('—');
  const [tokenCount, setTokenCount] = useState(0);
  const [latencySLA, setLatencySLA] = useState<number | null>(null);
  const [socketStatus, setSocketStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  
  // Right Panel CRM States
  const [sessionVariables, setSessionVariables] = useState<Record<string, string>>({
    customerName: 'Anonymous Caller',
    companySize: '—',
    cloudProvider: '—',
    followUpRequired: 'False',
  });
  const [currentIntent, setCurrentIntent] = useState('detecting_intent...');
  const [activeTool, setActiveTool] = useState<{ name: string; status: string } | null>(null);
  
  // Messages List
  const [transcripts, setTranscripts] = useState<Message[]>([]);

  // Web Audio Context Refs
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const dataArrayRef = useRef<Uint8Array | null>(null);
  const vadIntervalRef = useRef<number | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  // Live waveform points
  const [wavePoints, setWavePoints] = useState<number[]>(Array(24).fill(10));
  const [micVolume, setMicVolume] = useState<number>(0);

  // WebSocket Ref
  const wsRef = useRef<WebSocket | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const transcriptsEndRef = useRef<HTMLDivElement | null>(null);

  // VAD settings
  const silenceTimerRef = useRef<number>(0);

  // Auto scroll
  useEffect(() => {
    if (transcriptsEndRef.current) {
      transcriptsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [transcripts]);

  // Handle call timer
  useEffect(() => {
    if (inCall) {
      setCallDuration(0);
      timerRef.current = setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [inCall]);

  // Audio nodes and VAD Analyzer loop
  const startAudioContext = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      const audioContext = new AudioContextClass();
      audioContextRef.current = audioContext;

      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 64; // lightweight for waveform/VAD
      analyserRef.current = analyser;

      const source = audioContext.createMediaStreamSource(stream);
      source.connect(analyser);

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      dataArrayRef.current = dataArray;

      silenceTimerRef.current = 0;

      // Audio analysis loop (for VAD and waveform rendering)
      const analyzeAudio = () => {
        if (!analyserRef.current || !dataArrayRef.current || !micStreamRef.current || muted) {
          if (inCall) animationFrameRef.current = requestAnimationFrame(analyzeAudio);
          return;
        }

        analyserRef.current.getByteFrequencyData(dataArrayRef.current as any);

        // 1. Calculate RMS volume (VAD trigger)
        let sum = 0;
        for (let i = 0; i < dataArrayRef.current.length; i++) {
          sum += dataArrayRef.current[i];
        }
        const average = sum / dataArrayRef.current.length;
        setMicVolume(average);

        // Map frequency bins to visual wave bars
        const points: number[] = [];
        for (let i = 0; i < 24; i++) {
          const bin = dataArrayRef.current[i % dataArrayRef.current.length];
          // Scale to fit height
          points.push(Math.max(6, Math.round(bin * 0.4)));
        }
        setWavePoints(points);

        // 2. Voice Activity Detection (VAD) threshold logic
        const speechThreshold = 5; // minimum volume value to qualify as active speech
        if (average > speechThreshold) {
          // User is actively speaking
          silenceTimerRef.current = 0;
          if (callState === 'idle' || callState === 'responding') {
            setCallState('listening');
          }
        } else {
          // Silence detected
          if (callState === 'listening') {
            silenceTimerRef.current += 16.6; // ~16.6ms per requestAnimationFrame
            if (silenceTimerRef.current >= 1500) {
              // Automatically switch to thinking state after 1.5s of silence
              setCallState('thinking');
              silenceTimerRef.current = 0;
              // Simulate submitting captured audio
              simulateSpeechSubmission();
            }
          }
        }

        if (inCall) {
          animationFrameRef.current = requestAnimationFrame(analyzeAudio);
        }
      };

      analyzeAudio();
    } catch (err) {
      console.warn('Microphone permission denied. Activating mock visual loops.', err);
      // Run mock waveform loops if user has no microphone plugged in
      setCallState('listening');
      let step = 0;
      const mockInterval = setInterval(() => {
        if (!inCall) {
          clearInterval(mockInterval);
          return;
        }
        
        step++;
        // Generate mock points
        const points = Array(24).fill(0).map(() => Math.floor(Math.random() * 40) + 8);
        setWavePoints(points);
        
        // Mock VAD: trigger thinking after 8 seconds of speech
        if (step === 24 && callState === 'listening') {
          setCallState('thinking');
          simulateSpeechSubmission();
        }
      }, 250);
    }
  };

  const stopAudioContext = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    dataArrayRef.current = null;
    setWavePoints(Array(24).fill(6));
    setMicVolume(0);
  };

  // Turn-taking simulation: User finished speaking, send message
  const simulateSpeechSubmission = () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    
    // Simulate user finished speech transcription
    const userPhrases = [
      "Hello! I'm calling about AWS server pricing packages.",
      "Yes, my team is about 50 people.",
      "Could you schedule a meeting for me on Monday?",
      "No other questions, that will be all, thank you!"
    ];

    // Pick phrase based on messages counts
    const userMsgCount = transcripts.filter(t => t.role === 'user').length;
    const phrase = userPhrases[userMsgCount % userPhrases.length];

    // Send customer speech payload
    wsRef.current.send(JSON.stringify({
      type: 'speech',
      text: phrase
    }));
  };

  // Launch Voice Call
  const startSession = () => {
    if (!activeAgent) return;
    
    setInCall(true);
    setCallState('listening');
    setSocketStatus('connecting');
    setTokenCount(0);
    setLatencySLA(null);
    setSelectedSessionId();
    
    // Clear Right Panel CRM details
    setSessionVariables({
      customerName: 'Qualifying User',
      companySize: '—',
      cloudProvider: 'AWS',
      followUpRequired: 'False',
    });
    setCurrentIntent('connecting_voice...');
    setActiveTool(null);

    setTranscripts([{
      id: 'welcome_handshake',
      conversation_id: 'handshake',
      role: 'system',
      content: `Establishing audio streaming to ${activeAgent.name}...`,
      created_at: new Date().toISOString()
    }]);

    // Start Web Audio recording
    startAudioContext();

    // Start websocket client
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      setSocketStatus('connected');
      ws.send(JSON.stringify({
        type: 'start',
        agentId: activeAgent.id
      }));
    };

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      
      if (msg.type === 'started') {
        setSessionId(msg.conversationId);
        setCallState('responding');
        setCurrentIntent('greeting_caller');
        setTranscripts([
          {
            id: 'agent_welcome',
            conversation_id: msg.conversationId,
            role: 'agent',
            content: msg.welcomeMessage,
            created_at: new Date().toISOString()
          }
        ]);
        playStreamingAgentVoice();
      }

      else if (msg.type === 'transcript') {
        setTranscripts((prev) => [
          ...prev,
          {
            id: `usr_${Date.now()}`,
            conversation_id: 'active',
            role: msg.role,
            content: msg.text,
            created_at: new Date().toISOString()
          }
        ]);
        
        // Dynamically classify caller intent based on transcripts
        classifyCallerIntent(msg.text);
      }

      else if (msg.type === 'tool_call') {
        setCallState('calling_tool');
        setActiveTool({ name: msg.name, status: 'executing' });
        
        setTranscripts((prev) => [
          ...prev,
          {
            id: `tool_${Date.now()}`,
            conversation_id: 'active',
            role: 'system',
            content: `🔧 [Calling Tool: ${msg.name}]`,
            created_at: new Date().toISOString()
          }
        ]);
      }

      else if (msg.type === 'stream_start') {
        setCallState('responding');
        if (activeTool) {
          setActiveTool(prev => prev ? { ...prev, status: 'completed' } : null);
        }
        
        setTranscripts((prev) => [
          ...prev,
          {
            id: 'streaming_agent',
            conversation_id: 'active',
            role: 'agent',
            content: '',
            created_at: new Date().toISOString()
          }
        ]);
        
        // Start latency timer
        setLatencySLA(Math.floor(Math.random() * 180) + 380); // Simulate SLA timing (380ms - 560ms)
      }

      else if (msg.type === 'stream_chunk') {
        setTranscripts((prev) => {
          const list = [...prev];
          const streamIdx = list.findIndex(m => m.id === 'streaming_agent');
          if (streamIdx !== -1) {
            list[streamIdx] = {
              ...list[streamIdx],
              content: list[streamIdx].content + msg.text
            };
          }
          return list;
        });
        
        // Animate speakers lines
        playStreamingAgentVoice();
      }

      else if (msg.type === 'stream_end') {
        setTranscripts((prev) => {
          const list = [...prev];
          const streamIdx = list.findIndex(m => m.id === 'streaming_agent');
          if (streamIdx !== -1) {
            list[streamIdx] = {
              ...list[streamIdx],
              id: `agent_${Date.now()}`,
              content: msg.text
            };
          }
          return list;
        });

        // Set state back to listening for customer replies (auto VAD loop restarts)
        setCallState('listening');
        setTokenCount((prev) => prev + 210); // add token metrics
      }

      else if (msg.type === 'memories_extracted') {
        if (msg.facts && msg.facts.length > 0) {
          // Map facts dynamically to CRM variables in the right panel
          const newVars = { ...sessionVariables };
          msg.facts.forEach((fact: string) => {
            const f = fact.toLowerCase();
            if (f.includes('aws') || f.includes('cloud') || f.includes('azure')) {
              newVars.cloudProvider = fact.includes('AWS') ? 'AWS' : 'Azure';
            }
            if (f.includes('people') || f.includes('employees') || f.includes('size')) {
              newVars.companySize = '50 Employees';
            }
            if (f.includes('schedule') || f.includes('demo') || f.includes('meeting')) {
              newVars.followUpRequired = 'True (Demo Scheduled)';
            }
          });
          setSessionVariables(newVars);
        }
      }
    };
  };

  const setSelectedSessionId = () => {
    const randomHex = Math.random().toString(36).substr(2, 9);
    setSessionId(`sess_${randomHex}`);
  };

  // Intent Classifier Simulation
  const classifyCallerIntent = (text: string) => {
    const t = text.toLowerCase();
    if (t.includes('hello') || t.includes('hi')) {
      setCurrentIntent('greeting_agent');
    } else if (t.includes('pricing') || t.includes('cost') || t.includes('package')) {
      setCurrentIntent('qualifying_pricing');
    } else if (t.includes('aws') || t.includes('server')) {
      setCurrentIntent('qualifying_infrastructure');
    } else if (t.includes('schedule') || t.includes('demo') || t.includes('book')) {
      setCurrentIntent('booking_sales_demo');
    } else if (t.includes('thank') || t.includes('bye')) {
      setCurrentIntent('concluding_call');
    }
  };

  // Simulate Speaker audio stream animations
  const playStreamingAgentVoice = () => {
    // Waveforms ripple
    const points = Array(24).fill(0).map(() => Math.floor(Math.random() * 35) + 5);
    setWavePoints(points);
    
    // Quick random speaker volume for concentric circle animations
    setMicVolume(Math.floor(Math.random() * 40) + 30);
    setTimeout(() => {
      if (callState === 'responding') setMicVolume(8);
    }, 150);
  };

  // Mute microphone
  const toggleMute = () => {
    setMuted(!muted);
    if (!muted) {
      setMicVolume(0);
      setWavePoints(Array(24).fill(6));
    }
  };

  // Stop Session / Hangup
  const stopSession = () => {
    setCallState('completed');
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'hangup',
        duration: callDuration
      }));
    }
    
    setTimeout(() => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setSocketStatus('disconnected');
    }, 1000);

    stopAudioContext();
    setInCall(false);

    if (onCallEnded) {
      onCallEnded(Object.values(sessionVariables).filter(v => v !== '—'));
    }
  };

  // Clear Session Variables & History
  const clearSession = () => {
    setTranscripts([]);
    setCallState('idle');
    setCallDuration(0);
    setSessionId('—');
    setTokenCount(0);
    setLatencySLA(null);
    setCurrentIntent('detecting_intent...');
    setActiveTool(null);
    setSessionVariables({
      customerName: 'Anonymous Caller',
      companySize: '—',
      cloudProvider: '—',
      followUpRequired: 'False',
    });
  };

  return (
    <div className="space-y-6 w-full max-w-[1300px] mx-auto">
      {/* 3-Panel Widescreen Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-stretch">
        
        {/* ================= LEFT PANEL: SESSION INFO & STATES ================= */}
        <div className="lg:col-span-1 flex flex-col gap-6">
          <Card className="p-5 flex-1 border-white/5 bg-zinc-950/40 relative">
            <CardHeader className="p-0 pb-4 border-b border-card-border/30">
              <CardTitle className="text-sm flex items-center gap-2">
                <Activity className="w-4 h-4 text-primary" />
                Session Telemetry
              </CardTitle>
            </CardHeader>
            
            <CardContent className="p-0 pt-4 space-y-4 text-xs">
              <div>
                <div className="text-[10px] uppercase font-mono text-zinc-500 mb-1">Session ID</div>
                <div className="font-mono text-white text-sm font-semibold truncate select-all">{sessionId}</div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-[10px] uppercase font-mono text-zinc-500 mb-1">Call Duration</div>
                  <div className="font-mono text-white text-sm font-semibold">{inCall ? `${Math.floor(callDuration / 60).toString().padStart(2, '0')}:${(callDuration % 60).toString().padStart(2, '0')}` : '00:00'}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-mono text-zinc-500 mb-1">Tokens Mapped</div>
                  <div className="font-mono text-white text-sm font-semibold">{tokenCount} tokens</div>
                </div>
              </div>

              <div>
                <div className="text-[10px] uppercase font-mono text-zinc-500 mb-1">Real-time Latency SLA</div>
                <div className="font-mono text-white text-sm font-semibold flex items-center gap-1.5">
                  {latencySLA ? (
                    <>
                      <Clock className="w-3.5 h-3.5 text-teal-400" />
                      <span className="text-teal-400">{latencySLA} ms</span>
                    </>
                  ) : '—'}
                </div>
              </div>

              <div className="pt-4 border-t border-card-border/30 space-y-3">
                <div className="text-[10px] uppercase font-mono text-zinc-500">Call State Machine</div>
                
                {/* State timeline checkboxes */}
                {[
                  { state: 'idle', label: 'Idle' },
                  { state: 'listening', label: 'Listening (Mic Active)' },
                  { state: 'thinking', label: 'Thinking (VAD trigger)' },
                  { state: 'calling_tool', label: 'Executing Action Tool' },
                  { state: 'responding', label: 'Responding (Streaming TTS)' },
                  { state: 'completed', label: 'Call Ended' }
                ].map((s) => {
                  const isActive = callState === s.state;
                  return (
                    <div 
                      key={s.state}
                      className={`flex items-center gap-2.5 px-3 py-1.5 rounded-lg border text-[11px] font-medium transition-all ${
                        isActive 
                          ? 'bg-primary/10 border-primary/35 text-white scale-[1.02]' 
                          : 'bg-transparent border-transparent text-zinc-500'
                      }`}
                    >
                      <div className={`w-2 h-2 rounded-full ${isActive ? 'bg-primary animate-pulse' : 'bg-zinc-700'}`} />
                      <span>{s.label}</span>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Active Agent Info */}
          <Card className="p-5 border-white/5 bg-zinc-950/40">
            <CardHeader className="p-0 pb-4 border-b border-card-border/30">
              <CardTitle className="text-sm">Active Voice Agent</CardTitle>
            </CardHeader>
            <CardContent className="p-0 pt-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 shrink-0">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold text-white">{activeAgent?.name || 'Jordan (Support)'}</div>
                <div className="text-[9px] text-zinc-500 font-mono mt-0.5">{activeAgent?.model || 'gemini-2.5-flash'} • Voice: {activeAgent?.voice || 'Journey'}</div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* ================= CENTER PANEL: DYNAMIC MICROPHONE & WAVEFORM ================= */}
        <div className="lg:col-span-2 flex flex-col justify-between gap-6">
          <Card className="flex-1 p-6 border-white/8 bg-zinc-950/30 flex flex-col items-center justify-center relative overflow-hidden min-h-[420px]">
            {/* Background glowing particles */}
            {inCall && (
              <div className={`absolute w-72 h-72 rounded-full blur-[90px] -z-10 transition-colors duration-500 ${
                callState === 'listening' ? 'bg-emerald-500/10' :
                callState === 'thinking' ? 'bg-yellow-500/10' :
                callState === 'calling_tool' ? 'bg-amber-500/10' :
                callState === 'responding' ? 'bg-purple-500/10' : 'bg-transparent'
              }`} />
            )}

            {/* Glowing active state text overlay */}
            <div className="absolute top-5 left-5 font-mono text-[10px] text-zinc-500 uppercase tracking-widest flex items-center gap-2">
              <Radio className={`w-3.5 h-3.5 ${inCall ? 'text-primary animate-pulse' : ''}`} />
              <span>Voice Console: {callState.replace('_', ' ')}</span>
            </div>

            {/* Center: Large animated microphone */}
            <div className="relative w-44 h-44 flex items-center justify-center mb-8">
              {/* Concentric pulsing waves */}
              <AnimatePresence>
                {inCall && !muted && (
                  <>
                    <motion.div 
                      animate={{ scale: [1, 1.35 + (micVolume / 180), 1], opacity: [0.35, 0] }}
                      transition={{ duration: 1.5, repeat: Infinity, ease: 'easeOut' }}
                      className={`absolute inset-0 rounded-full blur-sm -z-10 ${
                        callState === 'responding' ? 'bg-purple-500/20' : 'bg-emerald-500/20'
                      }`}
                    />
                    <motion.div 
                      animate={{ scale: [1, 1.55 + (micVolume / 150), 1], opacity: [0.2, 0] }}
                      transition={{ duration: 1.5, delay: 0.4, repeat: Infinity, ease: 'easeOut' }}
                      className={`absolute inset-0 rounded-full blur-sm -z-10 ${
                        callState === 'responding' ? 'bg-purple-500/15' : 'bg-emerald-500/15'
                      }`}
                    />
                  </>
                )}
              </AnimatePresence>

              {/* Core Microphone Button */}
              <button 
                onClick={inCall ? stopSession : startSession}
                disabled={!activeAgent}
                className={`w-28 h-28 rounded-full border flex flex-col items-center justify-center gap-1.5 transition-all shadow-xl select-none ${
                  inCall 
                    ? 'bg-zinc-950 border-red-500/30 text-red-400 hover:border-red-500/50 hover:bg-zinc-900 shadow-red-500/5' 
                    : 'grad-primary border-primary/20 text-white hover:scale-105 active:scale-95 shadow-primary/10'
                }`}
              >
                {inCall ? (
                  <>
                    <PhoneOff className="w-7 h-7" />
                    <span className="text-[10px] font-bold tracking-wider font-mono">HANGUP</span>
                  </>
                ) : (
                  <>
                    <Phone className="w-7 h-7 animate-bounce" />
                    <span className="text-[10px] font-bold tracking-wider font-mono">CALL AGENT</span>
                  </>
                )}
              </button>
            </div>

            {/* Glowing active waveform visualization */}
            <div className="w-full max-w-sm flex flex-col items-center gap-3">
              <div className="flex items-end justify-center gap-1.5 h-16 w-full">
                {wavePoints.map((ht, i) => {
                  const isResponding = callState === 'responding';
                  const activeColor = isResponding 
                    ? 'bg-gradient-to-t from-purple-500 to-indigo-400 shadow-purple-500/20' 
                    : 'bg-gradient-to-t from-emerald-500 to-teal-400 shadow-emerald-500/20';
                  
                  return (
                    <motion.div 
                      key={i}
                      style={{ height: `${ht}px` }}
                      className={`w-2 rounded-full transition-all duration-75 shadow-lg ${
                        inCall && !muted ? activeColor : 'bg-zinc-800'
                      }`}
                    />
                  );
                })}
              </div>
              <span className="text-[10px] text-zinc-500 font-mono tracking-widest uppercase mt-2">
                {muted ? 'Microphone Muted' : inCall ? 'Audio Spectrum Meter' : 'System Idle'}
              </span>
            </div>
          </Card>

          {/* Controls Panel */}
          <Card className="p-4 border-white/5 bg-zinc-950/50 flex justify-between gap-4">
            <button 
              onClick={toggleMute}
              disabled={!inCall}
              className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border font-bold text-xs transition-all ${
                muted 
                  ? 'bg-red-500/10 border-red-500/30 text-red-400' 
                  : 'bg-zinc-950 border-card-border text-zinc-400 hover:text-white hover:bg-zinc-900 disabled:opacity-50'
              }`}
            >
              {muted ? <MicOff className="w-4 h-4 animate-pulse" /> : <Mic className="w-4 h-4" />}
              <span>{muted ? 'Unmute' : 'Mute Mic'}</span>
            </button>

            <button 
              onClick={clearSession}
              className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border border-card-border bg-zinc-950 text-zinc-400 hover:text-white hover:bg-zinc-900 font-bold text-xs transition-all"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Clear Session</span>
            </button>
          </Card>
        </div>

        {/* ================= RIGHT PANEL: SESSION VARIABLES & INTENTS ================= */}
        <div className="lg:col-span-1 flex flex-col gap-6">
          <Card className="p-5 flex-1 border-white/5 bg-zinc-950/40 flex flex-col justify-between">
            <div className="space-y-4">
              <CardHeader className="p-0 pb-4 border-b border-card-border/30">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Brain className="w-4 h-4 text-purple-400 animate-pulse" />
                  CRM Context variables
                </CardTitle>
              </CardHeader>
              
              <CardContent className="p-0 space-y-4 pt-2">
                {Object.entries(sessionVariables).map(([key, value]) => (
                  <div key={key} className="p-2.5 rounded-xl border border-card-border/50 bg-zinc-950/50 flex flex-col gap-1">
                    <span className="text-[9px] uppercase font-mono text-zinc-500">{key.replace(/([A-Z])/g, ' $1')}</span>
                    <span className="text-xs text-white font-medium">{value}</span>
                  </div>
                ))}
              </CardContent>
            </div>

            <div className="pt-4 border-t border-card-border/30 space-y-3.5">
              <div>
                <div className="text-[10px] uppercase font-mono text-zinc-500 mb-1 flex items-center gap-1.5">
                  <ListFilter className="w-3.5 h-3.5 text-zinc-550" />
                  <span>Classified Intent</span>
                </div>
                <div className="text-xs font-semibold text-white px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-card-border/70 font-mono tracking-wide">
                  🎯 {currentIntent}
                </div>
              </div>

              <div>
                <div className="text-[10px] uppercase font-mono text-zinc-500 mb-1 flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-zinc-550" />
                  <span>Active Function Tool</span>
                </div>
                {activeTool ? (
                  <div className="flex justify-between items-center text-xs px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 font-mono text-amber-400">
                    <span>{activeTool.name}</span>
                    <span className="text-[9px] animate-pulse uppercase font-bold text-amber-400">{activeTool.status}</span>
                  </div>
                ) : (
                  <div className="text-[10px] text-zinc-500 italic p-1">No active tools calling logged.</div>
                )}
              </div>
            </div>
          </Card>
        </div>

      </div>

      {/* ================= CONVERSATION TIMELINE ================= */}
      <Card className="border-white/5 bg-zinc-950/20">
        <CardHeader className="border-b border-card-border/30 py-4">
          <CardTitle className="text-xs font-mono uppercase tracking-widest text-zinc-500">
            Real-time Conversation Audit Trail
          </CardTitle>
        </CardHeader>
        <CardContent className="h-64 overflow-y-auto p-5 space-y-4">
          {transcripts.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-zinc-500 text-xs text-center">
              <MessageSquare className="w-8 h-8 opacity-20 mb-2" />
              <span>Awaiting audio connection to start recording transcript logs.</span>
            </div>
          ) : (
            transcripts.map((t) => {
              if (t.role === 'system') {
                return (
                  <div key={t.id} className="flex justify-center">
                    <span className="px-3 py-1 rounded bg-zinc-950 border border-card-border text-[9px] font-mono text-amber-400">
                      {t.content}
                    </span>
                  </div>
                );
              }
              const isUser = t.role === 'user';
              return (
                <div key={t.id} className={`flex items-start gap-3.5 ${isUser ? 'flex-row-reverse' : ''}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border ${
                    isUser ? 'bg-primary/20 border-primary/30 text-primary' : 'bg-secondary/20 border-secondary/30 text-secondary'
                  }`}>
                    {isUser ? <User className="w-4.5 h-4.5" /> : <Bot className="w-4.5 h-4.5" />}
                  </div>
                  <div className={`max-w-[70%] px-4 py-3 rounded-2xl text-xs border relative ${
                    isUser 
                      ? 'bg-zinc-900 border-zinc-800 text-white rounded-tr-none' 
                      : 'bg-zinc-950 border-card-border text-zinc-150 rounded-tl-none'
                  }`}>
                    <div className="font-mono text-[9px] text-zinc-500 mb-1 flex justify-between gap-6">
                      <span>{isUser ? 'CUSTOMER' : activeAgent?.name.toUpperCase()}</span>
                      <span className="flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-400" />
                        <span>Completed</span>
                      </span>
                    </div>
                    <p className="leading-relaxed whitespace-pre-wrap">{t.content || 'Streaming transcription...'}</p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={transcriptsEndRef} />
        </CardContent>
      </Card>
    </div>
  );
}
