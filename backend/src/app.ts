import express from 'express';
import cors from 'cors';
import agentsRouter from './routes/agents';
import kbRouter from './routes/kb';
import workflowsRouter from './routes/workflows';
import memoryRouter from './routes/memory';
import analyticsRouter from './routes/analytics';
import settingsRouter from './routes/settings';
import conversationsRouter from './routes/sessions';
import orchestratorRouter from './routes/orchestrator';
import multiAgentsRouter from './routes/multi-agents';
import toolsRouter from './routes/tools';
import bookingsRouter from './routes/bookings';

const app = express();

app.use(cors());
app.use(express.json());

// API routes mapping
app.use('/api/agents', agentsRouter);
app.use('/api/knowledge', kbRouter);
app.use('/api/workflows', workflowsRouter);
app.use('/api/memory', memoryRouter);
app.use('/api/analytics', analyticsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/conversations', conversationsRouter);
app.use('/api/orchestrator', orchestratorRouter);
app.use('/api/multi-agents', multiAgentsRouter);
app.use('/api/tools', toolsRouter);
app.use('/api/bookings', bookingsRouter);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', time: new Date() });
});

export default app;
