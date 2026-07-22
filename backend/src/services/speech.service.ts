/**
 * speech.service.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Handles Speech-to-Text (STT) and Text-to-Speech (TTS) concerns for
 * the voice agent backend.
 *
 * STT: The actual speech recognition is handled in the browser via the
 *   Web Speech API (SpeechRecognition). The transcribed text arrives over
 *   WebSocket as `{ type: 'speech', text: '...' }`. This service provides
 *   server-side utilities: text cleaning, validation, and formatting.
 *
 * TTS: Audio synthesis is handled in the browser via the Web Speech API
 *   (SpeechSynthesis). The backend streams text chunks over WebSocket;
 *   the frontend synthesizes audio from the received text. This zero-
 *   latency approach avoids server-side audio encoding entirely.
 *
 * Future: Replace with Google Cloud Speech-to-Text / Cloud TTS for
 *   production-grade telephony accuracy.
 */

export interface TranscriptionResult {
  /** Cleaned, normalized text ready for Gemini */
  text: string;
  /** Confidence flag — false if text looks empty or junk */
  isValid: boolean;
  /** Character count */
  length: number;
}

export interface TTSOptions {
  /** Language-BCP47 code, e.g. 'en-US' */
  lang?: string;
  /** Speech rate 0.5–2.0 */
  rate?: number;
  /** Pitch 0–2 */
  pitch?: number;
  /** Volume 0–1 */
  volume?: number;
}

class SpeechService {
  private readonly MIN_TEXT_LENGTH = 2;
  private readonly MAX_TEXT_LENGTH = 4096;

  // ─── STT / Transcription helpers ─────────────────────────────────────────

  /**
   * Validate and clean incoming speech transcript text.
   * Returns a TranscriptionResult with normalized text.
   */
  processTranscript(rawText: string): TranscriptionResult {
    if (!rawText || typeof rawText !== 'string') {
      return { text: '', isValid: false, length: 0 };
    }

    // Normalize: trim whitespace, collapse multiple spaces
    let text = rawText.trim().replace(/\s+/g, ' ');

    // Remove common ASR artifacts
    text = text
      .replace(/\[inaudible\]/gi, '')
      .replace(/\[noise\]/gi, '')
      .replace(/\[silence\]/gi, '')
      .trim();

    const isValid =
      text.length >= this.MIN_TEXT_LENGTH &&
      text.length <= this.MAX_TEXT_LENGTH &&
      !/^[\s\.,!?]+$/.test(text); // Reject punctuation-only strings

    return { text, isValid, length: text.length };
  }

  /**
   * Detect if the user is likely ending the conversation.
   */
  isEndOfConversation(text: string): boolean {
    const lower = text.toLowerCase();
    const endPhrases = [
      'goodbye', 'bye', 'see you', 'that\'s all', 'thanks, bye',
      'i\'m done', 'end session', 'stop', 'exit', 'quit',
      'no more questions', 'that will be all',
    ];
    return endPhrases.some(phrase => lower.includes(phrase));
  }

  // ─── TTS / Synthesis helpers ─────────────────────────────────────────────

  /**
   * Prepare AI response text for TTS synthesis.
   * Strips markdown, cleans up formatting, makes it natural for speech.
   */
  prepareForSpeech(text: string): string {
    return text
      // Remove markdown bold/italic
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/\*(.*?)\*/g, '$1')
      .replace(/_(.*?)_/g, '$1')
      // Remove markdown headers
      .replace(/^#{1,6}\s+/gm, '')
      // Remove markdown links — keep link text only
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      // Remove code blocks (replace with a brief mention)
      .replace(/```[\s\S]*?```/g, 'code block')
      .replace(/`([^`]+)`/g, '$1')
      // Remove bullet points / list markers
      .replace(/^[-*+]\s+/gm, '')
      .replace(/^\d+\.\s+/gm, '')
      // Collapse excessive newlines into a single period pause
      .replace(/\n{2,}/g, '. ')
      .replace(/\n/g, ' ')
      // Clean ellipsis for natural speech
      .replace(/\.{3,}/g, '...')
      // Collapse multiple spaces
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Split a long AI response into smaller TTS-friendly chunks.
   * Splits on sentence boundaries to avoid cutting words mid-thought.
   * Each chunk is ≤ maxChunkLength characters.
   */
  splitForStreaming(text: string, maxChunkLength = 200): string[] {
    const clean = this.prepareForSpeech(text);
    if (clean.length <= maxChunkLength) return [clean];

    // Split on sentence endings
    const sentences = clean.match(/[^.!?]*[.!?]+/g) || [clean];
    const chunks: string[] = [];
    let current = '';

    for (const sentence of sentences) {
      if ((current + sentence).length > maxChunkLength && current) {
        chunks.push(current.trim());
        current = sentence;
      } else {
        current += sentence;
      }
    }

    if (current.trim()) chunks.push(current.trim());
    return chunks.filter(c => c.length > 0);
  }

  /**
   * Return default TTS options for the voice agent.
   */
  getDefaultTTSOptions(): TTSOptions {
    return {
      lang: 'en-US',
      rate: 1.0,
      pitch: 1.0,
      volume: 1.0,
    };
  }
}

export const speechService = new SpeechService();
