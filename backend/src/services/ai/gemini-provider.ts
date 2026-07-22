import { GoogleGenerativeAI, Schema } from '@google/generative-ai';
import { IAIProvider } from './types';
import dotenv from 'dotenv';

dotenv.config();

export class GeminiProvider implements IAIProvider {
  private genAI: GoogleGenerativeAI | null = null;
  private modelName = 'gemini-2.5-flash';
  private embeddingModelName = 'text-embedding-004';
  private isMock = false;
  private activeApiKey: string | null = null;

  constructor() {
    this.getClient();
  }

  private getClient(): GoogleGenerativeAI | null {
    const apiKey = process.env.GEMINI_API_KEY || '';
    const hasApiKey = apiKey && !apiKey.includes('your_gemini_api_key');
    
    if (!hasApiKey) {
      this.isMock = true;
      this.genAI = null;
      this.activeApiKey = null;
      return null;
    }

    if (this.activeApiKey !== apiKey) {
      try {
        this.genAI = new GoogleGenerativeAI(apiKey);
        this.isMock = false;
        this.activeApiKey = apiKey;
        console.log('Gemini Provider successfully initialized/updated with API key.');
      } catch (err) {
        console.error('Failed to initialize Gemini SDK, falling back to mock:', err);
        this.isMock = true;
        this.genAI = null;
        this.activeApiKey = null;
      }
    }
    
    return this.genAI;
  }

  getName(): string {
    return 'gemini';
  }

  async generateText(prompt: string, systemInstruction?: string): Promise<string> {
    const client = this.getClient();
    if (this.isMock || !client) {
      return this.getMockResponse(prompt, systemInstruction);
    }

    try {
      const model = client.getGenerativeModel({
        model: this.modelName,
        systemInstruction,
      });

      const result = await model.generateContent(prompt);
      const text = result.response.text();
      return text || 'No response text received from Gemini.';
    } catch (err: any) {
      console.error('Gemini text generation failed:', err);
      throw err;
    }
  }

  async generateStructuredJson<T>(prompt: string, schema: any, systemInstruction?: string): Promise<T> {
    const client = this.getClient();
    if (this.isMock || !client) {
      return this.getMockStructuredResponse<T>(prompt, schema, systemInstruction);
    }

    try {
      // In @google/generative-ai, we pass the responseSchema and responseMimeType in generationConfig
      const model = client.getGenerativeModel({
        model: this.modelName,
        systemInstruction,
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: schema as Schema,
        },
      });

      const result = await model.generateContent(prompt);
      const text = result.response.text();
      return JSON.parse(text) as T;
    } catch (err: any) {
      console.error('Gemini structured JSON generation failed. Attempting fallback parse...', err);
      // Try generating without strict schema and parsing manual JSON blocks
      try {
        const text = await this.generateText(
          prompt + '\n\nIMPORTANT: Respond ONLY with a valid JSON object matching the requested schema. Do not output markdown blocks or comments.',
          systemInstruction
        );
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          return JSON.parse(jsonMatch[0]) as T;
        }
        return JSON.parse(text) as T;
      } catch (innerErr) {
        throw new Error(`Failed to generate and parse structured JSON: ${innerErr}`);
      }
    }
  }

  async streamText(prompt: string, onChunk: (text: string) => void, systemInstruction?: string): Promise<string> {
    const client = this.getClient();
    if (this.isMock || !client) {
      return this.streamMockResponse(prompt, onChunk, systemInstruction);
    }

    try {
      const model = client.getGenerativeModel({
        model: this.modelName,
        systemInstruction,
      });

      const result = await model.generateContentStream(prompt);
      let fullText = '';
      for await (const chunk of result.stream) {
        const chunkText = chunk.text();
        fullText += chunkText;
        onChunk(chunkText);
      }
      return fullText;
    } catch (err: any) {
      console.error('Gemini text streaming failed:', err);
      throw err;
    }
  }

  async generateEmbeddings(text: string): Promise<number[]> {
    const client = this.getClient();
    if (this.isMock || !client) {
      // Return a random 768-dimensional mock vector for embedding fallback
      const mockVector = Array.from({ length: 768 }, () => Math.random() * 2 - 1);
      return mockVector;
    }

    try {
      const model = client.getGenerativeModel({
        model: this.embeddingModelName,
      });
      const result = await model.embedContent(text);
      return result.embedding.values;
    } catch (err: any) {
      console.error('Gemini embedding generation failed:', err);
      throw err;
    }
  }

  // MOCK LOGIC FOR LOCAL DEMO MODE
  private getMockResponse(prompt: string, systemInstruction?: string): string {
    const p = prompt.toLowerCase();
    if (systemInstruction?.toLowerCase().includes('fact') || p.includes('memory') || p.includes('fact')) {
      return `{"facts": ["User is interested in automated call routing.", "User is deploying a test application." ]}`;
    }
    if (p.includes('hello') || p.includes('hi')) {
      return 'Hello! I am your AI Voice Agent. How can I help you configure your system today?';
    }
    if (p.includes('help') || p.includes('do')) {
      return 'I can assist you with call routing, retrieving knowledge base documents, and executing automated workflows. What would you like to try?';
    }
    return `[Mock response to prompt: "${prompt.slice(0, 30)}..."] I am currently running in Demo Mode. To enable full AI functionality, please set the GEMINI_API_KEY environment variable.`;
  }

  private getMockStructuredResponse<T>(prompt: string, schema: any, systemInstruction?: string): T {
    // Return structured mock JSON depending on schema type
    const s = JSON.stringify(schema).toLowerCase();
    if (s.includes('fact') || s.includes('memories')) {
      return {
        facts: [
          'User prefers formal greetings.',
          'User is testing the settings panel.',
          'User works at a tech startup.'
        ]
      } as unknown as T;
    }
    if (s.includes('sentiment') || s.includes('analytics')) {
      return {
        sentiment: 'positive',
        category: 'general_inquiry',
        resolution_success: true,
        summary: 'Demo conversation showing successful dashboard interaction.'
      } as unknown as T;
    }
    if (s.includes('detectedintent') || s.includes('chosenagentid')) {
      let reply = 'Hello! I am your AI assistant. How can I help you?';
      const promptLower = prompt.toLowerCase();
      const systemLower = (systemInstruction || '').toLowerCase();
      const fullContext = promptLower + ' ' + systemLower;
      
      if (promptLower.includes('john') && !promptLower.includes('what is my name') && !promptLower.includes('can you tell me')) {
        reply = 'Nice to meet you, John! How can I assist you with your systems development work today?';
      } else if (promptLower.includes('what is my name') || promptLower.includes('my name is') || promptLower.includes('can you tell me what my name is')) {
        if (fullContext.includes('john')) {
          reply = 'Your name is John and you work as a systems developer.';
        } else {
          reply = 'I am not sure what your name is yet.';
        }
      }
      return {
        detectedIntent: 'qualifying_pricing',
        currentState: 'Intent Detection',
        extractedEntities: { name: 'John' },
        chosenAgentId: 'default',
        toolToInvoke: null,
        aiReplyText: reply
      } as unknown as T;
    }
    return {} as unknown as T;
  }

  private async streamMockResponse(prompt: string, onChunk: (text: string) => void, systemInstruction?: string): Promise<string> {
    const text = this.getMockResponse(prompt, systemInstruction);
    const words = text.split(' ');
    for (const word of words) {
      onChunk(word + ' ');
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    return text;
  }
}
