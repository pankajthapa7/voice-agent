import { db } from '../config/db';
import { getAIProvider } from './ai';

// ─── Types ───────────────────────────────────────────────────────────────────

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

interface CoordinatorDecision {
  selectedAgentId: string;
  reasoning: string;
}

// ─── Service ─────────────────────────────────────────────────────────────────

class MultiAgentService {

  /**
   * Main entry point — runs the full pipeline:
   * User Query → Coordinator → Selected Specialist → Response Agent → Final Output
   */
  public async process(userQuery: string): Promise<MultiAgentResult> {
    const overallStart = Date.now();
    const trace: AgentTraceStep[] = [];

    // 1. Load all agents from DB
    const allAgentsRes = await db.query(
      "SELECT * FROM multi_agents ORDER BY created_at ASC"
    );
    const allAgents: MultiAgent[] = allAgentsRes.rows;

    if (allAgents.length === 0) {
      throw new Error('No multi-agents registered in the system.');
    }

    const coordinatorAgent = allAgents.find(a => a.role === 'coordinator');
    const responseAgent = allAgents.find(a => a.role === 'response');
    const specialistAgents = allAgents.filter(a => a.role !== 'coordinator' && a.role !== 'response');

    if (!coordinatorAgent) throw new Error('Coordinator Agent not found.');
    if (!responseAgent) throw new Error('Response Agent not found.');

    const ai = getAIProvider();

    // ─── STEP 1: Coordinator Agent ────────────────────────────────────────────
    await this.setAgentStatus(coordinatorAgent.id, 'busy', 'Analyzing user intent & selecting agent...');
    const coordStart = Date.now();

    const agentMenuList = specialistAgents.map(a =>
      `- ID: "${a.id}", Name: "${a.name}", Role: "${a.role}", Specialty: "${a.system_prompt.substring(0, 120)}..."`
    ).join('\n');

    const coordinatorInstruction = `${coordinatorAgent.system_prompt}

Available specialist agents:
${agentMenuList}

Analyze the user's query and select the SINGLE best specialist agent to handle it.
Return a valid JSON object with exactly these fields:
{
  "selectedAgentId": "<one of the agent IDs listed above>",
  "reasoning": "<1-2 sentence explanation of why this agent was selected>"
}`;

    const coordinatorDecision = await ai.generateStructuredJson<CoordinatorDecision>(
      userQuery,
      {
        type: 'OBJECT',
        properties: {
          selectedAgentId: { type: 'STRING', description: 'The ID of the selected specialist agent.' },
          reasoning: { type: 'STRING', description: 'Brief explanation of routing decision.' },
        },
        required: ['selectedAgentId', 'reasoning'],
      },
      coordinatorInstruction
    );

    const coordLatency = Date.now() - coordStart;
    trace.push({
      agent: coordinatorAgent.name,
      role: 'coordinator',
      input: userQuery,
      output: `Selected: ${coordinatorDecision.selectedAgentId} — ${coordinatorDecision.reasoning}`,
      latencyMs: coordLatency,
      timestamp: new Date().toISOString(),
    });

    await this.updateTelemetry(coordinatorAgent.id, coordLatency, true);
    await this.setAgentStatus(coordinatorAgent.id, 'idle', 'Awaiting input...');

    // ─── STEP 2: Specialist Agent ─────────────────────────────────────────────
    // Fallback: if Gemini returns a bad ID, use the first specialist
    let selectedAgent = specialistAgents.find(a => a.id === coordinatorDecision.selectedAgentId);
    if (!selectedAgent) {
      console.warn(`[MultiAgent] Coordinator chose unknown agent "${coordinatorDecision.selectedAgentId}". Falling back to first specialist.`);
      selectedAgent = specialistAgents[0];
    }

    await this.setAgentStatus(selectedAgent.id, 'busy', `Processing: "${userQuery.substring(0, 60)}..."`);
    const specialistStart = Date.now();

    const specialistResponse = await ai.generateText(userQuery, selectedAgent.system_prompt);
    const specialistLatency = Date.now() - specialistStart;

    trace.push({
      agent: selectedAgent.name,
      role: selectedAgent.role,
      input: userQuery,
      output: specialistResponse,
      latencyMs: specialistLatency,
      timestamp: new Date().toISOString(),
    });

    await this.updateTelemetry(selectedAgent.id, specialistLatency, true);
    await this.setAgentStatus(selectedAgent.id, 'idle', 'Awaiting input...');

    // ─── STEP 3: Response Agent ────────────────────────────────────────────────
    await this.setAgentStatus(responseAgent.id, 'busy', 'Formatting final voice response...');
    const responseStart = Date.now();

    const responseInstruction = `${responseAgent.system_prompt}

The specialist agent "${selectedAgent.name}" (role: ${selectedAgent.role}) has produced the following output in response to the user query "${userQuery}":

---
${specialistResponse}
---

Transform this into a polished, conversational, voice-friendly response.`;

    const finalResponse = await ai.generateText(
      `Format this specialist response for voice delivery: ${specialistResponse}`,
      responseInstruction
    );
    const responseLatency = Date.now() - responseStart;

    trace.push({
      agent: responseAgent.name,
      role: 'response',
      input: specialistResponse,
      output: finalResponse,
      latencyMs: responseLatency,
      timestamp: new Date().toISOString(),
    });

    await this.updateTelemetry(responseAgent.id, responseLatency, true);
    await this.setAgentStatus(responseAgent.id, 'idle', 'Awaiting input...');

    const totalLatencyMs = Date.now() - overallStart;

    return {
      userQuery,
      coordinatorDecision: {
        selectedAgentId: selectedAgent.id,
        selectedAgentName: selectedAgent.name,
        reasoning: coordinatorDecision.reasoning,
      },
      trace,
      finalResponse,
      totalLatencyMs,
    };
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────────

  private async setAgentStatus(id: string, status: string, currentTask: string) {
    try {
      await db.query(
        'UPDATE multi_agents SET status = $1, current_task = $2 WHERE id = $3',
        [status, currentTask, id]
      );
    } catch (err) {
      console.warn(`[MultiAgent] Failed to update status for agent ${id}:`, err);
    }
  }

  private async updateTelemetry(id: string, latencyMs: number, success: boolean) {
    try {
      // Fetch current stats
      const res = await db.query(
        'SELECT usage_count, success_rate, response_time FROM multi_agents WHERE id = $1',
        [id]
      );
      if (res.rows.length === 0) return;

      const current = res.rows[0];
      const prevCount = parseInt(current.usage_count, 10) || 0;
      const prevSuccessRate = parseFloat(current.success_rate) || 100.0;
      const prevAvgTime = parseFloat(current.response_time) || 0;

      const newCount = prevCount + 1;
      // Running average for response time
      const newAvgTime = Math.round(((prevAvgTime * prevCount) + latencyMs) / newCount);
      // Running success rate
      const successIncrement = success ? 100 : 0;
      const newSuccessRate = parseFloat(
        (((prevSuccessRate * prevCount) + successIncrement) / newCount).toFixed(1)
      );

      await db.query(
        'UPDATE multi_agents SET usage_count = $1, success_rate = $2, response_time = $3 WHERE id = $4',
        [newCount, newSuccessRate, newAvgTime, id]
      );
    } catch (err) {
      console.warn(`[MultiAgent] Failed to update telemetry for agent ${id}:`, err);
    }
  }

  public async getAllAgents(): Promise<MultiAgent[]> {
    const res = await db.query('SELECT * FROM multi_agents ORDER BY is_builtin DESC, created_at ASC');
    return res.rows;
  }

  public async createAgent(data: {
    name: string;
    role: string;
    system_prompt: string;
  }): Promise<MultiAgent> {
    const id = `ma_${Math.random().toString(36).substr(2, 9)}`;
    await db.query(
      'INSERT INTO multi_agents (id, name, role, system_prompt, is_builtin) VALUES ($1, $2, $3, $4, $5)',
      [id, data.name, data.role, data.system_prompt, 0]
    );
    const res = await db.query('SELECT * FROM multi_agents WHERE id = $1', [id]);
    return res.rows[0];
  }

  public async deleteAgent(id: string): Promise<void> {
    await db.query('DELETE FROM multi_agents WHERE id = $1 AND is_builtin = 0', [id]);
  }
}

export const multiAgentService = new MultiAgentService();
