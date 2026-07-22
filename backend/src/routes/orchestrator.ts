import { Router, Request, Response } from 'express';
import { orchestratorService } from '../services/orchestrator.service';
import { db } from '../config/db';

const router = Router();

// Get active orchestrator state for a conversation
router.get('/session/:id', async (req: Request, res: Response) => {
  try {
    const result = await db.query(
      'SELECT current_state, current_intent, session_variables, agent_id, user_id FROM conversations WHERE id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Conversation session not found.' });
    }

    const row = result.rows[0];
    res.json({
      conversationId: req.params.id,
      currentState: row.current_state,
      currentIntent: row.current_intent,
      sessionVariables: typeof row.session_variables === 'string' ? JSON.parse(row.session_variables) : row.session_variables,
      chosenAgentId: row.agent_id,
      userId: row.user_id,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get recent orchestration audit logs
router.get('/logs', (req: Request, res: Response) => {
  try {
    const convId = req.query.conversationId as string;
    const logs = orchestratorService.getOrchestrationLogs(convId);
    res.json(logs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
