import { Router, Request, Response } from 'express';
import { db } from '../config/db';

const router = Router();

// Get all agents
router.get('/', async (req: Request, res: Response) => {
  try {
    const result = await db.query('SELECT * FROM agents ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get agent by ID
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const result = await db.query('SELECT * FROM agents WHERE id = $1', [req.params.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Agent not found' });
    }
    res.json(result.rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create new agent
router.post('/', async (req: Request, res: Response) => {
  const { name, systemPrompt, voice, temperature, tools, model } = req.body;
  if (!name || !systemPrompt) {
    return res.status(400).json({ error: 'Name and System Prompt are required' });
  }

  const id = `agent_${Math.random().toString(36).substr(2, 9)}`;
  const voiceStyle = voice || 'en-US-Journey-F';
  const temp = temperature !== undefined ? parseFloat(temperature) : 0.7;
  const toolList = tools ? JSON.stringify(tools) : '[]';
  const modelName = model || 'gemini-2.5-flash';

  try {
    await db.query(
      'INSERT INTO agents (id, name, system_prompt, voice, temperature, tools, model, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [id, name, systemPrompt, voiceStyle, temp, toolList, modelName, 'active']
    );
    res.status(201).json({ id, name, systemPrompt, voice: voiceStyle, temperature: temp, tools: JSON.parse(toolList), model: modelName, status: 'active' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Update agent
router.put('/:id', async (req: Request, res: Response) => {
  const { name, systemPrompt, voice, temperature, tools, model, status } = req.body;
  
  try {
    const checkAgent = await db.query('SELECT * FROM agents WHERE id = $1', [req.params.id]);
    if (checkAgent.rows.length === 0) {
      return res.status(404).json({ error: 'Agent not found' });
    }

    const current = checkAgent.rows[0];
    const updateName = name !== undefined ? name : current.name;
    const updatePrompt = systemPrompt !== undefined ? systemPrompt : current.system_prompt;
    const updateVoice = voice !== undefined ? voice : current.voice;
    const updateTemp = temperature !== undefined ? parseFloat(temperature) : current.temperature;
    const updateTools = tools !== undefined ? JSON.stringify(tools) : current.tools;
    const updateModel = model !== undefined ? model : current.model;
    const updateStatus = status !== undefined ? status : current.status;

    await db.query(
      'UPDATE agents SET name = $1, system_prompt = $2, voice = $3, temperature = $4, tools = $5, model = $6, status = $7 WHERE id = $8',
      [updateName, updatePrompt, updateVoice, updateTemp, updateTools, updateModel, updateStatus, req.params.id]
    );

    res.json({
      id: req.params.id,
      name: updateName,
      systemPrompt: updatePrompt,
      voice: updateVoice,
      temperature: updateTemp,
      tools: typeof updateTools === 'string' ? JSON.parse(updateTools) : updateTools,
      model: updateModel,
      status: updateStatus,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete agent
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const checkAgent = await db.query('SELECT * FROM agents WHERE id = $1', [req.params.id]);
    if (checkAgent.rows.length === 0) {
      return res.status(404).json({ error: 'Agent not found' });
    }

    await db.query('DELETE FROM agents WHERE id = $1', [req.params.id]);
    res.json({ success: true, message: 'Agent deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
