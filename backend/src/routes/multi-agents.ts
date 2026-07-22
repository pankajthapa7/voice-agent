import { Router, Request, Response } from 'express';
import { multiAgentService } from '../services/multi-agent.service';

const router = Router();

// GET /api/multi-agents — list all agents with live telemetry
router.get('/', async (_req: Request, res: Response) => {
  try {
    const agents = await multiAgentService.getAllAgents();
    res.json(agents);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/multi-agents — create a new dynamic agent
router.post('/', async (req: Request, res: Response) => {
  const { name, role, systemPrompt } = req.body;
  if (!name || !role || !systemPrompt) {
    return res.status(400).json({ error: 'name, role, and systemPrompt are required.' });
  }
  try {
    const agent = await multiAgentService.createAgent({
      name,
      role: role.toLowerCase().replace(/\s+/g, '_'),
      system_prompt: systemPrompt,
    });
    res.status(201).json(agent);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/multi-agents/:id — remove a custom (non-builtin) agent
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    await multiAgentService.deleteAgent(req.params.id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/multi-agents/process — run the full pipeline and return trace
router.post('/process', async (req: Request, res: Response) => {
  const { query } = req.body;
  if (!query || typeof query !== 'string' || query.trim().length === 0) {
    return res.status(400).json({ error: 'A non-empty query string is required.' });
  }
  try {
    const result = await multiAgentService.process(query.trim());
    res.json(result);
  } catch (err: any) {
    console.error('[MultiAgent Route] Process error:', err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
