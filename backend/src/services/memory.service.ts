import { db } from '../config/db';
import { getAIProvider } from './ai';

interface FactExtractionResult {
  facts: string[];
}

class MemoryService {
  public async extractMemoryFromConversation(conversationId: string, agentId: string): Promise<string[]> {
    try {
      // 1. Fetch transcript messages
      const msgRes = await db.query(
        'SELECT role, content FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC',
        [conversationId]
      );
      
      if (msgRes.rows.length === 0) return [];

      // Assemble transcript text
      const transcript = msgRes.rows
        .map((m: any) => `${m.role.toUpperCase()}: ${m.content}`)
        .join('\n');

      console.log(`Extracting memory for conversation ${conversationId}. Messages count: ${msgRes.rows.length}`);

      // 2. Define schema for Gemini structured output
      // In @google/generative-ai, Schema requires Type enum values
      const extractionSchema = {
        type: 'OBJECT',
        properties: {
          facts: {
            type: 'ARRAY',
            description: 'List of key facts learned about the user, their needs, preferences, or organization from the transcript. Keep facts concise, factual, and actionable.',
            items: {
              type: 'STRING'
            }
          }
        },
        required: ['facts']
      };

      const systemPrompt = `You are a memory processor for an AI Voice Agent SaaS platform. 
Analyze the provided telephone transcript and extract crucial background facts about the customer/user.
Focus on:
- Customer name and contact preferences
- Business size, goals, or problems mentioned
- Explicit choices, values, or concerns
Ignore pleasantries and ephemeral conversation flow.
Output ONLY a JSON list of facts.`;

      const prompt = `Here is the telephone transcript:\n\n${transcript}`;

      const aiProvider = getAIProvider();
      const result = await aiProvider.generateStructuredJson<FactExtractionResult>(
        prompt,
        extractionSchema,
        systemPrompt
      );

      const facts = result.facts || [];
      console.log(`Extracted facts from conversation:`, facts);

      // 3. Save extracted facts to database
      for (const fact of facts) {
        if (!fact || fact.trim() === '') continue;
        
        // Generate random unique ID for the memory row
        const memoryId = `mem_${Math.random().toString(36).substr(2, 9)}`;
        const userKey = 'default_user'; // Default mapping, can be scoped to caller number in future

        await db.query(
          'INSERT INTO memories (id, agent_id, user_key, fact) VALUES ($1, $2, $3, $4)',
          [memoryId, agentId, userKey, fact]
        );
      }

      return facts;
    } catch (err) {
      console.error('Failed to extract conversation memories:', err);
      return [];
    }
  }

  public async getAgentMemories(agentId: string): Promise<any[]> {
    const res = await db.query(
      'SELECT id, user_key, fact, created_at FROM memories WHERE agent_id = $1 ORDER BY created_at DESC',
      [agentId]
    );
    return res.rows;
  }

  public async deleteMemory(memoryId: string): Promise<boolean> {
    const res = await db.query('DELETE FROM memories WHERE id = $1', [memoryId]);
    return (res.rowCount ?? 0) > 0;
  }
}

export const memoryService = new MemoryService();
