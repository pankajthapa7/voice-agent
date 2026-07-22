export interface IAIProvider {
  getName(): string;
  generateText(prompt: string, systemInstruction?: string): Promise<string>;
  generateStructuredJson<T>(prompt: string, schema: any, systemInstruction?: string): Promise<T>;
  streamText(prompt: string, onChunk: (text: string) => void, systemInstruction?: string): Promise<string>;
  generateEmbeddings(text: string): Promise<number[]>;
}

export type ProviderType = 'gemini' | 'openai' | 'anthropic' | 'groq' | 'openrouter' | 'ollama';
