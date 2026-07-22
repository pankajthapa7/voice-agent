import { Router, Request, Response } from 'express';
import { toolCallingService, TOOL_DEFINITIONS, TOOL_METADATA } from '../services/tool-calling.service';

const router = Router();

// GET /api/tools/definitions — return tool schemas for UI display
router.get('/definitions', (_req: Request, res: Response) => {
  res.json({
    tools: TOOL_METADATA,
    rawDefinitions: TOOL_DEFINITIONS,
  });
});

// POST /api/tools/run — execute Gemini function calling pipeline
router.post('/run', async (req: Request, res: Response) => {
  const { query } = req.body;
  if (!query || typeof query !== 'string' || !query.trim()) {
    return res.status(400).json({ error: 'A non-empty query string is required.' });
  }
  try {
    const records = await toolCallingService.run(query.trim());
    res.json(records);
  } catch (err: any) {
    console.error('[Tools Route] run error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/tools/logs — fetch persisted call history
router.get('/logs', async (req: Request, res: Response) => {
  const limit = parseInt(req.query.limit as string) || 50;
  try {
    const logs = await toolCallingService.getLogs(limit);
    res.json(logs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
