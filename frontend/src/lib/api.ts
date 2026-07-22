const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';
export const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:5000/voice';

export interface Agent {
  id: string;
  name: string;
  systemPrompt: string;
  voice: string;
  temperature: number;
  tools: string[];
  model: string;
  status: string;
  created_at?: string;
}

export interface Conversation {
  id: string;
  agent_id: string;
  agent_name?: string;
  duration: number;
  token_count: number;
  status: string;
  created_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: 'user' | 'agent' | 'system' | 'tool';
  content: string;
  audio_url?: string;
  duration?: number;
  created_at: string;
}

export interface KnowledgeBase {
  id: string;
  name: string;
  description: string;
  file_name: string;
  file_type: string;
  file_size: number;
  vector_collection: string;
  chunk_count: number;
  embedding_status: 'pending' | 'processing' | 'embedding' | 'complete' | 'error';
  status: 'syncing' | 'synced' | 'error';
  created_at: string;
}

export interface KBChunk {
  chunkIndex: number;
  text: string;
  textLength: number;
  kbId: string;
  fileName: string;
}

export interface RAGChunk {
  index: number;
  text: string;
  score: number;
  source: string;
  kbId: string;
  chunkIndex: number;
}

export interface RAGResult {
  query: string;
  chunks: RAGChunk[];
  answer: string;
  sources: { name: string; kbId: string }[];
  totalChunksSearched: number;
}

export interface Workflow {
  id: string;
  name: string;
  description: string;
  nodes: any[];
  edges: any[];
  created_at?: string;
}

export interface Memory {
  id: string;
  user_key: string;
  fact: string;
  created_at: string;
}

export interface DashboardStats {
  totalConversations: number;
  totalBookings: number;
  activeSessions: number;
  successfulTasks: number;
  averageResponseTime: number;
  toolExecutions: number;
  knowledgeBaseUsage: number;
  agentCount: number;
  performanceScore: number;
}

export interface ProviderInfo {
  name: string;
  label: string;
  status: string;
  isDefault: boolean;
}

export interface SettingsData {
  activeProvider: string;
  providers: ProviderInfo[];
  systemVersion: string;
  geminiApiKey: string;
  hasApiKey: boolean;
  appName: string;
  voiceEnabled: boolean;
  voiceSpeed: number;
  voiceLanguage: string;
}

export const api = {
  // Agents
  async getAgents(): Promise<Agent[]> {
    const res = await fetch(`${BASE_URL}/agents`);
    return res.json();
  },
  async getAgent(id: string): Promise<Agent> {
    const res = await fetch(`${BASE_URL}/agents/${id}`);
    return res.json();
  },
  async createAgent(agent: Omit<Agent, 'id' | 'status'>): Promise<Agent> {
    const res = await fetch(`${BASE_URL}/agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(agent),
    });
    return res.json();
  },
  async updateAgent(id: string, agent: Partial<Agent>): Promise<Agent> {
    const res = await fetch(`${BASE_URL}/agents/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(agent),
    });
    return res.json();
  },
  async deleteAgent(id: string): Promise<{ success: boolean }> {
    const res = await fetch(`${BASE_URL}/agents/${id}`, { method: 'DELETE' });
    return res.json();
  },

  // Conversations
  async getConversations(): Promise<Conversation[]> {
    const res = await fetch(`${BASE_URL}/conversations`);
    return res.json();
  },
  async getConversationMessages(id: string): Promise<Message[]> {
    const res = await fetch(`${BASE_URL}/conversations/${id}/messages`);
    return res.json();
  },
  async deleteConversation(id: string): Promise<{ success: boolean }> {
    const res = await fetch(`${BASE_URL}/conversations/${id}`, { method: 'DELETE' });
    return res.json();
  },

  // Knowledge Base
  async getKnowledgeBases(): Promise<KnowledgeBase[]> {
    const res = await fetch(`${BASE_URL}/knowledge`);
    return res.json();
  },
  async uploadDocument(formData: FormData): Promise<KnowledgeBase> {
    const res = await fetch(`${BASE_URL}/knowledge/upload`, {
      method: 'POST',
      body: formData,
    });
    return res.json();
  },
  async syncDocument(name: string, description: string, content: string): Promise<KnowledgeBase> {
    const res = await fetch(`${BASE_URL}/knowledge/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description, content }),
    });
    return res.json();
  },
  async getKBChunks(id: string): Promise<KBChunk[]> {
    const res = await fetch(`${BASE_URL}/knowledge/${id}/chunks`);
    return res.json();
  },
  async queryKnowledge(query: string, kbIds?: string[], limit?: number): Promise<RAGResult> {
    const res = await fetch(`${BASE_URL}/knowledge/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, kbIds, limit }),
    });
    return res.json();
  },
  async deleteKnowledgeBase(id: string): Promise<{ success: boolean }> {
    const res = await fetch(`${BASE_URL}/knowledge/${id}`, { method: 'DELETE' });
    return res.json();
  },

  // Workflows
  async getWorkflows(): Promise<Workflow[]> {
    const res = await fetch(`${BASE_URL}/workflows`);
    return res.json();
  },
  async createWorkflow(wf: Omit<Workflow, 'id'>): Promise<Workflow> {
    const res = await fetch(`${BASE_URL}/workflows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(wf),
    });
    return res.json();
  },
  async updateWorkflow(id: string, wf: Partial<Workflow>): Promise<Workflow> {
    const res = await fetch(`${BASE_URL}/workflows/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(wf),
    });
    return res.json();
  },
  async deleteWorkflow(id: string): Promise<{ success: boolean }> {
    const res = await fetch(`${BASE_URL}/workflows/${id}`, { method: 'DELETE' });
    return res.json();
  },

  // Memories
  async getAgentMemories(agentId: string): Promise<Memory[]> {
    const res = await fetch(`${BASE_URL}/memory/agent/${agentId}`);
    return res.json();
  },
  async deleteMemory(id: string): Promise<{ success: boolean }> {
    const res = await fetch(`${BASE_URL}/memory/${id}`, { method: 'DELETE' });
    return res.json();
  },
  async addMemory(agentId: string, fact: string): Promise<Memory> {
    const res = await fetch(`${BASE_URL}/memory/agent/${agentId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fact }),
    });
    return res.json();
  },

  // Analytics
  async getDashboardStats(): Promise<DashboardStats> {
    const res = await fetch(`${BASE_URL}/analytics/dashboard`);
    return res.json();
  },
  async getChartData(): Promise<{ labels: string[]; conversations: number[]; bookings: number[]; latency: number[]; cost: number[] }> {
    const res = await fetch(`${BASE_URL}/analytics/charts`);
    return res.json();
  },

  // Settings
  async getSettings(): Promise<SettingsData> {
    const res = await fetch(`${BASE_URL}/settings`);
    return res.json();
  },
  async updateProvider(provider: string): Promise<{ success: boolean; activeProvider: string }> {
    const res = await fetch(`${BASE_URL}/settings/provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider }),
    });
    return res.json();
  },
  async updateApiKey(apiKey: string): Promise<{ success: boolean; maskedKey: string }> {
    const res = await fetch(`${BASE_URL}/settings/api-key`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    });
    return res.json();
  },
  async testConnection(): Promise<{ success: boolean; mode: string; message: string; latencyMs: number }> {
    const res = await fetch(`${BASE_URL}/settings/test-connection`, {
      method: 'POST',
    });
    return res.json();
  },
  async updateAppName(appName: string): Promise<{ success: boolean; appName: string }> {
    const res = await fetch(`${BASE_URL}/settings/app-name`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appName }),
    });
    return res.json();
  },
  async updateVoiceSettings(data: { enabled?: boolean; speed?: number; language?: string }): Promise<{ success: boolean }> {
    const res = await fetch(`${BASE_URL}/settings/voice`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return res.json();
  },

  // Orchestrator
  async getOrchestrationSession(id: string): Promise<OrchestrationSession> {
    const res = await fetch(`${BASE_URL}/orchestrator/session/${id}`);
    return res.json();
  },
  async getOrchestrationLogs(conversationId?: string): Promise<OrchestrationLog[]> {
    const query = conversationId ? `?conversationId=${conversationId}` : '';
    const res = await fetch(`${BASE_URL}/orchestrator/logs${query}`);
    return res.json();
  },

  // Multi-Agents
  async getMultiAgents(): Promise<MultiAgent[]> {
    const res = await fetch(`${BASE_URL}/multi-agents`);
    return res.json();
  },
  async createMultiAgent(data: { name: string; role: string; systemPrompt: string }): Promise<MultiAgent> {
    const res = await fetch(`${BASE_URL}/multi-agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return res.json();
  },
  async deleteMultiAgent(id: string): Promise<{ success: boolean }> {
    const res = await fetch(`${BASE_URL}/multi-agents/${id}`, { method: 'DELETE' });
    return res.json();
  },
  async processMultiAgent(query: string): Promise<MultiAgentResult> {
    const res = await fetch(`${BASE_URL}/multi-agents/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    return res.json();
  },

  // ─── Tool Calling ───────────────────────────────────────────────────────
  async getToolDefinitions(): Promise<{ tools: ToolMetadata[]; rawDefinitions: any[] }> {
    const res = await fetch(`${BASE_URL}/tools/definitions`);
    return res.json();
  },
  async runTool(query: string): Promise<ToolCallRecord[]> {
    const res = await fetch(`${BASE_URL}/tools/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    return res.json();
  },
  async getToolLogs(limit?: number): Promise<ToolCallRecord[]> {
    const q = limit ? `?limit=${limit}` : '';
    const res = await fetch(`${BASE_URL}/tools/logs${q}`);
    return res.json();
  },

  // ─── Bookings ───────────────────────────────────────────────────────────
  async getBookings(params?: { status?: string; date?: string; search?: string }): Promise<Booking[]> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.date)   qs.set('date',   params.date);
    if (params?.search) qs.set('search', params.search);
    const res = await fetch(`${BASE_URL}/bookings${qs.toString() ? '?' + qs : ''}`);
    return res.json();
  },
  async getBookingStats(): Promise<BookingStats> {
    const res = await fetch(`${BASE_URL}/bookings/stats`);
    return res.json();
  },
  async getAvailability(date: string): Promise<{ date: string; available: string[]; booked: string[] }> {
    const res = await fetch(`${BASE_URL}/bookings/availability?date=${date}`);
    return res.json();
  },
  async createBooking(data: Partial<Booking>): Promise<Booking> {
    const res = await fetch(`${BASE_URL}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return res.json();
  },
  async updateBooking(id: string, data: Partial<Booking>): Promise<Booking> {
    const res = await fetch(`${BASE_URL}/bookings/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return res.json();
  },
  async deleteBooking(id: string): Promise<{ success: boolean }> {
    const res = await fetch(`${BASE_URL}/bookings/${id}`, { method: 'DELETE' });
    return res.json();
  },
};

export interface OrchestrationLog {
  id: string;
  conversationId: string;
  userInput: string;
  intentDetected: string;
  agentChosen: string;
  toolInvoked: string | null;
  toolResult: string | null;
  aiResponse: string;
  createdAt: string;
}

export interface OrchestrationSession {
  conversationId: string;
  currentState: string;
  currentIntent: string;
  sessionVariables: Record<string, string>;
  chosenAgentId: string;
  userId: string;
}

export interface MultiAgent {
  id: string;
  name: string;
  role: string;
  system_prompt: string;
  status: 'idle' | 'busy' | 'error';
  current_task: string;
  response_time: number;
  success_rate: number;
  usage_count: number;
  is_builtin: number;
  created_at: string;
}

export interface AgentTraceStep {
  agent: string;
  role: string;
  input: string;
  output: string;
  latencyMs: number;
  timestamp: string;
}

export interface MultiAgentResult {
  userQuery: string;
  coordinatorDecision: {
    selectedAgentId: string;
    selectedAgentName: string;
    reasoning: string;
  };
  trace: AgentTraceStep[];
  finalResponse: string;
  totalLatencyMs: number;
}

export interface Booking {
  id: string;
  customer_name: string;
  phone: string;
  email: string;
  date: string;
  time: string;
  service_type: string;
  duration_minutes: number;
  notes: string;
  status: 'confirmed' | 'cancelled' | 'completed' | 'rescheduled';
  confirmation_id: string;
  meeting_link: string;
  created_at: string;
  updated_at: string;
}

export interface BookingStats {
  total: number;
  confirmed: number;
  cancelled: number;
  today: number;
}

export interface ToolCallRecord {
  id: string;
  toolName: string;
  inputs: Record<string, any>;
  outputs: Record<string, any>;
  status: 'success' | 'error';
  latencyMs: number;
  userRequest: string;
  aiResponse: string;
  calledAt: string;
}

export interface ToolMetadata {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  inputs: string[];
  outputs: string[];
  examples: string[];
}
