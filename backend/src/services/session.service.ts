/**
 * session.service.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Manages voice conversation sessions entirely in-memory for the active
 * connection lifetime. Each WebSocket connection gets its own isolated
 * session with: conversation history, session variables, and timing.
 *
 * Session Memory has two layers:
 *
 *  1. CONVERSATION HISTORY — the full raw transcript of every user and model
 *     turn, used to reconstruct the Gemini ChatSession on each request.
 *
 *  2. SESSION VARIABLES — key/value facts extracted from the conversation
 *     (e.g. name = "Pankaj", topic = "cooking"). These are injected into
 *     Gemini's context on every request so facts are never forgotten even if
 *     the history gets trimmed for token efficiency.
 *
 * Design principle: zero DB writes per turn — all state lives in RAM for the
 * duration of the WebSocket connection. Only written to DB on hangup.
 */

export interface ConversationMessage {
  role: 'user' | 'model';
  parts: string;
  timestamp: Date;
}

/** Key/value bag of facts extracted from the conversation */
export type SessionVariables = Record<string, string>;

export interface VoiceSession {
  /** Unique session ID (e.g. sess_abc123) */
  id: string;
  /** Agent persona identifier */
  agentId: string;
  /**
   * Full conversation history — only real user↔model exchange turns.
   * The welcome message is stored separately and NOT included here so
   * Gemini always receives properly alternating user/model history.
   */
  history: ConversationMessage[];
  /**
   * Extracted session variables — facts the user has mentioned.
   * e.g. { name: "Pankaj", city: "Mumbai", topic: "investments" }
   * Automatically injected into every Gemini request.
   */
  variables: SessionVariables;
  /** The agent's opening greeting (never added to turn history) */
  welcomeMessage: string;
  /** Wall-clock start time */
  startedAt: Date;
  /** Total turn count (user turns only) */
  turnCount: number;
  /** Cumulative token estimate (rough: chars / 4) */
  estimatedTokens: number;
  /** Whether the session is still live */
  active: boolean;
}

class SessionService {
  /** Map of sessionId → VoiceSession */
  private sessions = new Map<string, VoiceSession>();

  // ─── Lifecycle ─────────────────────────────────────────────────────────────

  /**
   * Create a brand-new session for an incoming WebSocket connection.
   */
  create(agentId: string): VoiceSession {
    const id = `sess_${Math.random().toString(36).slice(2, 11)}`;
    const session: VoiceSession = {
      id,
      agentId,
      history: [],
      variables: {},
      welcomeMessage: '',
      startedAt: new Date(),
      turnCount: 0,
      estimatedTokens: 0,
      active: true,
    };
    this.sessions.set(id, session);
    console.log(`[SessionService] Created session ${id} for agent ${agentId}`);
    return session;
  }

  /**
   * Retrieve an existing session.
   */
  get(sessionId: string): VoiceSession | undefined {
    return this.sessions.get(sessionId);
  }

  // ─── History management ────────────────────────────────────────────────────

  /**
   * Set the welcome message (stored separately — not added to turn history
   * because Gemini requires history to start with a user turn).
   */
  setWelcomeMessage(sessionId: string, text: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    session.welcomeMessage = text;
    session.estimatedTokens += Math.ceil(text.length / 4);
  }

  /**
   * Append a user turn to the session history and bump counters.
   */
  addUserTurn(sessionId: string, text: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.history.push({ role: 'user', parts: text, timestamp: new Date() });
    session.turnCount++;
    session.estimatedTokens += Math.ceil(text.length / 4);
  }

  /**
   * Append a model (AI) turn to the session history.
   */
  addModelTurn(sessionId: string, text: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.history.push({ role: 'model', parts: text, timestamp: new Date() });
    session.estimatedTokens += Math.ceil(text.length / 4);
  }

  /**
   * Build Gemini-compatible chat history from the session.
   *
   * Gemini's startChat({ history }) requires:
   *   - Alternating user/model turns
   *   - First turn must be 'user'
   *   - Last turn must be 'model' (current user message sent via sendMessageStream)
   *
   * This method filters the raw history to guarantee that contract,
   * excluding the current (most recent) user turn which will be sent live.
   */
  getGeminiHistory(sessionId: string): Array<{ role: string; parts: Array<{ text: string }> }> {
    const session = this.sessions.get(sessionId);
    if (!session || session.history.length === 0) return [];

    // Exclude the most recent user turn — it gets sent via sendMessageStream
    const historyForGemini = session.history.slice(0, -1);

    if (historyForGemini.length === 0) return [];

    // Enforce strict alternating user/model pattern required by Gemini.
    // Drop any leading model turns (must start with user).
    const cleaned: Array<{ role: string; parts: Array<{ text: string }> }> = [];
    let expectedRole: 'user' | 'model' = 'user';

    for (const msg of historyForGemini) {
      if (msg.role === expectedRole) {
        cleaned.push({ role: msg.role, parts: [{ text: msg.parts }] });
        expectedRole = expectedRole === 'user' ? 'model' : 'user';
      }
      // Skip out-of-sequence turns silently (e.g. double user messages)
    }

    // Limit to the most recent 10 messages (5 complete turns)
    let limited = cleaned.slice(-10);

    // Ensure the sliced list starts with a user turn
    if (limited.length > 0 && limited[0].role === 'model') {
      limited = limited.slice(1);
    }

    // History must end on a model turn for Gemini to accept the next user turn
    // If it ends on user, drop that trailing user turn
    if (limited.length > 0 && limited[limited.length - 1].role === 'user') {
      limited.pop();
    }

    return limited;
  }

  // ─── Session Variables ─────────────────────────────────────────────────────

  /**
   * Store or update a session variable.
   * Key is normalized to lowercase.
   */
  setVariable(sessionId: string, key: string, value: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    session.variables[key.toLowerCase().trim()] = value.trim();
    console.log(`[SessionService] Variable set [${sessionId}]: ${key} = "${value}"`);
  }

  /**
   * Merge multiple variables at once (from entity extraction results).
   */
  mergeVariables(sessionId: string, vars: SessionVariables): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    for (const [k, v] of Object.entries(vars)) {
      if (v && v.trim()) {
        session.variables[k.toLowerCase().trim()] = v.trim();
      }
    }
    if (Object.keys(vars).length > 0) {
      console.log(`[SessionService] Merged variables [${sessionId}]:`, session.variables);
    }
  }

  /**
   * Get all session variables for a session.
   */
  getVariables(sessionId: string): SessionVariables {
    return this.sessions.get(sessionId)?.variables ?? {};
  }

  /**
   * Format session variables as a concise memory block for Gemini's context.
   * Returns empty string if no variables have been collected yet.
   */
  formatVariablesForContext(sessionId: string): string {
    const vars = this.getVariables(sessionId);
    const entries = Object.entries(vars).filter(([, v]) => v);
    if (entries.length === 0) return '';

    const lines = entries.map(([k, v]) => `- ${k}: ${v}`).join('\n');
    return `\nFacts I know about this user from our current conversation:\n${lines}\n`;
  }

  // ─── Session end ──────────────────────────────────────────────────────────

  /**
   * Mark session as ended and return a summary.
   */
  end(sessionId: string): {
    durationSeconds: number;
    turnCount: number;
    estimatedTokens: number;
    variables: SessionVariables;
  } | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;

    session.active = false;
    const durationSeconds = Math.round((Date.now() - session.startedAt.getTime()) / 1000);

    console.log(
      `[SessionService] Ended session ${sessionId} — ${durationSeconds}s, ` +
      `${session.turnCount} turns, variables: ${JSON.stringify(session.variables)}`
    );

    // Keep session for a grace period to handle late messages
    setTimeout(() => this.sessions.delete(sessionId), 30_000);

    return {
      durationSeconds,
      turnCount: session.turnCount,
      estimatedTokens: session.estimatedTokens,
      variables: { ...session.variables },
    };
  }

  /**
   * Return a snapshot of all active sessions (for diagnostics).
   */
  getActiveSessions(): VoiceSession[] {
    return Array.from(this.sessions.values()).filter(s => s.active);
  }
}

export const sessionService = new SessionService();
