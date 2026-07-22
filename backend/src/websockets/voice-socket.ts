/**
 * voice-socket.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * WebSocket endpoint: /voice
 *
 * Conversation flow per connection:
 *
 *  Client                                    Server
 *  ──────                                    ──────
 *  { type: 'start', agentId? }     →  Create session, send { type: 'session_ready', ... }
 *  { type: 'speech', text }        →  STT validation
 *                                       → GeminiService.streamConversationTurn()
 *                                       → { type: 'stream_start' }
 *                                       → { type: 'stream_chunk', text } (many)
 *                                       → { type: 'stream_end', text, tts }
 *  { type: 'hangup', duration }    →  End session, persist to DB
 *                                       → { type: 'session_ended', summary }
 *
 * Services used:
 *  - sessionService  : Creates/manages in-memory conversation sessions
 *  - geminiService   : Streams Gemini 2.5 Flash responses
 *  - speechService   : Validates & cleans STT transcripts, prepares TTS text
 *  - db              : Persists conversation + messages on hangup
 */

import { Server } from 'ws';
import { sessionService } from '../services/session.service';
import { geminiService } from '../services/gemini.service';
import { speechService } from '../services/speech.service';
import { db } from '../config/db';

// ─── Types ────────────────────────────────────────────────────────────────────

type IncomingMessageType = 'start' | 'speech' | 'text' | 'hangup' | 'ping';

interface IncomingMessage {
  type: IncomingMessageType;
  agentId?: string;
  text?: string;
  duration?: number;
}

// ─── Setup ────────────────────────────────────────────────────────────────────

export function setupVoiceSocket(server: any): void {
  const wss = new Server({ noServer: true });

  server.on('upgrade', (request: any, socket: any, head: any) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    if (pathname === '/voice') {
      wss.handleUpgrade(request, socket, head, ws => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', ws => {
    console.log('[VoiceSocket] New client connected');

    // Each connection tracks its own session ID
    let currentSessionId: string | null = null;
    let isConnected = true;

    // ── Helper: safe send ─────────────────────────────────────────────────────
    const send = (payload: Record<string, any>) => {
      if (isConnected && ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    };

    // ── Message handler ───────────────────────────────────────────────────────
    ws.on('message', async (data: Buffer | string) => {
      let message: IncomingMessage;

      try {
        message = JSON.parse(data.toString());
      } catch {
        send({ type: 'error', message: 'Invalid JSON payload.' });
        return;
      }

      const { type } = message;

      // ── PING (keepalive) ────────────────────────────────────────────────────
      if (type === 'ping') {
        send({ type: 'pong', ts: Date.now() });
        return;
      }

      // ── START: Initialize a new conversation session ────────────────────────
      if (type === 'start') {
        const agentId = message.agentId || 'default';

        // Create in-memory session
        const session = sessionService.create(agentId);
        currentSessionId = session.id;

        console.log(`[VoiceSocket] Session started: ${session.id}`);

        // Generate a personalized welcome greeting via Gemini
        const welcomePrompt =
          'Generate a very brief, warm, single-sentence greeting to start a voice conversation. ' +
          'Be natural and inviting. Do not use markdown.';

        const welcomeText = await geminiService.generateResponse(welcomePrompt);

        // Store welcome separately — NOT added to turn history.
        // Gemini requires history to start with a user turn; storing the
        // welcome as a model turn would break the alternating pattern.
        sessionService.setWelcomeMessage(session.id, welcomeText);

        // Persist conversation record to DB
        try {
          await db.query(
            'INSERT INTO conversations (id, agent_id, duration, token_count, status) VALUES ($1, $2, $3, $4, $5)',
            [session.id, agentId, 0, 0, 'active']
          );
        } catch (err: any) {
          console.warn('[VoiceSocket] Could not persist conversation to DB:', err.message);
        }

        // Notify client: session is ready
        send({
          type: 'session_ready',
          sessionId: session.id,
          welcomeMessage: welcomeText,
          geminiMode: geminiService.getStatus().mode,
          model: geminiService.getStatus().model,
        });

        return;
      }

      // ── SPEECH / TEXT: Process a user utterance ─────────────────────────────
      if (type === 'speech' || type === 'text') {
        if (!currentSessionId) {
          send({ type: 'error', message: 'No active session. Send { type: "start" } first.' });
          return;
        }

        const rawText = message.text || '';

        // 1. Validate & clean transcript via SpeechService
        const transcription = speechService.processTranscript(rawText);
        if (!transcription.isValid) {
          send({ type: 'error', message: 'Empty or invalid speech input.' });
          return;
        }

        const userText = transcription.text;
        console.log(`[VoiceSocket] User (${currentSessionId}): "${userText}"`);

        // 2. Record user turn in session
        sessionService.addUserTurn(currentSessionId, userText);

        // 3. Echo transcript back so frontend can display the user bubble
        send({ type: 'transcript', role: 'user', text: userText });

        // 4. Persist user message to DB
        const userMsgId = `msg_${Date.now()}_u`;
        try {
          await db.query(
            'INSERT INTO messages (id, conversation_id, role, content) VALUES ($1, $2, $3, $4)',
            [userMsgId, currentSessionId, 'user', userText]
          );
        } catch (err: any) {
          console.warn('[VoiceSocket] DB message insert failed:', err.message);
        }

        // 5. Check for end-of-conversation signal
        if (speechService.isEndOfConversation(userText)) {
          send({ type: 'conversation_end_detected', text: userText });
          // Still process the turn — let Gemini say goodbye naturally
        }

        // 6. Fetch session + build Gemini-compatible history
        const session = sessionService.get(currentSessionId);
        if (!session) {
          send({ type: 'error', message: 'Session not found.' });
          return;
        }

        // Build properly alternating user/model history for Gemini ChatSession
        const geminiHistory = sessionService.getGeminiHistory(currentSessionId);

        // Build memory context block from session variables (e.g. name, city, preferences)
        const memoryContext = sessionService.formatVariablesForContext(currentSessionId);

        // 7. Signal stream start to client
        send({ type: 'stream_start', sessionId: currentSessionId });

        // 8. Stream Gemini response — history + memory are injected here
        const startTime = Date.now();
        let fullResponse = '';

        try {
          fullResponse = await geminiService.streamConversationTurn(
            userText,
            geminiHistory,
            memoryContext,
            chunk => {
              send({ type: 'stream_chunk', text: chunk });
            }
          );
        } catch (err: any) {
          console.error('[VoiceSocket] Gemini stream error:', err.message);
          fullResponse = "I'm sorry, something went wrong. Please try again.";
          send({ type: 'stream_chunk', text: fullResponse });
        }

        const latencyMs = Date.now() - startTime;

        // 9. Record model turn in session history
        sessionService.addModelTurn(currentSessionId, fullResponse);

        // 10. Extract entities from this exchange and merge into session variables.
        //     Runs async and non-blocking — memory improves on the NEXT turn.
        const currentVars = sessionService.getVariables(currentSessionId);
        geminiService.extractEntities(userText, fullResponse, currentVars)
          .then(entities => {
            if (Object.keys(entities).length > 0) {
              sessionService.mergeVariables(currentSessionId!, entities);
            }
          })
          .catch(() => {}); // Never let extraction failure crash the flow

        // 11. Prepare TTS-clean version of the response
        const ttsText = speechService.prepareForSpeech(fullResponse);

        // 12. Signal stream end — client uses ttsText for SpeechSynthesis
        send({
          type: 'stream_end',
          text: fullResponse,
          ttsText,
          latencyMs,
          sessionId: currentSessionId,
        });

        console.log(
          `[VoiceSocket] Response streamed in ${latencyMs}ms | ` +
          `memory vars: ${Object.keys(currentVars).length} | ` +
          `"${fullResponse.slice(0, 60)}..."`
        );

        // 13. Persist AI message to DB (async, non-blocking)
        const agentMsgId = `msg_${Date.now()}_a`;
        db.query(
          'INSERT INTO messages (id, conversation_id, role, content) VALUES ($1, $2, $3, $4)',
          [agentMsgId, currentSessionId, 'agent', fullResponse]
        ).catch((err: any) => console.warn('[VoiceSocket] DB agent message insert failed:', err.message));

        return;
      }

      // ── HANGUP: End and persist the session ────────────────────────────────
      if (type === 'hangup') {
        if (!currentSessionId) {
          send({ type: 'session_ended', summary: null });
          return;
        }

        const summary = sessionService.end(currentSessionId);
        const durationSeconds = message.duration ?? summary?.durationSeconds ?? 0;

        // Update conversation record in DB, persisting session variables as JSON
        try {
          await db.query(
            "UPDATE conversations SET duration = $1, token_count = $2, session_variables = $3, status = 'completed' WHERE id = $4",
            [
              durationSeconds,
              summary?.estimatedTokens ?? 0,
              JSON.stringify(summary?.variables ?? {}),
              currentSessionId,
            ]
          );
        } catch (err: any) {
          console.warn('[VoiceSocket] DB hangup update failed:', err.message);
        }

        send({
          type: 'session_ended',
          sessionId: currentSessionId,
          summary: {
            durationSeconds,
            turnCount: summary?.turnCount ?? 0,
            estimatedTokens: summary?.estimatedTokens ?? 0,
            variables: summary?.variables ?? {},
          },
        });

        console.log(`[VoiceSocket] Session ${currentSessionId} ended. Variables:`, summary?.variables);
        currentSessionId = null;
        return;
      }

      // Unknown message type
      send({ type: 'error', message: `Unknown message type: ${type}` });
    });

    // ── Disconnect ────────────────────────────────────────────────────────────
    ws.on('close', () => {
      isConnected = false;
      console.log(`[VoiceSocket] Client disconnected. Session: ${currentSessionId ?? 'none'}`);

      // End any dangling session on abrupt disconnect
      if (currentSessionId) {
        const summary = sessionService.end(currentSessionId);
        if (summary) {
          db.query(
            "UPDATE conversations SET status = 'completed', duration = $1 WHERE id = $2",
            [summary.durationSeconds, currentSessionId]
          ).catch(() => {});
        }
      }
    });

    ws.on('error', err => {
      console.error('[VoiceSocket] WebSocket error:', err.message);
      isConnected = false;
    });
  });

  console.log('[VoiceSocket] Voice WebSocket server initialized at /voice');
}
