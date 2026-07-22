import { Router, Request, Response } from 'express';
import { getActiveProviderType, setGlobalProvider, ProviderType, getAIProvider } from '../services/ai';
import { db } from '../config/db';

const router = Router();

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function getSetting(key: string): Promise<string | null> {
  try {
    const res = await db.query('SELECT value FROM settings WHERE key = $1', [key]);
    return res.rows[0]?.value ?? null;
  } catch {
    return null;
  }
}

async function setSetting(key: string, value: string): Promise<void> {
  // Upsert — SQLite and PostgreSQL compatible
  try {
    // Try update first
    const updated = await db.query('UPDATE settings SET value = $1, updated_at = CURRENT_TIMESTAMP WHERE key = $2', [value, key]);
    if (!updated.rowCount || updated.rowCount === 0) {
      await db.query('INSERT INTO settings (key, value) VALUES ($1, $2)', [key, value]);
    }
  } catch {
    // If table doesn't exist yet, try insert only
    try {
      await db.query('INSERT INTO settings (key, value) VALUES ($1, $2)', [key, value]);
    } catch {
      // silently fail
    }
  }
}

function maskApiKey(key: string): string {
  if (!key || key.length < 8) return '••••••••';
  return key.substring(0, 4) + '•'.repeat(Math.max(key.length - 8, 8)) + key.substring(key.length - 4);
}

// ─── GET /settings — Full settings payload ────────────────────────────────────

router.get('/', async (req: Request, res: Response) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY || '';
    const appName = (await getSetting('app_name')) || 'Voice Agent Platform';
    const voiceEnabled = (await getSetting('voice_enabled')) ?? 'true';
    const voiceSpeed = (await getSetting('voice_speed')) ?? '1.0';
    const voiceLanguage = (await getSetting('voice_language')) ?? 'en-US';

    const hasApiKey = !!apiKey && !apiKey.includes('your_gemini_api_key');

    res.json({
      activeProvider: getActiveProviderType(),
      providers: [
        { name: 'gemini', label: 'Google Gemini 2.5 Flash', status: 'ready', isDefault: true },
        { name: 'openai', label: 'OpenAI GPT-4o (Stub)', status: 'stub', isDefault: false },
        { name: 'anthropic', label: 'Anthropic Claude 3.5 Sonnet (Stub)', status: 'stub', isDefault: false },
        { name: 'groq', label: 'Groq LLaMA 3.1 (Stub)', status: 'stub', isDefault: false },
        { name: 'openrouter', label: 'OpenRouter Unified API (Stub)', status: 'stub', isDefault: false },
        { name: 'ollama', label: 'Ollama Local LLaMA 3 (Stub)', status: 'stub', isDefault: false },
      ],
      systemVersion: '1.0.0',

      // New settings fields
      geminiApiKey: hasApiKey ? maskApiKey(apiKey) : '',
      hasApiKey,
      appName,
      voiceEnabled: voiceEnabled === 'true',
      voiceSpeed: parseFloat(voiceSpeed),
      voiceLanguage,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /settings/provider — Update default AI provider ─────────────────────

router.post('/provider', async (req: Request, res: Response) => {
  const { provider } = req.body;
  if (!provider) {
    return res.status(400).json({ error: 'Provider name is required' });
  }

  const success = setGlobalProvider(provider as ProviderType);
  if (success) {
    return res.json({ success: true, activeProvider: provider });
  } else {
    return res.status(400).json({ error: `Provider "${provider}" is invalid` });
  }
});

// ─── PUT /settings/api-key — Update Gemini API Key ────────────────────────────

router.put('/api-key', async (req: Request, res: Response) => {
  try {
    const { apiKey } = req.body;
    if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length === 0) {
      return res.status(400).json({ error: 'API key is required' });
    }

    // Store in process.env for runtime (will not survive restart — needs .env write for persistence)
    process.env.GEMINI_API_KEY = apiKey.trim();

    // Also persist to DB so it can be loaded on next start
    await setSetting('gemini_api_key', apiKey.trim());

    return res.json({
      success: true,
      maskedKey: maskApiKey(apiKey.trim()),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── POST /settings/test-connection — Test Gemini API connectivity ────────────

router.post('/test-connection', async (req: Request, res: Response) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey.includes('your_gemini_api_key')) {
      return res.json({
        success: false,
        mode: 'mock',
        message: 'No API key configured. Running in mock mode.',
        latencyMs: 0,
      });
    }

    const start = Date.now();
    const provider = getAIProvider('gemini');
    const result = await provider.generateText('Say "Connection test successful" in exactly those words.');
    const latencyMs = Date.now() - start;

    return res.json({
      success: true,
      mode: 'live',
      message: result.substring(0, 200),
      latencyMs,
    });
  } catch (err: any) {
    return res.json({
      success: false,
      mode: 'error',
      message: err.message || 'Connection failed',
      latencyMs: 0,
    });
  }
});

// ─── PUT /settings/app-name — Update application name ─────────────────────────

router.put('/app-name', async (req: Request, res: Response) => {
  try {
    const { appName } = req.body;
    if (!appName || typeof appName !== 'string') {
      return res.status(400).json({ error: 'Application name is required' });
    }
    await setSetting('app_name', appName.trim());
    return res.json({ success: true, appName: appName.trim() });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── PUT /settings/voice — Update voice settings ──────────────────────────────

router.put('/voice', async (req: Request, res: Response) => {
  try {
    const { enabled, speed, language } = req.body;

    if (typeof enabled === 'boolean') {
      await setSetting('voice_enabled', String(enabled));
    }
    if (typeof speed === 'number') {
      await setSetting('voice_speed', String(speed));
    }
    if (typeof language === 'string' && language.trim()) {
      await setSetting('voice_language', language.trim());
    }

    return res.json({
      success: true,
      voiceEnabled: enabled ?? true,
      voiceSpeed: speed ?? 1.0,
      voiceLanguage: language ?? 'en-US',
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
