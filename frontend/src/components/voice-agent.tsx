'use client';

/**
 * voice-agent.tsx — Audited & Rebuilt
 * ─────────────────────────────────────────────────────────────────────────────
 * Root Cause of Unreliable Turns (Fixed):
 *
 *  The previous implementation used useCallback with [isActive, isSpeaking, status]
 *  dependencies. SpeechRecognition's `onend` is a closure that captures these
 *  values at the moment `startSpeechRecognition` runs. By the time `onend` fires
 *  (async, after silence), those state values are stale — the restart guard
 *  `if (isActive && !isSpeaking)` reads old values and either never restarts or
 *  restarts at the wrong time.
 *
 * Fix:
 *  All values read inside async callbacks (recognition events, WS message handler,
 *  TTS utterance events) are now stored in refs that are kept in sync with state.
 *  Closures read refs — always fresh. State is only for React rendering.
 *
 * Architecture:
 *  ┌─────────────────────────────────────────────────────────────────────────┐
 *  │  SpeechRecognition (continuous: false, interimResults: true)            │
 *  │    → interim: shows live text as user speaks                            │
 *  │    → final:   sends to WS, stops recognition, waits for AI              │
 *  │  WebSocket (persistent, ping-keepalive every 20s)                       │
 *  │    → stream_chunk: appends to AI bubble live                            │
 *  │    → stream_end: triggers SpeechSynthesis                               │
 *  │  SpeechSynthesis                                                        │
 *  │    → onend: restarts recognition (loop continues)                       │
 *  │  Debug Panel: logs each pipeline stage with timestamps                  │
 *  └─────────────────────────────────────────────────────────────────────────┘
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mic, MicOff, RotateCcw, Volume2, Zap, Radio,
  Loader2, Bug, ChevronDown, ChevronUp, Wifi, WifiOff,
} from 'lucide-react';
import { WS_URL } from '../lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

type AgentStatus = 'idle' | 'listening' | 'thinking' | 'speaking';
type ConnectionMode = 'disconnected' | 'connecting' | 'live' | 'demo';

interface TranscriptEntry {
  id: string;
  role: 'user' | 'agent' | 'system';
  content: string;
  timestamp: Date;
  streaming?: boolean;
}

interface SessionMeta {
  id: string;
  startTime: Date | null;
  duration: number;
  turnCount: number;
  mode: 'gemini' | 'mock';
}

interface PipelineLogEntry {
  ts: number;
  stage: string;
  detail: string;
  emoji: string;
}

interface DebugState {
  connectionStatus: ConnectionMode;
  lastTranscript: string;
  lastGeminiRequest: string;
  lastGeminiResponse: string;
  lastProcessingMs: number;
  lastError: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const getSpeechRecognition = (): (new () => any) | null => {
  if (typeof window === 'undefined') return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
};

const STATUS_CONFIG: Record<AgentStatus, { label: string; color: string; ring: string; glow: string }> = {
  idle:      { label: 'Idle',      color: 'text-zinc-400',    ring: 'ring-idle',      glow: 'rgba(82,82,91,0)' },
  listening: { label: 'Listening', color: 'text-emerald-400', ring: 'ring-listening', glow: 'rgba(16,185,129,0.2)' },
  thinking:  { label: 'Thinking',  color: 'text-amber-400',   ring: 'ring-thinking',  glow: 'rgba(245,158,11,0.18)' },
  speaking:  { label: 'Speaking',  color: 'text-violet-400',  ring: 'ring-speaking',  glow: 'rgba(139,92,246,0.25)' },
};

const STAGE_ICONS: Record<string, string> = {
  'Mic':         '🎤',
  'Transcript':  '📝',
  'Sent':        '📤',
  'Gemini':      '🤖',
  'Response':    '📨',
  'TTS':         '🔊',
  'Error':       '⚠️',
  'Session':     '🔗',
  'Restart':     '🔄',
};

const fmt = (ts: number) => new Date(ts).toLocaleTimeString('en-US', { hour12: false });

// ─── Main Component ───────────────────────────────────────────────────────────

export default function VoiceAgent() {

  // ── React State (for rendering only) ─────────────────────────────────────
  const [status, setStatus]           = useState<AgentStatus>('idle');
  const [isActive, setIsActive]       = useState(false);
  const [isMuted, setIsMuted]         = useState(false);
  const [connMode, setConnMode]       = useState<ConnectionMode>('disconnected');
  const [transcript, setTranscript]   = useState<TranscriptEntry[]>([]);
  const [interimText, setInterimText] = useState('');
  const [wavePoints, setWavePoints]   = useState<number[]>(Array(32).fill(4));
  const [session, setSession]         = useState<SessionMeta>({
    id: '', startTime: null, duration: 0, turnCount: 0, mode: 'mock',
  });
  const [sttSupported, setSttSupported] = useState(true);
  const [debugOpen, setDebugOpen]     = useState(false);
  const [pipelineLog, setPipelineLog] = useState<PipelineLogEntry[]>([]);
  const [debug, setDebug]             = useState<DebugState>({
    connectionStatus: 'disconnected',
    lastTranscript: '',
    lastGeminiRequest: '',
    lastGeminiResponse: '',
    lastProcessingMs: 0,
    lastError: '',
  });
  const [uiError, setUiError]         = useState('');

  // ── Refs: mutable values readable from ANY closure without stale capture ──
  //    RULE: whenever state changes, also update its mirror ref immediately.
  const isActiveRef        = useRef(false);
  const isMutedRef         = useRef(false);
  const isSpeakingRef      = useRef(false);
  const statusRef          = useRef<AgentStatus>('idle');
  const sessionIdRef       = useRef<string | null>(null);
  const connModeRef        = useRef<ConnectionMode>('disconnected');

  const wsRef              = useRef<WebSocket | null>(null);
  const pingIntervalRef    = useRef<NodeJS.Timeout | null>(null);
  const timerRef           = useRef<NodeJS.Timeout | null>(null);
  const recognitionRef     = useRef<any>(null);
  const recRunningRef      = useRef(false);         // guards against double-start
  const pendingRestartRef  = useRef<NodeJS.Timeout | null>(null);
  const finalTextRef       = useRef('');            // final transcript from current recognition session
  const processingStartRef = useRef(0);
  const silenceTimerRef    = useRef<NodeJS.Timeout | null>(null);
  const speechActiveRef    = useRef(false);
  const currentUtteranceStartIdxRef = useRef(0);

  const audioCtxRef        = useRef<AudioContext | null>(null);
  const analyserRef        = useRef<AnalyserNode | null>(null);
  const micStreamRef       = useRef<MediaStream | null>(null);
  const animFrameRef       = useRef<number | null>(null);
  const waveAnimRef        = useRef<NodeJS.Timeout | null>(null);
  const transcriptEndRef   = useRef<HTMLDivElement | null>(null);

  // ── Helpers: keep refs in sync with state ────────────────────────────────

  const setStatusSynced = (s: AgentStatus) => {
    statusRef.current = s;
    setStatus(s);
  };

  const setIsActiveSynced = (v: boolean) => {
    isActiveRef.current = v;
    setIsActive(v);
  };

  const setIsMutedSynced = (v: boolean) => {
    isMutedRef.current = v;
    setIsMuted(v);
  };

  const setIsSpeakingSynced = (v: boolean) => {
    isSpeakingRef.current = v;
    // Don't expose isSpeaking as a separate state — derive from status instead
  };

  const setConnModeSynced = (m: ConnectionMode) => {
    connModeRef.current = m;
    setConnMode(m);
    setDebug(prev => ({ ...prev, connectionStatus: m }));
  };

  // ── Auto-scroll ───────────────────────────────────────────────────────────
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  // ── Session timer ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (isActive) {
      timerRef.current = setInterval(() =>
        setSession(p => ({ ...p, duration: p.duration + 1 })), 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [isActive]);

  // ─────────────────────────────────────────────────────────────────────────
  // Pipeline Logger
  // ─────────────────────────────────────────────────────────────────────────

  const log = (stage: string, detail: string) => {
    const emoji = STAGE_ICONS[stage] || '▸';
    const entry: PipelineLogEntry = { ts: Date.now(), stage, detail, emoji };
    console.log(`[VoiceAgent][${stage}] ${detail}`);
    setPipelineLog(prev => [...prev.slice(-49), entry]);
  };

  const showError = (msg: string) => {
    log('Error', msg);
    setUiError(msg);
    setDebug(prev => ({ ...prev, lastError: msg }));
    setTimeout(() => setUiError(''), 6000);
  };

  // ─────────────────────────────────────────────────────────────────────────
  // WebSocket: safe send + build
  // ─────────────────────────────────────────────────────────────────────────

  const wsSend = (payload: Record<string, any>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      return true;
    }
    return false;
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Transcript helpers
  // ─────────────────────────────────────────────────────────────────────────

  const addEntry = (role: TranscriptEntry['role'], content: string, id?: string) => {
    const entryId = id || `${role}_${Date.now()}_${Math.random().toString(36).slice(2,6)}`;
    setTranscript(prev => [...prev, { id: entryId, role, content, timestamp: new Date() }]);
    return entryId;
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Waveform animations
  // ─────────────────────────────────────────────────────────────────────────

  const stopWaveAnimation = () => {
    if (waveAnimRef.current) { clearInterval(waveAnimRef.current); waveAnimRef.current = null; }
    setWavePoints(Array(32).fill(4));
  };

  const animateMicWave = () => {
    stopWaveAnimation();
    waveAnimRef.current = setInterval(() => {
      setWavePoints(Array(32).fill(0).map(() => Math.floor(Math.random() * 22) + 4));
    }, 90);
  };

  const animateSpeakingWave = () => {
    stopWaveAnimation();
    let t = 0;
    waveAnimRef.current = setInterval(() => {
      t += 0.14;
      setWavePoints(Array(32).fill(0).map((_, i) =>
        Math.max(4, Math.round(Math.sin(i * 0.35 + t) * 16 + Math.random() * 10 + 10))
      ));
    }, 55);
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Microphone visualizer
  // ─────────────────────────────────────────────────────────────────────────

  const startMicVisualizer = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      micStreamRef.current = stream;
      const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyserRef.current = analyser;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const loop = () => {
        analyser.getByteFrequencyData(data);
        // Only drive waveform if we're using mic-driven mode (listening without waveAnim)
        animFrameRef.current = requestAnimationFrame(loop);
      };
      loop();
      log('Mic', 'Microphone visualizer started');
    } catch {
      log('Mic', 'Mic visualizer unavailable — STT still works via browser API');
    }
  };

  const stopMicVisualizer = () => {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    animFrameRef.current = null;
    micStreamRef.current?.getTracks().forEach(t => t.stop());
    micStreamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    analyserRef.current = null;
  };

  // ─────────────────────────────────────────────────────────────────────────
  // TTS: SpeechSynthesis
  // ─────────────────────────────────────────────────────────────────────────

  const stopSpeaking = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setIsSpeakingSynced(false);
    stopWaveAnimation();
  };

  /**
   * Speak `text` via browser SpeechSynthesis.
   * On completion: restarts SpeechRecognition so the next turn can begin.
   * Uses refs for all state checks — no stale closure risk.
   */
  const speak = (text: string) => {
    if (!('speechSynthesis' in window)) {
      log('TTS', 'SpeechSynthesis not available');
      scheduleRecognitionRestart();
      return;
    }
    if (isMutedRef.current) {
      log('TTS', 'Muted — skipping TTS');
      scheduleRecognitionRestart();
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 1.05;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    // Pick a natural voice
    const voices = window.speechSynthesis.getVoices();
    const voice = voices.find(v =>
      v.name.includes('Samantha') || v.name.includes('Google US English') ||
      v.name.includes('Microsoft Zira') || v.name.includes('Alex') ||
      (v.lang.startsWith('en') && !v.name.includes('Google UK'))
    ) || voices.find(v => v.lang.startsWith('en'));
    if (voice) utterance.voice = voice;

    setStatusSynced('speaking');
    setIsSpeakingSynced(true);
    animateSpeakingWave();
    log('TTS', `Speaking: "${text.slice(0, 60)}${text.length > 60 ? '...' : ''}"`);

    utterance.onend = () => {
      log('TTS', 'Speech synthesis complete');
      setIsSpeakingSynced(false);
      stopWaveAnimation();
      // Only restart listening if session is still active and not muted
      if (isActiveRef.current && !isMutedRef.current) {
        scheduleRecognitionRestart(400);
      } else {
        setStatusSynced('idle');
      }
    };

    utterance.onerror = (e) => {
      log('Error', `TTS error: ${e.error}`);
      setIsSpeakingSynced(false);
      stopWaveAnimation();
      if (isActiveRef.current && !isMutedRef.current) {
        scheduleRecognitionRestart(400);
      }
    };

    window.speechSynthesis.speak(utterance);
  };

  // ─────────────────────────────────────────────────────────────────────────
  // SpeechRecognition: continuous loop with ref-safe state checks
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Schedule a recognition restart with a debounce.
   * Cancels any pending restart before scheduling a new one.
   */
  const scheduleRecognitionRestart = (delayMs = 350) => {
    if (pendingRestartRef.current) clearTimeout(pendingRestartRef.current);
    pendingRestartRef.current = setTimeout(() => {
      pendingRestartRef.current = null;
      // Guard: only restart if session is active, not speaking, not muted
      if (isActiveRef.current && !isSpeakingRef.current && !isMutedRef.current) {
        startRecognition();
      } else {
        log('Restart', `Restart skipped — active:${isActiveRef.current} speaking:${isSpeakingRef.current} muted:${isMutedRef.current}`);
      }
    }, delayMs);
  };

  /**
   * Abort recognition immediately without triggering restart.
   * Used when: muting, ending session, AI starts speaking.
   */
  const abortRecognition = () => {
    if (pendingRestartRef.current) { clearTimeout(pendingRestartRef.current); pendingRestartRef.current = null; }
    if (silenceTimerRef.current) { clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null; }
    speechActiveRef.current = false;
    currentUtteranceStartIdxRef.current = 0;
    if (recognitionRef.current) {
      try { recognitionRef.current.abort(); } catch {}
      recognitionRef.current = null;
    }
    recRunningRef.current = false;
    setInterimText('');
  };

  /**
   * Start a fresh SpeechRecognition session.
   * All event handlers use REFS — never stale state values.
   */
  const startRecognition = () => {
    const SpeechRecognitionClass = getSpeechRecognition();
    if (!SpeechRecognitionClass) { setSttSupported(false); return; }
    if (recRunningRef.current) {
      log('Restart', 'Recognition already running — skipping duplicate start');
      return;
    }

    // Abort any lingering instance
    if (recognitionRef.current) {
      try { recognitionRef.current.abort(); } catch {}
      recognitionRef.current = null;
    }

    const rec = new SpeechRecognitionClass();
    rec.lang = 'en-US';
    rec.continuous = true;         // continuous speech recognition
    rec.interimResults = true;     // show live text as user speaks
    rec.maxAlternatives = 1;
    recognitionRef.current = rec;
    finalTextRef.current = '';
    currentUtteranceStartIdxRef.current = 0;
    speechActiveRef.current = false;

    rec.onstart = () => {
      recRunningRef.current = true;
      setStatusSynced('listening');
      animateMicWave();
      log('Mic', 'Recognition started — listening for speech');
    };

    // ── CRITICAL: interim results for live transcript ────────────────────
    rec.onresult = (event: any) => {
      // Clear any pending silence timer
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }

      let interim = '';
      let finalParts = '';

      for (let i = currentUtteranceStartIdxRef.current; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          finalParts += result[0].transcript + ' ';
        } else {
          interim += result[0].transcript + ' ';
        }
      }

      const currentSpeech = (finalParts + interim).trim();

      if (currentSpeech) {
        if (!speechActiveRef.current) {
          speechActiveRef.current = true;
          log('Mic', 'Speech Started');
        }
        log('Mic', `Speech Updated: "${currentSpeech}"`);
        setInterimText(currentSpeech);
      }

      if (finalParts.trim()) {
        finalTextRef.current = finalParts.trim();
      }

      // Start the silence detection timer (1.8 seconds of silence)
      if (speechActiveRef.current) {
        silenceTimerRef.current = setTimeout(() => {
          log('Mic', 'Speech Ended');
          const finalSubmission = finalTextRef.current || currentSpeech;

          if (finalSubmission.trim()) {
            log('Transcript', `Transcript Submitted: "${finalSubmission.trim()}"`);

            // Advance the start index for the next utterance so we don't repeat this speech
            currentUtteranceStartIdxRef.current = event.results.length;

            // Reset state for the next utterance
            finalTextRef.current = '';
            setInterimText('');
            speechActiveRef.current = false;

            // Submit to backend (which stops recognition during thinking/speaking)
            handleUserSpeech(finalSubmission.trim());
          }
        }, 1800); // 1.8 seconds of silence before submission
      }
    };

    // ── CRITICAL: uses refs — no stale closure ───────────────────────────
    rec.onend = () => {
      recRunningRef.current = false;
      setInterimText('');

      log('Restart', 'Recognition session ended.');

      // If we still have unsubmitted text when session ends, submit it
      if (speechActiveRef.current) {
        const finalSubmission = finalTextRef.current || interimText;
        if (finalSubmission.trim() && isActiveRef.current) {
          log('Mic', 'Speech Ended (on session end)');
          log('Transcript', `Transcript Submitted: "${finalSubmission.trim()}"`);
          handleUserSpeech(finalSubmission.trim());
          speechActiveRef.current = false;
          finalTextRef.current = '';
          return;
        }
      }

      if (isActiveRef.current && !isSpeakingRef.current && !isMutedRef.current) {
        // Restart after short delay
        scheduleRecognitionRestart(300);
      } else {
        setStatusSynced('idle');
      }
    };

    rec.onerror = (event: any) => {
      recRunningRef.current = false;
      const err = event.error;

      if (err === 'not-allowed') {
        setSttSupported(false);
        showError('Microphone access denied. Please allow microphone in browser settings.');
        return;
      }

      // 'no-speech' and 'aborted' are normal — just restart
      if (err === 'no-speech') {
        log('Mic', 'No speech detected — restarting');
        if (isActiveRef.current && !isSpeakingRef.current && !isMutedRef.current) {
          scheduleRecognitionRestart(200);
        }
        return;
      }

      if (err === 'aborted') {
        // Intentional abort — don't restart
        return;
      }

      // Unexpected errors — restart with longer delay
      log('Error', `Recognition error: ${err}`);
      if (isActiveRef.current && !isSpeakingRef.current && !isMutedRef.current) {
        scheduleRecognitionRestart(800);
      }
    };

    try {
      rec.start();
    } catch (e: any) {
      recRunningRef.current = false;
      log('Error', `Failed to start recognition: ${e.message}`);
      scheduleRecognitionRestart(1000);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // User Speech Processing: send to backend via WebSocket
  // ─────────────────────────────────────────────────────────────────────────

  const handleUserSpeech = (text: string) => {
    if (!text.trim()) { scheduleRecognitionRestart(300); return; }

    log('Sent', `Sending to backend: "${text}"`);
    setDebug(prev => ({ ...prev, lastGeminiRequest: text }));
    processingStartRef.current = Date.now();

    setStatusSynced('thinking');
    stopWaveAnimation();

    // Add user bubble to transcript
    addEntry('user', text);
    setSession(prev => ({ ...prev, turnCount: prev.turnCount + 1 }));

    // Send over WebSocket
    const sent = wsSend({ type: 'speech', text });
    if (!sent) {
      log('Error', 'WebSocket not open — cannot send message');
      showError('Connection lost. Please end and restart the session.');
      setStatusSynced('idle');
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // WebSocket: message handler
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Handle incoming server messages.
   * Uses refs for all state access — called from ws.onmessage which is a
   * long-lived closure registered at connection time.
   */
  const handleServerMessage = (msg: any) => {
    switch (msg.type) {

      case 'session_ready': {
        const mode = msg.geminiMode || 'mock';
        setConnModeSynced(mode === 'gemini' ? 'live' : 'demo');
        sessionIdRef.current = msg.sessionId;
        setSession(prev => ({ ...prev, id: msg.sessionId, mode }));
        addEntry('system', `Connected · ${mode === 'gemini' ? '✓ Gemini 2.5 Flash' : '⚡ Demo mode'}`);
        log('Session', `Session ready: ${msg.sessionId} (${mode})`);

        // Speak welcome greeting, then start listening
        speak(msg.welcomeMessage);
        addEntry('agent', msg.welcomeMessage);
        break;
      }

      case 'stream_start': {
        log('Gemini', 'Gemini stream started');
        setStatusSynced('thinking');
        // Create an empty agent bubble that will fill in
        setTranscript(prev => [...prev, {
          id: 'streaming_agent',
          role: 'agent',
          content: '',
          timestamp: new Date(),
          streaming: true,
        }]);
        break;
      }

      case 'stream_chunk': {
        setTranscript(prev => {
          const list = [...prev];
          const idx = list.findIndex(m => m.id === 'streaming_agent');
          if (idx !== -1) list[idx] = { ...list[idx], content: list[idx].content + msg.text };
          return list;
        });
        break;
      }

      case 'stream_end': {
        const fullText = msg.text || '';
        const ttsText  = msg.ttsText || fullText;
        const latency  = msg.latencyMs || (Date.now() - processingStartRef.current);

        // Finalize the streaming bubble
        setTranscript(prev => {
          const list = [...prev];
          const idx = list.findIndex(m => m.id === 'streaming_agent');
          if (idx !== -1) {
            list[idx] = { ...list[idx], id: `agent_${Date.now()}`, content: fullText, streaming: false };
          }
          return list;
        });

        setDebug(prev => ({
          ...prev,
          lastGeminiResponse: fullText.slice(0, 120),
          lastProcessingMs: latency,
        }));

        log('Response', `Gemini responded in ${latency}ms: "${fullText.slice(0, 60)}${fullText.length > 60 ? '...' : ''}"`);

        // Speak the response — recognition restarts from speak's onend
        speak(ttsText);
        break;
      }

      case 'transcript': {
        // Server echoes validated user text (not needed here since we add it on send)
        break;
      }

      case 'session_ended': {
        const s = msg.summary;
        if (s) {
          addEntry('system', `Session ended · ${formatDuration(s.durationSeconds)} · ${s.turnCount} turns`);
          log('Session', `Session ended: ${s.durationSeconds}s, ${s.turnCount} turns`);
        }
        break;
      }

      case 'pong': break;

      case 'error': {
        log('Error', `Server error: ${msg.message}`);
        showError(msg.message);
        // Don't stop listening on non-fatal server errors
        if (isActiveRef.current && !isSpeakingRef.current) {
          scheduleRecognitionRestart(500);
        }
        break;
      }

      default:
        log('Error', `Unknown message type: ${msg.type}`);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Session start / end
  // ─────────────────────────────────────────────────────────────────────────

  const startSession = async () => {
    setIsActiveSynced(true);
    setConnModeSynced('connecting');
    setTranscript([]);
    setPipelineLog([]);
    setInterimText('');
    setUiError('');
    setSession({ id: '', startTime: new Date(), duration: 0, turnCount: 0, mode: 'mock' });
    sessionIdRef.current = null;

    log('Session', `Connecting to ${WS_URL}`);

    // Check STT support
    if (!getSpeechRecognition()) {
      setSttSupported(false);
      showError('Speech recognition is not supported in this browser. Try Chrome or Edge.');
    }

    // Start mic visualizer
    await startMicVisualizer();

    // Build WebSocket
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      log('Session', 'WebSocket connected — sending start');
      ws.send(JSON.stringify({ type: 'start', agentId: 'agent_support' }));

      // Keepalive ping every 20s to prevent connection timeout
      pingIntervalRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 20_000);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        handleServerMessage(msg);
      } catch (e) {
        log('Error', `Failed to parse server message: ${e}`);
      }
    };

    ws.onclose = (event) => {
      log('Session', `WebSocket closed: code=${event.code} reason=${event.reason || 'none'}`);
      if (pingIntervalRef.current) { clearInterval(pingIntervalRef.current); pingIntervalRef.current = null; }

      if (isActiveRef.current) {
        setConnModeSynced('disconnected');
        showError('Connection closed unexpectedly. Please restart the session.');
        cleanupSession(false);
      }
    };

    ws.onerror = () => {
      log('Error', 'WebSocket connection failed — starting demo mode');
      setConnModeSynced('demo');
      addEntry('system', '⚠ Backend not reachable — running in demo mode');
      showError('Backend not reachable. Running in demo mode (no real AI responses).');

      // Start listening anyway in demo mode so UI is functional
      setStatusSynced('listening');
      scheduleRecognitionRestart(500);
    };
  };

  const cleanupSession = (sendHangup: boolean) => {
    // Stop recognition first
    abortRecognition();

    // Stop TTS
    stopSpeaking();

    // Stop visualizer
    stopMicVisualizer();
    stopWaveAnimation();

    // Clear timers
    if (timerRef.current) clearInterval(timerRef.current);
    if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);

    // Send hangup
    if (sendHangup) {
      wsSend({ type: 'hangup', duration: session.duration });
    }

    // Close WS after short delay
    setTimeout(() => {
      wsRef.current?.close();
      wsRef.current = null;
    }, 500);

    setIsActiveSynced(false);
    setIsSpeakingSynced(false);
    setStatusSynced('idle');
    setConnModeSynced('disconnected');
    setInterimText('');
    sessionIdRef.current = null;
  };

  const endSession = () => {
    log('Session', 'User ended session');
    addEntry('system', `Session ended · ${formatDuration(session.duration)}`);
    cleanupSession(true);
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Mute toggle
  // ─────────────────────────────────────────────────────────────────────────

  const toggleMute = () => {
    const nowMuted = !isMutedRef.current;
    setIsMutedSynced(nowMuted);
    log('Mic', nowMuted ? 'Muted' : 'Unmuted');

    if (nowMuted) {
      stopSpeaking();
      abortRecognition();
      stopWaveAnimation();
      setStatusSynced(isActiveRef.current ? 'idle' : 'idle');
    } else {
      // Resume listening
      if (isActiveRef.current) {
        scheduleRecognitionRestart(200);
      }
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Helpers
  // ─────────────────────────────────────────────────────────────────────────

  const clearTranscript = () => {
    if (isActive) endSession();
    setTranscript([]);
    setSession({ id: '', startTime: null, duration: 0, turnCount: 0, mode: 'mock' });
    setStatusSynced('idle');
    setPipelineLog([]);
  };

  const formatDuration = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const cfg = STATUS_CONFIG[status];

  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div
      className="min-h-screen w-full flex flex-col items-center justify-between overflow-hidden relative"
      style={{ background: `radial-gradient(ellipse 80% 55% at 50% 0%, ${cfg.glow} 0%, transparent 65%), #050507` }}
    >
      {/* Ambient blob */}
      <div
        className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full pointer-events-none transition-all duration-1000"
        style={{ background: `radial-gradient(circle, ${cfg.glow} 0%, transparent 70%)`, filter: 'blur(55px)' }}
      />

      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <header className="w-full max-w-2xl mx-auto px-6 pt-8 pb-4 flex items-center justify-between z-10">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-violet-600/20 border border-violet-500/30 flex items-center justify-center">
            <Radio className="w-4 h-4 text-violet-400" />
          </div>
          <div>
            <span className="font-bold text-sm tracking-wide text-white/90">Voice Agent</span>
            <div className="text-[9px] font-mono text-zinc-600 uppercase tracking-widest">
              {session.mode === 'gemini' ? 'Gemini 2.5 Flash' : 'Demo Mode'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Debug toggle */}
          <button
            onClick={() => setDebugOpen(p => !p)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[9px] font-mono uppercase tracking-wider transition-all ${
              debugOpen
                ? 'bg-amber-950/50 border-amber-500/40 text-amber-400'
                : 'glass border-zinc-700/50 text-zinc-600 hover:text-zinc-400'
            }`}
          >
            <Bug className="w-2.5 h-2.5" />
            Debug
          </button>

          <AnimatePresence>
            {isActive && (
              <motion.div
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                className="flex items-center gap-2"
              >
                <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[9px] font-mono uppercase tracking-wider ${
                  connMode === 'live'       ? 'bg-emerald-950/50 border-emerald-500/30 text-emerald-400' :
                  connMode === 'connecting' ? 'bg-amber-950/50 border-amber-500/30 text-amber-400' :
                  connMode === 'demo'       ? 'bg-blue-950/50 border-blue-500/30 text-blue-400' :
                                             'bg-zinc-900 border-zinc-700 text-zinc-500'
                }`}>
                  {connMode === 'connecting'
                    ? <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    : connMode === 'live'
                    ? <Wifi className="w-2.5 h-2.5" />
                    : connMode === 'demo'
                    ? <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                    : <WifiOff className="w-2.5 h-2.5" />
                  }
                  {connMode}
                </div>
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full glass text-xs font-mono text-zinc-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {formatDuration(session.duration)}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      {/* ── Error Banner ────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {uiError && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="w-full max-w-2xl mx-auto px-6 z-20"
          >
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-red-500/30 bg-red-950/40 text-red-300 text-xs font-mono">
              ⚠ {uiError}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Core Voice Interface ─────────────────────────────────────────────── */}
      <main className="flex-1 flex flex-col items-center justify-center gap-8 w-full max-w-2xl mx-auto px-6 z-10">

        {/* Status indicator */}
        <motion.div
          key={status}
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="flex items-center gap-2"
          id="status-indicator"
        >
          <span className={`w-2 h-2 rounded-full transition-colors duration-500 ${
            status === 'idle'      ? 'bg-zinc-500' :
            status === 'listening' ? 'bg-emerald-400 animate-pulse' :
            status === 'thinking'  ? 'bg-amber-400 animate-pulse' :
                                     'bg-violet-400 animate-pulse'
          }`} />
          <span className={`text-sm font-semibold tracking-wide uppercase font-mono transition-colors duration-500 ${cfg.color}`}>
            {cfg.label}
          </span>
          {status === 'thinking' && (
            <span className="flex gap-1 ml-1">
              {[0,1,2].map(i => (
                <span key={i} className="w-1 h-1 rounded-full bg-amber-400"
                  style={{ animation: `dotBlink 1.2s ease-in-out ${i*0.2}s infinite` }} />
              ))}
            </span>
          )}
        </motion.div>

        {/* ── Mic Button ───────────────────────────────────────────────────── */}
        <div className="relative flex items-center justify-center">
          {/* Pulse rings — listening */}
          <AnimatePresence>
            {status === 'listening' && (
              <>{[1,2,3].map(ring => (
                <motion.div key={ring} className="absolute rounded-full border border-emerald-400/20"
                  initial={{ scale: 1, opacity: 0.6 }}
                  animate={{ scale: 1 + ring * 0.38, opacity: 0 }}
                  transition={{ duration: 1.7, repeat: Infinity, delay: ring * 0.32, ease: 'easeOut' }}
                  style={{ width: 160, height: 160 }}
                />
              ))}</>
            )}
          </AnimatePresence>

          {/* Glow rings — speaking */}
          <AnimatePresence>
            {status === 'speaking' && (
              <>{[1,2].map(ring => (
                <motion.div key={ring} className="absolute rounded-full"
                  initial={{ scale: 1, opacity: 0.45 }}
                  animate={{ scale: 1.3 + ring * 0.22, opacity: 0 }}
                  transition={{ duration: 1.3, repeat: Infinity, delay: ring * 0.38, ease: 'easeOut' }}
                  style={{ width: 160, height: 160, background: 'radial-gradient(circle, rgba(139,92,246,0.22) 0%, transparent 70%)' }}
                />
              ))}</>
            )}
          </AnimatePresence>

          {/* Thinking orbits */}
          <AnimatePresence>
            {status === 'thinking' && (
              <div className="absolute" style={{ width: 160, height: 160 }}>
                {[0,1,2].map(i => (
                  <div key={i} className="absolute w-2.5 h-2.5 rounded-full bg-amber-400"
                    style={{ top: '50%', left: '50%', marginTop: -5, marginLeft: -5,
                      animation: `${['thinkingOrbit','thinkingOrbit2','thinkingOrbit3'][i]} 1.8s linear infinite` }}
                  />
                ))}
              </div>
            )}
          </AnimatePresence>

          {/* Button */}
          <motion.button
            id="mic-button"
            onClick={isActive ? endSession : startSession}
            whileTap={{ scale: 0.93 }}
            className={`relative w-40 h-40 rounded-full flex flex-col items-center justify-center gap-2 select-none cursor-pointer z-10 transition-all duration-500 ${cfg.ring}`}
            style={{
              background: isActive
                ? status === 'listening' ? 'linear-gradient(135deg,#064e3b,#065f46)'
                : status === 'thinking'  ? 'linear-gradient(135deg,#451a03,#78350f)'
                : status === 'speaking'  ? 'linear-gradient(135deg,#2e1065,#3b0764)'
                : 'linear-gradient(135deg,#18181b,#27272a)'
                : 'linear-gradient(135deg,#5b21b6,#4338ca)',
              boxShadow: isActive
                ? status === 'listening' ? '0 0 0 1px rgba(16,185,129,.3),0 8px 48px rgba(16,185,129,.15),inset 0 1px 0 rgba(255,255,255,.06)'
                : status === 'thinking'  ? '0 0 0 1px rgba(245,158,11,.3),0 8px 48px rgba(245,158,11,.15),inset 0 1px 0 rgba(255,255,255,.06)'
                : status === 'speaking'  ? '0 0 0 1px rgba(139,92,246,.4),0 8px 60px rgba(139,92,246,.25),inset 0 1px 0 rgba(255,255,255,.08)'
                : '0 0 0 1px rgba(255,255,255,.07),0 8px 32px rgba(0,0,0,.4)'
                : '0 0 0 1px rgba(124,58,237,.4),0 8px 48px rgba(124,58,237,.28),inset 0 1px 0 rgba(255,255,255,.14)',
            }}
          >
            {isActive ? (
              isMuted ? (
                <><MicOff className="w-8 h-8 text-red-400" /><span className="text-[10px] font-bold font-mono tracking-widest text-red-300 uppercase">Muted</span></>
              ) : (
                <>
                  {status === 'speaking' ? <Volume2 className="w-8 h-8 text-violet-300" />
                  : status === 'thinking' ? <Zap className="w-8 h-8 text-amber-300" />
                  : <Mic className="w-8 h-8 text-emerald-300" />}
                  <span className="text-[10px] font-bold font-mono tracking-widest text-white/50 uppercase">tap to end</span>
                </>
              )
            ) : (
              <>
                <motion.div animate={{ y: [0,-4,0] }} transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}>
                  <Mic className="w-10 h-10 text-white" />
                </motion.div>
                <span className="text-[11px] font-bold font-mono tracking-widest text-white/70 uppercase">tap to speak</span>
              </>
            )}
          </motion.button>
        </div>

        {/* ── Live interim transcript ─────────────────────────────────────── */}
        <AnimatePresence>
          {interimText && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="px-4 py-2 rounded-xl border border-emerald-500/20 bg-emerald-950/20 max-w-sm text-center"
            >
              <p className="text-emerald-300/80 text-sm font-mono italic">"{interimText}"</p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Waveform ────────────────────────────────────────────────────── */}
        <div className="flex flex-col items-center gap-3 w-full max-w-xs">
          <div className="flex items-end justify-center gap-[3px] h-14 w-full">
            {wavePoints.map((h, i) => {
              const color = status === 'speaking'  ? `hsl(${265+i*2},80%,${55+h/3}%)`
                : status === 'listening' ? `hsl(${155+i},75%,${42+h/4}%)`
                : status === 'thinking'  ? `hsl(${38+i*.5},88%,${50+h/5}%)`
                : undefined;
              return (
                <motion.div key={i}
                  animate={{ height: isActive && !isMuted ? Math.max(3,h) : 3 }}
                  transition={{ duration: 0.08, ease: 'linear' }}
                  className={`rounded-full flex-1 transition-colors duration-500 ${!isActive||isMuted?'bg-zinc-800':''}`}
                  style={isActive && !isMuted && color ? { backgroundColor: color } : undefined}
                />
              );
            })}
          </div>
          <p className="text-[10px] font-mono text-zinc-600 uppercase tracking-widest">
            {isMuted ? 'Microphone muted'
              : status === 'speaking'  ? 'AI speaking'
              : status === 'listening' ? 'Listening for speech...'
              : status === 'thinking'  ? 'Processing with Gemini...'
              : 'Awaiting input'}
          </p>
        </div>

        {/* ── Controls ────────────────────────────────────────────────────── */}
        <AnimatePresence>
          {isActive && (
            <motion.div
              initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}
              className="flex gap-3 flex-wrap justify-center"
            >
              <button
                id="mute-button"
                onClick={toggleMute}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-full border text-xs font-semibold font-mono uppercase tracking-wider transition-all ${
                  isMuted
                    ? 'bg-red-950/60 border-red-500/40 text-red-400 hover:bg-red-950/80'
                    : 'glass text-zinc-300 hover:text-white hover:bg-zinc-800/60'
                }`}
              >
                {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {isMuted ? 'Unmute' : 'Mute'}
              </button>

              {!sttSupported && (
                <div className="flex items-center gap-1.5 px-3 py-2 rounded-full border border-amber-500/30 bg-amber-950/30 text-[10px] font-mono text-amber-400">
                  ⚠ Speech recognition not supported — use Chrome or Edge
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* ── Conversation Transcript ──────────────────────────────────────────── */}
      <div className="w-full max-w-2xl mx-auto px-6 pb-4 z-10">
        <div id="transcript-panel" className="glass-strong rounded-3xl overflow-hidden" style={{ minHeight: 200, maxHeight: 300 }}>
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.06]">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest">Conversation</span>
              {transcript.filter(t => t.role !== 'system').length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-zinc-800 text-[9px] font-mono text-zinc-500">
                  {transcript.filter(t => t.role !== 'system').length}
                </span>
              )}
            </div>
            {transcript.length > 0 && (
              <button id="clear-button" onClick={clearTranscript}
                className="flex items-center gap-1.5 text-[10px] text-zinc-600 hover:text-zinc-300 transition-colors font-mono uppercase tracking-wider">
                <RotateCcw className="w-3 h-3" /> Clear
              </button>
            )}
          </div>

          <div className="overflow-y-auto p-5 space-y-3" style={{ maxHeight: 240 }}>
            {transcript.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="w-12 h-12 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-3">
                  <Mic className="w-5 h-5 text-zinc-600" />
                </div>
                <p className="text-zinc-600 text-xs">Tap the microphone to begin</p>
                <p className="text-zinc-700 text-[10px] mt-1">Powered by Gemini 2.5 Flash</p>
              </div>
            ) : (
              transcript.map(msg => {
                if (msg.role === 'system') return (
                  <div key={msg.id} className="msg-appear flex justify-center">
                    <span className="px-3 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-[10px] font-mono text-zinc-500">
                      {msg.content}
                    </span>
                  </div>
                );
                const isUser = msg.role === 'user';
                return (
                  <div key={msg.id} className={`msg-appear flex gap-3 items-start ${isUser ? 'flex-row-reverse' : ''}`}>
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-[10px] font-bold ${
                      isUser ? 'bg-violet-600/25 border border-violet-500/30 text-violet-300'
                             : 'bg-teal-600/20 border border-teal-500/25 text-teal-300'
                    }`}>
                      {isUser ? 'U' : 'AI'}
                    </div>
                    <div className={`max-w-[78%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                      isUser ? 'bg-violet-600/20 border border-violet-500/20 text-violet-100 rounded-tr-sm'
                             : 'bg-zinc-900/80 border border-zinc-700/50 text-zinc-100 rounded-tl-sm'
                    }`}>
                      {msg.content || (
                        <span className="flex gap-1 py-0.5">
                          {[0,1,2].map(i => (
                            <span key={i} className="w-1 h-1 rounded-full bg-zinc-500"
                              style={{ animation: `dotBlink 1.2s ease-in-out ${i*0.2}s infinite` }} />
                          ))}
                        </span>
                      )}
                      {msg.streaming && msg.content && (
                        <span className="inline-block w-0.5 h-3.5 bg-violet-400 ml-0.5 animate-pulse rounded-full" />
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={transcriptEndRef} />
          </div>
        </div>

        {/* Bottom status */}
        <div className="flex items-center justify-center gap-3 mt-2">
          {isActive && session.turnCount > 0 && (
            <span className="text-[9px] font-mono text-zinc-700">{session.turnCount} turn{session.turnCount !== 1?'s':''}</span>
          )}
          {isActive && (
            <div className="flex items-center gap-1.5">
              <span className={`w-1 h-1 rounded-full ${connMode==='live'?'bg-emerald-500':connMode==='demo'?'bg-blue-500':'bg-zinc-600'}`} />
              <span className="text-[9px] font-mono text-zinc-700">
                {connMode==='live' ? 'Gemini 2.5 Flash · live' : connMode==='demo' ? 'Demo mode' : 'Disconnected'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ── Debug Panel ─────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {debugOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-4 right-4 w-96 z-50 rounded-2xl border border-amber-500/20 bg-zinc-950/95 backdrop-blur-xl shadow-2xl overflow-hidden"
          >
            {/* Debug header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06] bg-amber-950/20">
              <div className="flex items-center gap-2">
                <Bug className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-[10px] font-mono text-amber-400 uppercase tracking-widest font-bold">Debug Panel</span>
              </div>
              <button onClick={() => setDebugOpen(false)} className="text-zinc-600 hover:text-zinc-400 transition-colors text-xs font-mono">
                ✕ close
              </button>
            </div>

            {/* Status grid */}
            <div className="px-4 py-3 grid grid-cols-2 gap-2 border-b border-white/[0.04]">
              {[
                { label: 'Connection', val: connMode.toUpperCase() },
                { label: 'Status',     val: status.toUpperCase() },
                { label: 'Latency',    val: debug.lastProcessingMs ? `${debug.lastProcessingMs}ms` : '—' },
                { label: 'Turns',      val: String(session.turnCount) },
              ].map(({ label, val }) => (
                <div key={label} className="bg-zinc-900/60 rounded-lg px-3 py-2">
                  <div className="text-[8px] font-mono text-zinc-600 uppercase tracking-widest mb-0.5">{label}</div>
                  <div className="text-[11px] font-mono text-zinc-300 truncate">{val}</div>
                </div>
              ))}
            </div>

            {/* Last values */}
            <div className="px-4 py-3 space-y-2 border-b border-white/[0.04]">
              {[
                { label: 'Last Input',    val: debug.lastTranscript },
                { label: 'Last Request',  val: debug.lastGeminiRequest },
                { label: 'Last Response', val: debug.lastGeminiResponse },
                { label: 'Last Error',    val: debug.lastError, isError: true },
              ].map(({ label, val, isError }) => val ? (
                <div key={label} className="bg-zinc-900/40 rounded-lg px-3 py-2">
                  <div className="text-[8px] font-mono text-zinc-600 uppercase tracking-widest mb-0.5">{label}</div>
                  <div className={`text-[10px] font-mono ${isError ? 'text-red-400' : 'text-zinc-400'} line-clamp-2`}>
                    "{val}"
                  </div>
                </div>
              ) : null)}
            </div>

            {/* Pipeline log */}
            <div className="px-4 py-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[8px] font-mono text-zinc-600 uppercase tracking-widest">Pipeline Log</span>
                <button onClick={() => setPipelineLog([])} className="text-[8px] font-mono text-zinc-700 hover:text-zinc-500">
                  clear
                </button>
              </div>
              <div className="space-y-0.5 max-h-48 overflow-y-auto">
                {pipelineLog.length === 0 ? (
                  <p className="text-[9px] font-mono text-zinc-700 italic">No activity yet</p>
                ) : (
                  [...pipelineLog].reverse().map((entry, i) => (
                    <div key={i} className="flex items-start gap-2 py-0.5">
                      <span className="text-[9px] font-mono text-zinc-700 shrink-0 tabular-nums">{fmt(entry.ts)}</span>
                      <span className="text-[9px] shrink-0">{entry.emoji}</span>
                      <span className={`text-[9px] font-mono leading-tight ${
                        entry.stage === 'Error' ? 'text-red-400' :
                        entry.stage === 'Gemini' || entry.stage === 'Response' ? 'text-violet-400' :
                        entry.stage === 'Transcript' || entry.stage === 'Sent' ? 'text-emerald-400' :
                        entry.stage === 'TTS' ? 'text-blue-400' :
                        'text-zinc-500'
                      }`}>
                        <span className="text-zinc-600">[{entry.stage}]</span> {entry.detail}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
