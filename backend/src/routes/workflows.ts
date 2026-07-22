import { Router, Request, Response } from 'express';
import { db } from '../config/db';

const router = Router();

// Get all workflows
router.get('/', async (req: Request, res: Response) => {
  try {
    const result = await db.query('SELECT * FROM workflows ORDER BY created_at DESC');
    // Parse JSON string fields back to structures
    const list = result.rows.map((row: any) => ({
      ...row,
      nodes: typeof row.nodes === 'string' ? JSON.parse(row.nodes) : row.nodes,
      edges: typeof row.edges === 'string' ? JSON.parse(row.edges) : row.edges,
    }));
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create workflow
router.post('/', async (req: Request, res: Response) => {
  const { name, description, nodes, edges } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'Workflow Name is required' });
  }

  const id = `wf_${Math.random().toString(36).substr(2, 9)}`;
  const nodesStr = nodes ? JSON.stringify(nodes) : '[]';
  const edgesStr = edges ? JSON.stringify(edges) : '[]';

  try {
    await db.query(
      'INSERT INTO workflows (id, name, description, nodes, edges) VALUES ($1, $2, $3, $4, $5)',
      [id, name, description || '', nodesStr, edgesStr]
    );
    res.status(201).json({ id, name, description, nodes: JSON.parse(nodesStr), edges: JSON.parse(edgesStr) });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Update workflow
router.put('/:id', async (req: Request, res: Response) => {
  const { name, description, nodes, edges } = req.body;
  
  try {
    const checkWf = await db.query('SELECT * FROM workflows WHERE id = $1', [req.params.id]);
    if (checkWf.rows.length === 0) {
      return res.status(404).json({ error: 'Workflow not found' });
    }

    const current = checkWf.rows[0];
    const updateName = name !== undefined ? name : current.name;
    const updateDesc = description !== undefined ? description : current.description;
    const updateNodes = nodes !== undefined ? JSON.stringify(nodes) : current.nodes;
    const updateEdges = edges !== undefined ? JSON.stringify(edges) : current.edges;

    await db.query(
      'UPDATE workflows SET name = $1, description = $2, nodes = $3, edges = $4 WHERE id = $5',
      [updateName, updateDesc, updateNodes, updateEdges, req.params.id]
    );

    res.json({
      id: req.params.id,
      name: updateName,
      description: updateDesc,
      nodes: typeof updateNodes === 'string' ? JSON.parse(updateNodes) : updateNodes,
      edges: typeof updateEdges === 'string' ? JSON.parse(updateEdges) : updateEdges,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete workflow
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const checkWf = await db.query('SELECT * FROM workflows WHERE id = $1', [req.params.id]);
    if (checkWf.rows.length === 0) {
      return res.status(404).json({ error: 'Workflow not found' });
    }

    await db.query('DELETE FROM workflows WHERE id = $1', [req.params.id]);
    res.json({ success: true, message: 'Workflow deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
