import { Router, Request, Response } from 'express';
import { db } from '../config/db';

const router = Router();

// Get all conversations
router.get('/', async (req: Request, res: Response) => {
  try {
    const queryStr = `
      SELECT c.*, a.name as agent_name 
      FROM conversations c
      JOIN agents a ON c.agent_id = a.id
      ORDER BY c.created_at DESC
    `;
    const result = await db.query(queryStr);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get detailed transcript messages for a conversation
router.get('/:id/messages', async (req: Request, res: Response) => {
  try {
    const result = await db.query(
      'SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC',
      [req.params.id]
    );
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create a new mock conversation session (for testing REST integrations)
router.post('/', async (req: Request, res: Response) => {
  const { agentId } = req.body;
  if (!agentId) {
    return res.status(400).json({ error: 'Agent ID is required' });
  }

  const sessionId = `sess_${Math.random().toString(36).substr(2, 9)}`;
  try {
    await db.query(
      'INSERT INTO conversations (id, agent_id, duration, token_count, status) VALUES ($1, $2, $3, $4, $5)',
      [sessionId, agentId, 0, 0, 'active']
    );
    res.status(201).json({ id: sessionId, agentId, status: 'active' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete conversation and associated messages
router.delete('/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    // 1. Delete associated messages
    await db.query('DELETE FROM messages WHERE conversation_id = $1', [id]);
    // 2. Delete conversation record
    const result = await db.query('DELETE FROM conversations WHERE id = $1', [id]);
    
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    
    res.json({ success: true, message: 'Conversation deleted successfully.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
