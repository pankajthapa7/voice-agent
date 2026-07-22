import { Router, Request, Response } from 'express';
import { analyticsService } from '../services/analytics.service';

const router = Router();

// Get dashboard metrics cards
router.get('/dashboard', async (req: Request, res: Response) => {
  try {
    const stats = await analyticsService.getDashboardMetrics();
    res.json(stats);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get chart history stats
router.get('/charts', async (req: Request, res: Response) => {
  try {
    const charts = await analyticsService.getAnalyticsCharts();
    res.json(charts);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
