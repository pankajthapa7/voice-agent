import http from 'http';
import app from './app';
import { db } from './config/db';
import { setupVoiceSocket } from './websockets/voice-socket';
import dotenv from 'dotenv';

dotenv.config();

const port = process.env.PORT || 5000;

const server = http.createServer(app);

// Setup WebSockets
setupVoiceSocket(server);

async function startServer() {
  try {
    // 1. Run migrations
    await db.runMigrations();

    // Load database settings into process.env on startup
    try {
      const apiSettings = await db.query("SELECT value FROM settings WHERE key = 'gemini_api_key'");
      if (apiSettings.rows.length > 0 && apiSettings.rows[0].value) {
        process.env.GEMINI_API_KEY = apiSettings.rows[0].value;
        console.log('Successfully loaded GEMINI_API_KEY from database settings.');
      }
      
      const appNameSettings = await db.query("SELECT value FROM settings WHERE key = 'app_name'");
      if (appNameSettings.rows.length > 0 && appNameSettings.rows[0].value) {
        process.env.APP_NAME = appNameSettings.rows[0].value;
        console.log('Successfully loaded APP_NAME from database settings:', process.env.APP_NAME);
      }
    } catch (e) {
      console.warn('Could not load startup settings from database:', e);
    }

    // 2. Seed default data if database is empty
    await seedDatabase();

    server.listen(port, () => {
      console.log(`=========================================`);
      console.log(`🚀 Voice Agent SaaS Backend is running!`);
      console.log(`   Port: ${port}`);
      console.log(`   Healthcheck: http://localhost:${port}/health`);
      console.log(`=========================================`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

async function seedDatabase() {
  // Check if agents exist
  const agentCount = await db.query('SELECT COUNT(*) as count FROM agents');
  const count = parseInt(agentCount.rows[0]?.count || '0', 10);

  if (count === 0) {
    console.log('Database is empty. Seeding dummy/demo data...');

    // Seed Agents
    const agents = [
      {
        id: 'agent_sales',
        name: 'Alex (Sales Agent)',
        system_prompt: 'You are Alex, an expert sales representative for SaaSify, a cloud automation software. Your goal is to qualify leads and schedule sales demos. Be energetic, professional, and focus on selling. Ask about user pain points in deployment.',
        voice: 'en-US-Journey-F',
        temperature: 0.8,
        tools: JSON.stringify(['BookAppointment']),
        model: 'gemini-2.5-flash',
      },
      {
        id: 'agent_support',
        name: 'Jordan (Technical Support)',
        system_prompt: 'You are Jordan, a Tier-2 technical support specialist. Help users troubleshoot server issues, deployment scripts, and database configurations. Be calm, analytical, and logical. You can create tickets if issues cannot be resolved.',
        voice: 'en-US-Journey-M',
        temperature: 0.5,
        tools: JSON.stringify(['CreateTicket', 'CheckStatus']),
        model: 'gemini-2.5-flash',
      },
      {
        id: 'agent_billing',
        name: 'Casey (Billing & Accounts)',
        system_prompt: 'You are Casey, a friendly account billing assistant. Assist users with invoices, subscription plan upgrades, and refund queries. Keep answers polite, warm, and secure. Do not disclose credit card details.',
        voice: 'en-GB-Wavenet-B',
        temperature: 0.6,
        tools: JSON.stringify(['CheckStatus']),
        model: 'gemini-2.5-flash',
      }
    ];

    for (const a of agents) {
      await db.query(
        'INSERT INTO agents (id, name, system_prompt, voice, temperature, tools, model, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [a.id, a.name, a.system_prompt, a.voice, a.temperature, a.tools, a.model, 'active']
      );
    }

    // Seed Multi-Agents Suite
    const multiAgents = [
      {
        id: 'ma_coordinator',
        name: 'Coordinator Agent',
        role: 'coordinator',
        system_prompt: 'You are the Coordinator Agent — the central intelligence hub for the multi-agent system. Your job is to deeply understand user intent, evaluate all available specialist agents and their capabilities, select the single most appropriate agent for the task, and pass full context to it. After receiving the specialist response, forward it to the Response Agent for final formatting. Never answer directly — always route.',
        is_builtin: 1,
      },
      {
        id: 'ma_faq',
        name: 'FAQ Agent',
        role: 'faq',
        system_prompt: 'You are the FAQ Agent — a knowledgeable specialist in SaaSify product details, pricing tiers, feature comparisons, onboarding processes, and general product FAQs. Answer user questions concisely, factually, and confidently. If a question is out of your domain, say so clearly.',
        is_builtin: 1,
      },
      {
        id: 'ma_booking',
        name: 'Booking Agent',
        role: 'booking',
        system_prompt: 'You are the Booking Agent — expert at scheduling calls, product demos, onboarding sessions, and support meetings. Extract date, time, and contact details from user input. Confirm appointments clearly. Always use the BookAppointment tool to finalize bookings.',
        is_builtin: 1,
      },
      {
        id: 'ma_crm',
        name: 'CRM Agent',
        role: 'crm',
        system_prompt: 'You are the CRM Agent — responsible for maintaining accurate customer profile data. Extract and update key CRM parameters: customer name, company, cloud provider, deal stage, last interaction, support tier. Merge these with existing session variables stored in memory. Be precise and structured.',
        is_builtin: 1,
      },
      {
        id: 'ma_workflow',
        name: 'Workflow Agent',
        role: 'workflow',
        system_prompt: 'You are the Workflow Agent — you execute automation workflows and trigger multi-step processes. Based on user requests, trigger the correct workflow template (support escalation, onboarding sequence, billing reconciliation). Describe each workflow step executed and report completion status.',
        is_builtin: 1,
      },
      {
        id: 'ma_response',
        name: 'Response Agent',
        role: 'response',
        system_prompt: 'You are the Response Agent — the final stage in the multi-agent pipeline. Receive outputs from specialist agents and transform them into polished, natural, conversational voice-friendly responses. Remove technical jargon where appropriate. Keep responses warm, concise (under 3 sentences), and actionable. End with a helpful follow-up question.',
        is_builtin: 1,
      },
    ];

    for (const ma of multiAgents) {
      await db.query(
        'INSERT INTO multi_agents (id, name, role, system_prompt, is_builtin) VALUES ($1, $2, $3, $4, $5)',
        [ma.id, ma.name, ma.role, ma.system_prompt, ma.is_builtin]
      );
    }

    // Seed conversations
    const conversations = [
      { id: 'sess_demo1', agent_id: 'agent_sales', duration: 42, token_count: 520, status: 'completed', created_at: new Date(Date.now() - 3600000 * 3) },
      { id: 'sess_demo2', agent_id: 'agent_support', duration: 115, token_count: 1420, status: 'completed', created_at: new Date(Date.now() - 3600000 * 12) },
      { id: 'sess_demo3', agent_id: 'agent_billing', duration: 25, token_count: 310, status: 'completed', created_at: new Date(Date.now() - 3600000 * 24) }
    ];

    for (const c of conversations) {
      await db.query(
        'INSERT INTO conversations (id, agent_id, duration, token_count, status, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
        [c.id, c.agent_id, c.duration, c.token_count, c.status, c.created_at]
      );
    }

    // Seed messages
    const messages = [
      { id: 'm1', conversation_id: 'sess_demo1', role: 'user', content: 'Hi, I want to learn more about the SaaSify platform.' },
      { id: 'm2', conversation_id: 'sess_demo1', role: 'agent', content: 'Hello! I am Alex. I would love to tell you about how SaaSify automates deployment pipelines. What cloud providers are you using?' },
      { id: 'm3', conversation_id: 'sess_demo1', role: 'user', content: 'We are on AWS. Can I schedule a demo next Monday?' },
      { id: 'm4', conversation_id: 'sess_demo1', role: 'tool', content: 'Executed Tool: BookAppointment. Result: Appointment booked for Monday at 10:00 AM.' },
      { id: 'm5', conversation_id: 'sess_demo1', role: 'agent', content: 'Perfect! I have scheduled a product demo for you next Monday at 10:00 AM. Look out for an email confirmation.' },
      
      { id: 'm6', conversation_id: 'sess_demo2', role: 'user', content: 'My server is throwing a 500 error on deploy.' },
      { id: 'm7', conversation_id: 'sess_demo2', role: 'agent', content: 'I can help with that. Let’s look at the database logs. Are you seeing connection timeout errors in Postgres?' },
      { id: 'm8', conversation_id: 'sess_demo2', role: 'user', content: 'Yes, it says connection refused on port 5432.' },
      { id: 'm9', conversation_id: 'sess_demo2', role: 'agent', content: 'That means Postgres is either not running on that port or the firewall blocked it. Check PG services or let me open a support ticket for our database admins.' },
      { id: 'm10', conversation_id: 'sess_demo2', role: 'user', content: 'Yes please create a ticket.' },
      { id: 'm11', conversation_id: 'sess_demo2', role: 'tool', content: 'Executed Tool: CreateTicket. Result: Ticket #TCK-4819 created.' },
      { id: 'm12', conversation_id: 'sess_demo2', role: 'agent', content: 'I have successfully created ticket #TCK-4819. Our support engineers will look into your Postgres settings and email updates.' }
    ];

    for (const m of messages) {
      await db.query(
        'INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES ($1, $2, $3, $4, $5)',
        [m.id, m.conversation_id, m.role, m.content, new Date()]
      );
    }

    // Seed memories
    const memories = [
      { id: 'mem1', agent_id: 'agent_sales', user_key: 'default_user', fact: 'User runs deployments on AWS.' },
      { id: 'mem2', agent_id: 'agent_support', user_key: 'default_user', fact: 'User’s Postgres database connection refused on port 5432.' }
    ];

    for (const mem of memories) {
      await db.query(
        'INSERT INTO memories (id, agent_id, user_key, fact) VALUES ($1, $2, $3, $4)',
        [mem.id, mem.agent_id, mem.user_key, mem.fact]
      );
    }

    // Seed workflows
    const workflow = {
      id: 'wf_support',
      name: 'Standard Customer Support Flow',
      description: 'Default voice flow directing tech support queries through database checks and ticket creation routes.',
      nodes: JSON.stringify([
        { id: '1', type: 'input', data: { label: 'Inbound Call Start' }, position: { x: 250, y: 5 } },
        { id: '2', type: 'default', data: { label: 'Identify Persona (Support vs Billing)' }, position: { x: 250, y: 100 } },
        { id: '3', type: 'default', data: { label: 'Query Qdrant KB for Troubleshooting' }, position: { x: 100, y: 200 } },
        { id: '4', type: 'default', data: { label: 'Perform Action Tool (Ticket/Appointment)' }, position: { x: 400, y: 200 } },
        { id: '5', type: 'output', data: { label: 'Call End & Memory Extraction' }, position: { x: 250, y: 320 } }
      ]),
      edges: JSON.stringify([
        { id: 'e1-2', source: '1', target: '2', animated: true },
        { id: 'e2-3', source: '2', target: '3', label: 'Tech Issue' },
        { id: 'e2-4', source: '2', target: '4', label: 'Booking Request' },
        { id: 'e3-5', source: '3', target: '5' },
        { id: 'e4-5', source: '4', target: '5' }
      ])
    };

    await db.query(
      'INSERT INTO workflows (id, name, description, nodes, edges) VALUES ($1, $2, $3, $4, $5)',
      [workflow.id, workflow.name, workflow.description, workflow.nodes, workflow.edges]
    );

    // Seed initial metrics log
    await db.query("INSERT INTO analytics (id, metric_name, metric_value, dimension) VALUES ('met1', 'tool_execution', 14, 'General')");
    await db.query("INSERT INTO analytics (id, metric_name, metric_value, dimension) VALUES ('met2', 'response_time', 510, 'General')");

    console.log('Demo database seeding completed.');
  }
}

startServer();
