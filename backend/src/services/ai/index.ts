import { IAIProvider, ProviderType } from './types';
import { GeminiProvider } from './gemini-provider';
import { OpenAIProvider } from './openai-provider';
import { AnthropicProvider } from './anthropic-provider';
import { GroqProvider } from './groq-provider';
import { OpenRouterProvider } from './openrouter-provider';
import { OllamaProvider } from './ollama-provider';

// Pre-instantiate singletons for performance
const providers: Record<ProviderType, IAIProvider> = {
  gemini: new GeminiProvider(),
  openai: new OpenAIProvider(),
  anthropic: new AnthropicProvider(),
  groq: new GroqProvider(),
  openrouter: new OpenRouterProvider(),
  ollama: new OllamaProvider(),
};

let currentProviderType: ProviderType = (process.env.DEFAULT_AI_PROVIDER as ProviderType) || 'gemini';

export function getAIProvider(type?: string): IAIProvider {
  const selectedType = (type || currentProviderType).toLowerCase() as ProviderType;
  const provider = providers[selectedType];
  
  if (!provider) {
    console.warn(`AI Provider "${selectedType}" not found. Falling back to default "${currentProviderType}".`);
    return providers[currentProviderType];
  }
  
  return provider;
}

export function setGlobalProvider(type: ProviderType) {
  if (providers[type]) {
    currentProviderType = type;
    console.log(`Global AI Provider set to: ${type}`);
    return true;
  }
  return false;
}

export function getActiveProviderType(): ProviderType {
  return currentProviderType;
}

export * from './types';
export * from './gemini-provider';
export * from './openai-provider';
export * from './anthropic-provider';
export * from './groq-provider';
export * from './openrouter-provider';
export * from './ollama-provider';
