/**
 * gemini.service.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Core Gemini 2.5 Flash integration for the voice agent.
 *
 * Memory Architecture:
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │  System Prompt (persona + rules)                                    │
 * │  Session Variables Block (name, preferences, facts — always fresh)  │
 * │  Conversation History (alternating user/model turns via ChatSession) │
 * │  Current User Message (sent via sendMessageStream)                  │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * Entity extraction runs after every AI response to pull structured facts
 * (name, city, preferences, etc.) from the latest exchange, which are then
 * stored in SessionService.variables and injected into all future turns.
 */

import {
  GoogleGenerativeAI,
  ChatSession,
  Content,
  GenerateContentStreamResult,
} from '@google/generative-ai';
import dotenv from 'dotenv';

dotenv.config();

// ─── Base System Prompt ───────────────────────────────────────────────────────
// Memory context is appended dynamically per request (see buildSystemPrompt).

const BASE_SYSTEM_PROMPT = `You are a friendly, intelligent AI voice assistant. Your responses are spoken aloud to the user via text-to-speech synthesis.

CRITICAL RULES FOR VOICE OUTPUT:
- Keep responses SHORT and CONVERSATIONAL. Aim for 1-3 sentences maximum per response.
- NEVER use markdown formatting (no **bold**, no lists with dashes, no headers, no code blocks).
- Speak naturally as if in a phone conversation. Use contractions (I'm, you'll, that's).
- If you need to list items, use natural speech: "First... then... and finally..."
- End each response with either an answer or a natural follow-up question.
- Be warm, helpful, and concise. The user is speaking to you — not reading a document.
- ALWAYS use any facts you know about the user (provided below) in your responses.
- If the user tells you their name, use it naturally in conversation.
- Remember everything the user has told you in this conversation.

Your role: You are a general-purpose AI assistant — helpful, personable, and context-aware.`;

// ─── Types ────────────────────────────────────────────────────────────────────

export interface StreamChunkCallback {
  (chunk: string): void;
}

export interface ConversationHistoryItem {
  role: 'user' | 'model';
  parts: string;
}

/** Facts extracted from a single exchange */
export interface ExtractedEntities {
  [key: string]: string;
}

// ─── GeminiService ────────────────────────────────────────────────────────────

class GeminiService {
  private genAI: GoogleGenerativeAI | null = null;
  private modelName = 'gemini-2.5-flash';
  private isMock = false;

  constructor() {
    this.initialize();
  }

  // ─── Initialization ─────────────────────────────────────────────────────────

  private initialize(): void {
    const apiKey = process.env.GEMINI_API_KEY || '';
    const isValid = apiKey.length > 10 && !apiKey.includes('your_gemini_api_key');

    if (!isValid) {
      console.warn('[GeminiService] No valid GEMINI_API_KEY found. Running in mock mode.');
      this.isMock = true;
      this.genAI = null;
      return;
    }

    try {
      this.genAI = new GoogleGenerativeAI(apiKey);
      this.isMock = false;
      console.log(`[GeminiService] Initialized with model: ${this.modelName}`);
    } catch (err) {
      console.error('[GeminiService] Failed to initialize Gemini SDK:', err);
      this.isMock = true;
      this.genAI = null;
    }
  }

  reinitialize(apiKey: string): boolean {
    process.env.GEMINI_API_KEY = apiKey;
    this.initialize();
    return !this.isMock;
  }

  get isLive(): boolean {
    return !this.isMock && this.genAI !== null;
  }

  // ─── System prompt builder ───────────────────────────────────────────────────

  /**
   * Builds the full system prompt by appending the current session memory
   * (session variables) to the base persona. This ensures Gemini always has
   * the most up-to-date facts at the top of its context window.
   */
  private buildSystemPrompt(memoryContext: string): string {
    if (!memoryContext.trim()) return BASE_SYSTEM_PROMPT;
    return `${BASE_SYSTEM_PROMPT}\n${memoryContext}`;
  }

  // ─── Core: Stream a conversation turn ──────────────────────────────────────

  /**
   * Send a user message and stream Gemini's response back chunk by chunk.
   *
   * @param userText       The user's spoken message (already STT-transcribed)
   * @param history        Alternating user/model turns from SessionService
   * @param memoryContext  Formatted session variables block (e.g. "- name: Pankaj")
   * @param onChunk        Called for every streaming text chunk
   * @returns              The complete response text after streaming finishes
   */
  /**
   * Validates and sanitizes the conversation history.
   * Ensures history contains valid roles, alternates correctly, and has no null/undefined/empty parts.
   */
  private sanitizeHistory(history: any[]): Content[] {
    if (!Array.isArray(history)) {
      console.warn("=== SANITIZE HISTORY === History is not an array. Returning empty history.");
      return [];
    }

    const cleanHistory: Content[] = [];

    for (const item of history) {
      if (!item || typeof item !== 'object') {
        console.warn("=== SANITIZE HISTORY === Rejected null/undefined or non-object history item:", item);
        continue;
      }

      let role = item.role;
      if (role === 'assistant' || role === 'ai') {
        console.warn(`=== SANITIZE HISTORY === Mapping invalid role "${role}" to "model":`, item);
        role = 'model';
      } else if (role === 'system') {
        console.warn(`=== SANITIZE HISTORY === Rejecting system role item:`, item);
        continue;
      }

      if (role !== 'user' && role !== 'model') {
        console.warn(`=== SANITIZE HISTORY === Rejecting invalid role "${role}":`, item);
        continue;
      }

      if (!item.parts) {
        console.warn("=== SANITIZE HISTORY === Rejecting item with missing parts:", item);
        continue;
      }

      const cleanParts: any[] = [];
      const rawParts = Array.isArray(item.parts) ? item.parts : [item.parts];

      for (const part of rawParts) {
        if (part === null || part === undefined) {
          console.warn("=== SANITIZE HISTORY === Rejected null/undefined part:", part);
          continue;
        }

        let textVal = '';
        if (typeof part === 'string') {
          textVal = part;
        } else if (typeof part === 'object' && typeof part.text === 'string') {
          textVal = part.text;
        }

        if (textVal.trim()) {
          cleanParts.push({ text: textVal.trim() });
        } else {
          console.warn("=== SANITIZE HISTORY === Rejected empty or whitespace-only part:", part);
        }
      }

      if (cleanParts.length === 0) {
        console.warn("=== SANITIZE HISTORY === Rejecting item with empty parts:", item);
        continue;
      }

      cleanHistory.push({
        role: role as 'user' | 'model',
        parts: cleanParts,
      });
    }

    // Ensure strict user/model alternation starting with user
    const alternatingHistory: Content[] = [];
    let expectedRole: 'user' | 'model' = 'user';

    for (const item of cleanHistory) {
      if (item.role === expectedRole) {
        alternatingHistory.push(item);
        expectedRole = expectedRole === 'user' ? 'model' : 'user';
      } else {
        console.warn(`=== SANITIZE HISTORY === Out of order role. Expected "${expectedRole}" but got "${item.role}". Sanitizing/skipping item:`, item);
        if (alternatingHistory.length > 0) {
          const lastItem = alternatingHistory[alternatingHistory.length - 1];
          lastItem.parts = [...lastItem.parts, ...item.parts];
          console.log(`=== SANITIZE HISTORY === Merged consecutive "${item.role}" turn parts into previous turn.`);
        } else {
          console.warn(`=== SANITIZE HISTORY === Dropping initial model turn since ChatSession must start with a user turn.`);
        }
      }
    }

    return alternatingHistory;
  }

  // ─── Core: Stream a conversation turn ──────────────────────────────────────

  /**
   * Send a user message and stream Gemini's response back chunk by chunk.
   *
   * @param userText       The user's spoken message (already STT-transcribed)
   * @param history        Alternating user/model turns from SessionService
   * @param memoryContext  Formatted session variables block (e.g. "- name: Pankaj")
   * @param onChunk        Called for every streaming text chunk
   * @returns              The complete response text after streaming finishes
   */
  async streamConversationTurn(
    userText: string,
    history: Array<{ role: string; parts: Array<{ text: string }> }>,
    memoryContext: string,
    onChunk: StreamChunkCallback
  ): Promise<string> {
    if (this.isMock || !this.genAI) {
      return this.streamMockResponse(userText, onChunk);
    }

    // Task A: Add Comprehensive Logging (Incoming user text, history, memory context)
    console.log("=== USER MESSAGE ===", userText);
    console.log("=== HISTORY ===", JSON.stringify(history, null, 2));
    console.log("=== MEMORY ===", memoryContext);

    // Tasks B & C: Validate & Sanitize history
    const validatedHistory = this.sanitizeHistory(history);

    // Optimization logs
    const historyLength = validatedHistory.length;
    const messagesSent = historyLength + 1; // validated history turns + current user message
    
    // Estimate tokens: roughly 1 token per 4 characters of system instruction, history, and user message
    const systemPromptText = this.buildSystemPrompt(memoryContext);
    let totalChars = systemPromptText.length + userText.length;
    for (const turn of validatedHistory) {
      if (turn.parts) {
        for (const part of turn.parts) {
          if (part && typeof part.text === 'string') {
            totalChars += part.text.length;
          }
        }
      }
    }
    const tokensEstimated = Math.ceil(totalChars / 4);

    console.log("=== HISTORY LENGTH ===", historyLength);
    console.log("=== MESSAGES SENT TO GEMINI ===", messagesSent);
    console.log("=== TOKENS ESTIMATED ===", tokensEstimated);
    
    // Exact requested format logs
    console.log("History Length:", historyLength);
    console.log("Messages Sent To Gemini:", messagesSent);
    console.log("Tokens Estimated:", tokensEstimated);

    try {
      const systemPrompt = this.buildSystemPrompt(memoryContext);

      // Task A & F: Model Compatibility Check and Initialization logs
      console.log("=== GEMINI MODEL INITIALIZATION ===", this.modelName);
      const model = this.genAI.getGenerativeModel({
        model: this.modelName,
        systemInstruction: systemPrompt,
        generationConfig: {
          temperature: 0.8,
          topK: 40,
          topP: 0.95,
          maxOutputTokens: 512,
        },
      });

      // Task A: ChatSession creation log
      console.log("=== CHAT SESSION CREATION ===");
      const chat: ChatSession = model.startChat({
        history: validatedHistory,
      });

      // Task A & D: sendMessageStream request and raw response validation
      console.log("=== SEND MESSAGE STREAM REQUEST ===", userText);
      const result: GenerateContentStreamResult = await chat.sendMessageStream(userText);

      // Task D: Log raw response object
      console.log("=== RAW RESPONSE OBJECT ===", result);

      if (!result) {
        throw new Error("Gemini returned null or undefined stream result object.");
      }
      if (!result.stream) {
        throw new Error("Gemini response stream does not exist.");
      }

      let fullText = '';
      let chunkCount = 0;

      for await (const chunk of result.stream) {
        chunkCount++;
        if (!chunk) {
          console.warn(`=== GEMINI WARNING === Received null/undefined chunk at index ${chunkCount}`);
          continue;
        }

        const chunkText = chunk.text ? chunk.text() : '';
        // Task A: Log stream chunks received
        console.log("=== STREAM CHUNK RECEIVED ===", chunkText);

        if (chunkText) {
          fullText += chunkText;
          onChunk(chunkText);
        } else {
          console.warn(`=== GEMINI WARNING === Chunk at index ${chunkCount} returned empty text.`);
        }
      }

      if (!fullText.trim()) {
        console.warn("=== GEMINI WARNING === Gemini response generated empty text.");
      } else {
        // Task A: Final response log
        console.log("=== FINAL RESPONSE ===", fullText);
      }

      return fullText;

    } catch (error: any) {
      // Task A: Log complete error object on failure
      console.error("=== GEMINI ERROR ===");
      console.error(error);
      console.error(error?.stack);
      try {
        console.error(JSON.stringify(error, null, 2));
      } catch (e) {
        console.error("[GeminiService] Could not stringify error object.");
      }

      // Task F: Automatically fallback to gemini-1.5-flash, and then newer models if 404'd or 429'd
      if (this.modelName === 'gemini-2.5-flash') {
        console.warn(`[GeminiService] Model gemini-2.5-flash failed. Automatically falling back to gemini-1.5-flash...`);
        this.modelName = 'gemini-1.5-flash';
        return this.streamConversationTurn(userText, history, memoryContext, onChunk);
      } else if (this.modelName === 'gemini-1.5-flash') {
        console.warn(`[GeminiService] Model gemini-1.5-flash failed. Automatically falling back to gemini-2.0-flash...`);
        this.modelName = 'gemini-2.0-flash';
        return this.streamConversationTurn(userText, history, memoryContext, onChunk);
      } else if (this.modelName === 'gemini-2.0-flash') {
        console.warn(`[GeminiService] Model gemini-2.0-flash failed. Automatically falling back to gemini-2.5-flash-lite...`);
        this.modelName = 'gemini-2.5-flash-lite';
        return this.streamConversationTurn(userText, history, memoryContext, onChunk);
      } else if (this.modelName === 'gemini-2.5-flash-lite') {
        console.warn(`[GeminiService] Model gemini-2.5-flash-lite failed. Automatically falling back to gemini-2.0-flash-lite...`);
        this.modelName = 'gemini-2.0-flash-lite';
        return this.streamConversationTurn(userText, history, memoryContext, onChunk);
      } else if (this.modelName === 'gemini-2.0-flash-lite') {
        console.warn(`[GeminiService] Model gemini-2.0-flash-lite failed. Automatically falling back to gemini-flash-latest...`);
        this.modelName = 'gemini-flash-latest';
        return this.streamConversationTurn(userText, history, memoryContext, onChunk);
      } else if (this.modelName === 'gemini-flash-latest') {
        console.warn(`[GeminiService] Model gemini-flash-latest failed. Automatically falling back to gemini-3.5-flash...`);
        this.modelName = 'gemini-3.5-flash';
        return this.streamConversationTurn(userText, history, memoryContext, onChunk);
      }

      // Task E: Safe response that preserves session continuity
      const fallbackResponse = "I had a temporary connection issue. Could you please say that again?";
      onChunk(fallbackResponse);
      return fallbackResponse;
    }
  }

  // ─── Entity / Variable Extraction ───────────────────────────────────────────

  /**
   * Extract structured facts from the latest user message and AI response.
   */
  async extractEntities(
    userText: string,
    aiResponse: string,
    existingVariables: Record<string, string>
  ): Promise<ExtractedEntities> {
    if (this.isMock || !this.genAI) {
      return this.mockExtractEntities(userText);
    }

    try {
      const model = this.genAI.getGenerativeModel({
        model: this.modelName,
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
          maxOutputTokens: 256,
        },
      });

      const existingContext = Object.keys(existingVariables).length > 0
        ? `Already known: ${JSON.stringify(existingVariables)}`
        : 'Nothing known yet.';

      const prompt = `Extract any personal facts or preferences the user mentioned in this exchange. Return ONLY newly mentioned or corrected facts as a flat JSON object. If nothing new was mentioned, return {}.

${existingContext}

User said: "${userText}"
AI responded: "${aiResponse}"

Rules:
- Keys must be simple lowercase words (name, city, company, language, age, topic, preference, etc.)
- Values must be the exact thing mentioned (e.g. name: "Pankaj", city: "Mumbai")
- Do NOT include facts already in "Already known" unless the user corrected them
- Return {} if nothing personal or factual was shared
- Maximum 5 key/value pairs
- Return valid JSON only, no explanation`;

      const result = await model.generateContent(prompt);
      const text = result.response.text().trim();

      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return {};

      const parsed = JSON.parse(jsonMatch[0]);

      const clean: ExtractedEntities = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.trim() && typeof k === 'string') {
          clean[k] = v;
        }
      }

      return clean;

    } catch (err: any) {
      console.warn('[GeminiService] Entity extraction failed (non-fatal):', err.message?.slice(0, 80));
      // Try with fallback models sequentially if it fails
      if (this.modelName === 'gemini-2.5-flash') {
        console.warn(`[GeminiService] Entity extraction failed with gemini-2.5-flash. Switching model to gemini-1.5-flash.`);
        this.modelName = 'gemini-1.5-flash';
        return this.extractEntities(userText, aiResponse, existingVariables);
      } else if (this.modelName === 'gemini-1.5-flash') {
        console.warn(`[GeminiService] Entity extraction failed with gemini-1.5-flash. Switching model to gemini-2.0-flash.`);
        this.modelName = 'gemini-2.0-flash';
        return this.extractEntities(userText, aiResponse, existingVariables);
      } else if (this.modelName === 'gemini-2.0-flash') {
        console.warn(`[GeminiService] Entity extraction failed with gemini-2.0-flash. Switching model to gemini-2.5-flash-lite.`);
        this.modelName = 'gemini-2.5-flash-lite';
        return this.extractEntities(userText, aiResponse, existingVariables);
      } else if (this.modelName === 'gemini-2.5-flash-lite') {
        console.warn(`[GeminiService] Entity extraction failed with gemini-2.5-flash-lite. Switching model to gemini-2.0-flash-lite.`);
        this.modelName = 'gemini-2.0-flash-lite';
        return this.extractEntities(userText, aiResponse, existingVariables);
      } else if (this.modelName === 'gemini-2.0-flash-lite') {
        console.warn(`[GeminiService] Entity extraction failed with gemini-2.0-flash-lite. Switching model to gemini-flash-latest.`);
        this.modelName = 'gemini-flash-latest';
        return this.extractEntities(userText, aiResponse, existingVariables);
      } else if (this.modelName === 'gemini-flash-latest') {
        console.warn(`[GeminiService] Entity extraction failed with gemini-flash-latest. Switching model to gemini-3.5-flash.`);
        this.modelName = 'gemini-3.5-flash';
        return this.extractEntities(userText, aiResponse, existingVariables);
      }
      return {};
    }
  }

  // ─── Simple non-streaming generation ────────────────────────────────────────

  /**
   * Generate a single response. Used for the welcome greeting.
   */
  async generateResponse(prompt: string, systemOverride?: string): Promise<string> {
    if (this.isMock || !this.genAI) {
      return "Hello! I'm your AI voice assistant. How can I help you today?";
    }

    try {
      const model = this.genAI.getGenerativeModel({
        model: this.modelName,
        systemInstruction: systemOverride || BASE_SYSTEM_PROMPT,
        generationConfig: { temperature: 0.7, maxOutputTokens: 128 },
      });

      const result = await model.generateContent(prompt);
      return result.response.text() || "Hello! I'm your AI assistant. How can I help you today?";
    } catch (err: any) {
      console.error('[GeminiService] Generate error:', err.message || err);
      if (this.modelName === 'gemini-2.5-flash') {
        console.warn(`[GeminiService] generateResponse failed with gemini-2.5-flash. Retrying with gemini-1.5-flash fallback.`);
        this.modelName = 'gemini-1.5-flash';
        return this.generateResponse(prompt, systemOverride);
      } else if (this.modelName === 'gemini-1.5-flash') {
        console.warn(`[GeminiService] generateResponse failed with gemini-1.5-flash. Retrying with gemini-2.0-flash fallback.`);
        this.modelName = 'gemini-2.0-flash';
        return this.generateResponse(prompt, systemOverride);
      } else if (this.modelName === 'gemini-2.0-flash') {
        console.warn(`[GeminiService] generateResponse failed with gemini-2.0-flash. Retrying with gemini-2.5-flash-lite fallback.`);
        this.modelName = 'gemini-2.5-flash-lite';
        return this.generateResponse(prompt, systemOverride);
      } else if (this.modelName === 'gemini-2.5-flash-lite') {
        console.warn(`[GeminiService] generateResponse failed with gemini-2.5-flash-lite. Retrying with gemini-2.0-flash-lite fallback.`);
        this.modelName = 'gemini-2.0-flash-lite';
        return this.generateResponse(prompt, systemOverride);
      } else if (this.modelName === 'gemini-2.0-flash-lite') {
        console.warn(`[GeminiService] generateResponse failed with gemini-2.0-flash-lite. Retrying with gemini-flash-latest fallback.`);
        this.modelName = 'gemini-flash-latest';
        return this.generateResponse(prompt, systemOverride);
      } else if (this.modelName === 'gemini-flash-latest') {
        console.warn(`[GeminiService] generateResponse failed with gemini-flash-latest. Retrying with gemini-3.5-flash fallback.`);
        this.modelName = 'gemini-3.5-flash';
        return this.generateResponse(prompt, systemOverride);
      }
      return "Hello! I'm your AI voice assistant. How can I help you today?";
    }
  }

  // ─── Mock mode ─────────────────────────────────────────────────────────────

  private async streamMockResponse(
    userText: string,
    onChunk: StreamChunkCallback
  ): Promise<string> {
    const lower = userText.toLowerCase();
    let text = '';

    if (lower.includes('hello') || lower.includes('hi')) {
      text = "Hello! I'm your AI voice assistant in demo mode. What can I help you with?";
    } else if (lower.includes('my name is')) {
      const nameMatch = userText.match(/my name is (\w+)/i);
      const name = nameMatch?.[1] || 'there';
      text = `Nice to meet you, ${name}! How can I help you today?`;
    } else if (lower.includes('what is my name') || lower.includes("what's my name")) {
      text = "I'm in demo mode so I can't recall that. With your Gemini API key, I'll remember everything you tell me!";
    } else if (lower.includes('bye') || lower.includes('goodbye')) {
      text = "Goodbye! It was great chatting with you. Take care!";
    } else {
      text = "That's interesting! In demo mode I can't give a full response, but with the Gemini API key configured I'll answer properly. Is there anything else I can help with?";
    }

    for (const word of text.split(' ')) {
      onChunk(word + ' ');
      await new Promise(r => setTimeout(r, 55 + Math.random() * 25));
    }
    return text;
  }

  private mockExtractEntities(userText: string): ExtractedEntities {
    const result: ExtractedEntities = {};
    const nameMatch = userText.match(/my name is (\w+)/i);
    if (nameMatch) result['name'] = nameMatch[1];
    const cityMatch = userText.match(/(?:from|in|live in) (\w+)/i);
    if (cityMatch) result['city'] = cityMatch[1];
    return result;
  }

  // ─── Status ─────────────────────────────────────────────────────────────────

  getStatus(): { model: string; live: boolean; mode: 'gemini' | 'mock' } {
    return {
      model: this.modelName,
      live: this.isLive,
      mode: this.isMock ? 'mock' : 'gemini',
    };
  }
}

export const geminiService = new GeminiService();
