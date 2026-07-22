import { db } from '../config/db';
import { getAIProvider } from './ai';
import { qdrantService } from './qdrant.service';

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

export type ConversationState = 'Greeting' | 'Intent Detection' | 'Information Collection' | 'Validation' | 'Action Execution' | 'Confirmation' | 'Conversation End';

interface DecisionResult {
  detectedIntent: string;
  currentState: ConversationState;
  extractedEntities: Record<string, string>;
  chosenAgentId: string;
  toolToInvoke: 'CreateTicket' | 'BookAppointment' | 'CheckStatus' | null;
  aiReplyText: string;
}

class OrchestratorService {
  private inMemoryLogs: OrchestrationLog[] = [];

  constructor() {
    this.seedMockLogs();
  }

  // Pre-seed some logs for a beautiful first look at the visual dashboard
  private seedMockLogs() {
    this.inMemoryLogs = [
      {
        id: 'olog_1',
        conversationId: 'sess_demo1',
        userInput: 'Hi, I want to learn more about the SaaSify platform pricing.',
        intentDetected: 'qualifying_pricing',
        agentChosen: 'Alex (Sales Agent)',
        toolInvoked: null,
        toolResult: null,
        aiResponse: 'Hello! I am Alex. I would love to tell you about how SaaSify automates deployment pipelines. What cloud providers are you using?',
        createdAt: new Date(Date.now() - 3600000 * 3).toISOString(),
      },
      {
        id: 'olog_2',
        conversationId: 'sess_demo1',
        userInput: 'We are on AWS. Can I schedule a demo next Monday?',
        intentDetected: 'booking_sales_demo',
        agentChosen: 'Alex (Sales Agent)',
        toolInvoked: 'BookAppointment',
        toolResult: 'Appointment booked for Monday at 10:00 AM.',
        aiResponse: 'Perfect! I have scheduled a product demo for you next Monday at 10:00 AM. Look out for an email confirmation.',
        createdAt: new Date(Date.now() - 3600000 * 2.9).toISOString(),
      },
      {
        id: 'olog_3',
        conversationId: 'sess_demo2',
        userInput: 'My server is throwing a 500 connection refused error.',
        intentDetected: 'qualifying_infrastructure',
        agentChosen: 'Jordan (Technical Support)',
        toolInvoked: 'CreateTicket',
        toolResult: 'Ticket #TCK-4819 created in helpdesk.',
        aiResponse: 'I have successfully created ticket #TCK-4819. Our support engineers will look into your Postgres settings.',
        createdAt: new Date(Date.now() - 3600000 * 12).toISOString(),
      }
    ];
  }

  public async processTurn(conversationId: string, userInput: string): Promise<DecisionResult> {
    console.log(`[Orchestrator] Processing turn for conversation: ${conversationId}`);

    // 1. Fetch conversation details
    const convRes = await db.query(
      'SELECT current_state, current_intent, session_variables, agent_id, user_id FROM conversations WHERE id = $1',
      [conversationId]
    );

    if (convRes.rows.length === 0) {
      throw new Error(`Conversation ${conversationId} not found.`);
    }

    const conv = convRes.rows[0];
    const currentState: ConversationState = conv.current_state || 'Greeting';
    const currentIntent = conv.current_intent || 'none';
    
    let sessionVariables: Record<string, string> = {};
    try {
      sessionVariables = typeof conv.session_variables === 'string' 
        ? JSON.parse(conv.session_variables) 
        : (conv.session_variables || {});
    } catch {
      sessionVariables = {};
    }

    // 2. Fetch sub-agent personas configured in DB to present choices to Gemini
    const agentsRes = await db.query('SELECT id, name, system_prompt FROM agents');
    const availableAgents = agentsRes.rows;

    // 3. Search Knowledge Base (Qdrant) for background context
    const kbRes = await db.query("SELECT id FROM knowledge_bases WHERE status = 'synced'");
    const kbIds = kbRes.rows.map((r: any) => r.id);
    let vectorContext = '';
    if (kbIds.length > 0) {
      const docs = await qdrantService.search(userInput, kbIds, 1);
      if (docs.length > 0) {
        vectorContext = `\nKnowledge base matched context:\n${docs[0].payload.text}\n`;
      }
    }

    // 3.5 Fetch conversation history for context / continuity (up to last 20 messages)
    const historyRes = await db.query(
      'SELECT role, content FROM messages WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT 20',
      [conversationId]
    );
    const historyRows = [...historyRes.rows].reverse();
    const formattedHistory = historyRows
      .filter((row: any) => !(row.role === 'user' && row.content === userInput)) // Avoid duplicating current turn's input
      .map((row: any) => `${row.role === 'user' ? 'User' : 'Assistant'}: ${row.content}`)
      .join('\n');

    // 4. Assemble system orchestrator instruction prompt
    const stateMachineInstructions = `
You are the central Conversation Orchestrator Service. Your goal is to guide the user through the Conversation State Machine:
- 'Greeting': Introduce system and welcome user.
- 'Intent Detection': Qualify customer needs (e.g. sales pricing inquiry, tech support error, account billing).
- 'Information Collection': Extract key parameters required (e.g. customer name, cloud provider, company size).
- 'Validation': Verify details match agent tools specifications.
- 'Action Execution': Trigger backend function calls (CreateTicket, BookAppointment, CheckStatus).
- 'Confirmation': Affirm final resolution output to customer.
- 'Conversation End': Conclude interaction.

Current State: ${currentState}
Current Intent: ${currentIntent}
Extracted variables in CRM: ${JSON.stringify(sessionVariables)}

Available Sub-Agents personas:
${availableAgents.map((a: any) => `- ID: ${a.id}, Name: ${a.name}, Role: ${a.system_prompt}`).join('\n')}

Active tools:
- 'CreateTicket': useful when user has technical server/deploy/database issues.
- 'BookAppointment': useful when user wants to schedule sales calls, product demos, or meetings.
- 'CheckStatus': useful when checking log system status or order health.

Search database context: ${vectorContext}

Conversation History (for continuity):
${formattedHistory || 'No previous messages.'}

Analyze user input: "${userInput}"
Decide the state transition, update CRM variables, choose the best sub-agent, evaluate if any tool should execute, and formulate a conversational response.
`;

    // Define JSON schema for structured decisions
    const decisionSchema = {
      type: 'OBJECT',
      properties: {
        detectedIntent: {
          type: 'STRING',
          description: 'Classified caller intent. (e.g. qualifying_pricing, qualifying_infrastructure, billing_dispute, booking_sales_demo, none)'
        },
        currentState: {
          type: 'STRING',
          description: 'Next state in the state machine.',
          enum: ['Greeting', 'Intent Detection', 'Information Collection', 'Validation', 'Action Execution', 'Confirmation', 'Conversation End']
        },
        extractedEntities: {
          type: 'OBJECT',
          description: 'CRM Variables extracted or updated from user text. Return all previously extracted items as well.'
        },
        chosenAgentId: {
          type: 'STRING',
          description: 'Agent ID best suited for user context.'
        },
        toolToInvoke: {
          type: 'STRING',
          description: 'Action tool to execute immediately, or null if no action needed yet.',
          enum: ['CreateTicket', 'BookAppointment', 'CheckStatus', null]
        },
        aiReplyText: {
          type: 'STRING',
          description: 'Short spoken reply confirming details or prompting user.'
        }
      },
      required: ['detectedIntent', 'currentState', 'extractedEntities', 'chosenAgentId', 'toolToInvoke', 'aiReplyText']
    };

    const aiProvider = getAIProvider();
    
    // 5. Trigger Gemini decision engine
    const decision: DecisionResult = await aiProvider.generateStructuredJson<DecisionResult>(
      userInput,
      decisionSchema,
      stateMachineInstructions
    );

    let finalToolInvoked: DecisionResult['toolToInvoke'] = decision.toolToInvoke;
    let finalToolResult: string | null = null;
    let finalReply = decision.aiReplyText;
    let nextState = decision.currentState;

    // 6. Handle Tool Execution directly inside orchestration
    if (decision.toolToInvoke) {
      nextState = 'Action Execution';
      if (decision.toolToInvoke === 'CreateTicket') {
        finalToolResult = 'Ticket #TCK-4819 created in helpdesk. Status: Pending.';
      } else if (decision.toolToInvoke === 'BookAppointment') {
        finalToolResult = 'Appointment booked for Monday at 10:00 AM.';
      } else if (decision.toolToInvoke === 'CheckStatus') {
        finalToolResult = 'System Status: Optimal. Service response latency: 12ms.';
      }

      // Re-trigger Gemini to incorporate the tool execution result in response
      const toolInstruction = `${stateMachineInstructions}\n\nTool Executed: ${decision.toolToInvoke}. Result: ${finalToolResult}. Formulate final confirmation reply.`;
      
      try {
        const finalDecision = await aiProvider.generateStructuredJson<DecisionResult>(
          `Tool executed successfully with result: ${finalToolResult}`,
          decisionSchema,
          toolInstruction
        );
        finalReply = finalDecision.aiReplyText;
        nextState = 'Confirmation';
      } catch (err) {
        console.warn('Failed to compile confirmation reply, using default template:', err);
        finalReply = `I have successfully completed that action for you. ${finalToolResult}`;
        nextState = 'Confirmation';
      }
    }

    // 7. Update conversation state and CRM entities in DB
    const mergedVariables = { ...sessionVariables, ...decision.extractedEntities };
    
    await db.query(
      'UPDATE conversations SET current_state = $1, current_intent = $2, session_variables = $3, agent_id = $4 WHERE id = $5',
      [
        nextState,
        decision.detectedIntent,
        JSON.stringify(mergedVariables),
        decision.chosenAgentId,
        conversationId
      ]
    );

    // Save final audit log
    const agentName = availableAgents.find((a: any) => a.id === decision.chosenAgentId)?.name || 'Default Agent';
    const logId = `olog_${Math.random().toString(36).substr(2, 9)}`;
    const newLog: OrchestrationLog = {
      id: logId,
      conversationId,
      userInput,
      intentDetected: decision.detectedIntent,
      agentChosen: agentName,
      toolInvoked: finalToolInvoked,
      toolResult: finalToolResult,
      aiResponse: finalReply,
      createdAt: new Date().toISOString(),
    };
    this.inMemoryLogs.unshift(newLog);

    return {
      detectedIntent: decision.detectedIntent,
      currentState: nextState,
      extractedEntities: mergedVariables,
      chosenAgentId: decision.chosenAgentId,
      toolToInvoke: finalToolInvoked,
      aiReplyText: finalReply,
    };
  }

  public getOrchestrationLogs(conversationId?: string): OrchestrationLog[] {
    if (conversationId) {
      return this.inMemoryLogs.filter(log => log.conversationId === conversationId);
    }
    return this.inMemoryLogs;
  }
}

export const orchestratorService = new OrchestratorService();
