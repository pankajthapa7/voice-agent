import { IAIProvider } from './types';

export class OpenRouterProvider implements IAIProvider {
  getName(): string {
    return 'openrouter';
  }

  async generateText(prompt: string, systemInstruction?: string): Promise<string> {
    return `[OpenRouter provider stub] Simulated response for prompt: "${prompt.slice(0, 30)}..."`;
  }

  async generateStructuredJson<T>(prompt: string, schema: any, systemInstruction?: string): Promise<T> {
    return {} as T;
  }

  async streamText(prompt: string, onChunk: (text: string) => void, systemInstruction?: string): Promise<string> {
    const text = `[OpenRouter provider stream stub] Stream response for: "${prompt.slice(0, 30)}..."`;
    const words = text.split(' ');
    for (const word of words) {
      onChunk(word + ' ');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return text;
  }

  async generateEmbeddings(text: string): Promise<number[]> {
    return Array.from({ length: 1536 }, () => Math.random() * 2 - 1);
  }
}
