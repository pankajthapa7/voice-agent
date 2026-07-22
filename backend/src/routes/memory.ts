import { Router, Request, Response } from 'express';
import { memoryService } from '../services/memory.service';
import { db } from '../config/db';

const router = Router();

// Get memory items for an agent
router.get('/agent/:agentId', async (req: Request, res: Response) => {
  try {
    const list = await memoryService.getAgentMemories(req.params.agentId);
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete a specific memory fact
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const success = await memoryService.deleteMemory(req.params.id);
    if (!success) {
      return res.status(404).json({ error: 'Memory fact not found' });
    }
    res.json({ success: true, message: 'Fact forgotten successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Manual insert memory fact
router.post('/agent/:agentId', async (req: Request, res: Response) => {
  const { fact } = req.body;
  if (!fact) {
    return res.status(400).json({ error: 'Fact content is required' });
  }

  const id = `mem_${Math.random().toString(36).substr(2, 9)}`;
  try {
    await db.query(
      'INSERT INTO memories (id, agent_id, user_key, fact) VALUES ($1, $2, $3, $4)',
      [id, req.params.agentId, 'default_user', fact]
    );
    res.status(201).json({ id, agentId: req.params.agentId, fact, createdAt: new Date() });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
