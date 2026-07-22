'use client';

import React, { useState, useEffect } from 'react';
import {
  Settings,
  Key,
  Type,
  Mic,
  MicOff,
  Check,
  X,
  Loader2,
  Zap,
  Shield,
  Save,
  Eye,
  EyeOff,
  Wifi,
  WifiOff,
  Volume2,
  Globe,
  Gauge,
} from 'lucide-react';
import { api, SettingsData } from '@/lib/api';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

// ──────────────────────────────────────────────────────────────────────────────
// Toast notification (inline, minimal)
// ──────────────────────────────────────────────────────────────────────────────
function Toast({ message, type, onClose }: { message: string; type: 'success' | 'error' | 'info'; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 3500);
    return () => clearTimeout(t);
  }, [onClose]);

  const colors = {
    success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    error: 'border-red-500/30 bg-red-500/10 text-red-300',
    info: 'border-blue-500/30 bg-blue-500/10 text-blue-300',
  };
  const icons = {
    success: <Check className="w-4 h-4" />,
    error: <X className="w-4 h-4" />,
    info: <Zap className="w-4 h-4" />,
  };

  return (
    <div className={`fixed top-6 right-6 z-50 px-4 py-3 rounded-xl border text-xs font-medium flex items-center gap-2 animate-in fade-in slide-in-from-top-2 ${colors[type]}`}>
      {icons[type]}
      {message}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Section wrapper
// ──────────────────────────────────────────────────────────────────────────────
function SettingsSection({
  icon: Icon,
  title,
  description,
  accent,
  children,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  accent: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="border-white/5 bg-zinc-950/40 backdrop-blur-md relative overflow-hidden group hover:border-white/10 transition-all duration-300">
      <div
        className="absolute top-0 right-0 w-32 h-32 rounded-full blur-[80px] pointer-events-none opacity-15 group-hover:opacity-25 transition-opacity"
        style={{ background: accent }}
      />
      <CardHeader className="pb-3">
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border border-white/5"
            style={{ background: `${accent}18` }}
          >
            <Icon className="w-4.5 h-4.5" style={{ color: accent }} />
          </div>
          <div>
            <CardTitle className="text-sm font-semibold text-white">{title}</CardTitle>
            <CardDescription className="text-[11px] text-zinc-500 mt-0.5">{description}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Page
// ──────────────────────────────────────────────────────────────────────────────
export default function SettingsPage() {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);

  // Form state
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [appName, setAppName] = useState('');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceSpeed, setVoiceSpeed] = useState(1.0);
  const [voiceLanguage, setVoiceLanguage] = useState('en-US');

  // Action state
  const [savingKey, setSavingKey] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionResult, setConnectionResult] = useState<{ success: boolean; mode: string; message: string; latencyMs: number } | null>(null);
  const [savingAppName, setSavingAppName] = useState(false);
  const [savingVoice, setSavingVoice] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const data = await api.getSettings();
      setSettings(data);
      setApiKey(data.geminiApiKey || '');
      setAppName(data.appName || 'Voice Agent Platform');
      setVoiceEnabled(data.voiceEnabled ?? true);
      setVoiceSpeed(data.voiceSpeed ?? 1.0);
      setVoiceLanguage(data.voiceLanguage ?? 'en-US');
    } catch (err) {
      console.error('Failed to load settings:', err);
    } finally {
      setLoading(false);
    }
  };

  // ─── Actions ──────────────────────────────────────────────────────────────

  const handleSaveApiKey = async () => {
    if (!apiKey.trim() || apiKey.includes('•')) return;
    setSavingKey(true);
    try {
      const res = await api.updateApiKey(apiKey.trim());
      if (res.success) {
        setApiKey(res.maskedKey);
        setSettings(s => s ? { ...s, hasApiKey: true, geminiApiKey: res.maskedKey } : s);
        setToast({ message: 'API key updated successfully', type: 'success' });
        setConnectionResult(null);
      }
    } catch {
      setToast({ message: 'Failed to save API key', type: 'error' });
    } finally {
      setSavingKey(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConnection(true);
    setConnectionResult(null);
    try {
      const res = await api.testConnection();
      setConnectionResult(res);
      setToast({
        message: res.success ? `Connected (${res.latencyMs}ms)` : res.message,
        type: res.success ? 'success' : 'error',
      });
    } catch {
      setToast({ message: 'Connection test failed', type: 'error' });
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSaveAppName = async () => {
    if (!appName.trim()) return;
    setSavingAppName(true);
    try {
      const res = await api.updateAppName(appName.trim());
      if (res.success) {
        setSettings(s => s ? { ...s, appName: res.appName } : s);
        setToast({ message: 'App name updated', type: 'success' });
      }
    } catch {
      setToast({ message: 'Failed to update app name', type: 'error' });
    } finally {
      setSavingAppName(false);
    }
  };

  const handleToggleVoice = async (enabled: boolean) => {
    setVoiceEnabled(enabled);
    setSavingVoice(true);
    try {
      await api.updateVoiceSettings({ enabled });
      setToast({ message: enabled ? 'Voice enabled' : 'Voice disabled', type: 'info' });
    } catch {
      setVoiceEnabled(!enabled);
      setToast({ message: 'Failed to update voice setting', type: 'error' });
    } finally {
      setSavingVoice(false);
    }
  };

  const handleSaveVoiceSettings = async () => {
    setSavingVoice(true);
    try {
      await api.updateVoiceSettings({ enabled: voiceEnabled, speed: voiceSpeed, language: voiceLanguage });
      setToast({ message: 'Voice settings saved', type: 'success' });
    } catch {
      setToast({ message: 'Failed to save voice settings', type: 'error' });
    } finally {
      setSavingVoice(false);
    }
  };

  // ─── Loading state ────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center py-20">
        <div className="w-10 h-10 rounded-full border-4 border-t-primary border-zinc-800 animate-spin" />
        <span className="text-xs text-zinc-400 mt-3 font-mono">Loading settings…</span>
      </div>
    );
  }

  const voiceLanguages = [
    { value: 'en-US', label: 'English (US)' },
    { value: 'en-GB', label: 'English (UK)' },
    { value: 'es-ES', label: 'Spanish' },
    { value: 'fr-FR', label: 'French' },
    { value: 'de-DE', label: 'German' },
    { value: 'hi-IN', label: 'Hindi' },
    { value: 'ja-JP', label: 'Japanese' },
    { value: 'ko-KR', label: 'Korean' },
    { value: 'pt-BR', label: 'Portuguese (BR)' },
    { value: 'zh-CN', label: 'Chinese (Simplified)' },
  ];

  return (
    <div className="space-y-8">
      {/* Toast */}
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
          <Settings className="w-6 h-6 text-primary" />
          Settings
        </h1>
        <p className="text-zinc-400 text-xs mt-1">
          Manage your API configuration, application name, and voice preferences.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ─── Gemini API Key ──────────────────────────────────────────────── */}
        <SettingsSection
          icon={Key}
          title="Gemini API Key"
          description="Configure your Google AI Studio API key"
          accent="#f59e0b"
        >
          {/* API key input */}
          <div className="space-y-3">
            <div className="relative">
              <input
                id="settings-api-key"
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setConnectionResult(null);
                }}
                placeholder="Enter your Gemini API key…"
                className="w-full px-4 py-3 pr-10 text-xs bg-zinc-900/60 border border-white/5 rounded-xl text-white placeholder:text-zinc-600 font-mono focus:outline-none focus:border-amber-500/40 focus:ring-1 focus:ring-amber-500/20 transition-all"
              />
              <button
                onClick={() => setShowApiKey(!showApiKey)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* Status badge */}
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${settings?.hasApiKey ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-600'}`} />
              <span className={`text-[10px] font-mono ${settings?.hasApiKey ? 'text-emerald-400' : 'text-zinc-500'}`}>
                {settings?.hasApiKey ? 'API Key Configured' : 'No API Key Set'}
              </span>
            </div>

            {/* Action buttons */}
            <div className="flex items-center gap-2">
              <button
                id="settings-save-api-key"
                onClick={handleSaveApiKey}
                disabled={savingKey || !apiKey.trim() || apiKey.includes('•')}
                className="flex items-center gap-1.5 px-3.5 py-2 text-[11px] font-semibold rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/20 hover:bg-amber-500/25 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              >
                {savingKey ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                Save Key
              </button>
              <button
                id="settings-test-connection"
                onClick={handleTestConnection}
                disabled={testingConnection}
                className="flex items-center gap-1.5 px-3.5 py-2 text-[11px] font-semibold rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/20 hover:bg-cyan-500/25 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              >
                {testingConnection ? <Loader2 className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
                Test Connection
              </button>
            </div>

            {/* Connection test result */}
            {connectionResult && (
              <div className={`p-3 rounded-xl border text-[11px] flex items-start gap-2 ${
                connectionResult.success
                  ? 'border-emerald-500/20 bg-emerald-500/5 text-emerald-300'
                  : 'border-red-500/20 bg-red-500/5 text-red-300'
              }`}>
                {connectionResult.success ? <Wifi className="w-3.5 h-3.5 mt-0.5 shrink-0" /> : <WifiOff className="w-3.5 h-3.5 mt-0.5 shrink-0" />}
                <div>
                  <span className="font-semibold block">{connectionResult.success ? 'Connected' : 'Failed'}</span>
                  <span className="text-[10px] opacity-80">
                    {connectionResult.success
                      ? `Gemini responded in ${connectionResult.latencyMs}ms`
                      : connectionResult.message}
                  </span>
                </div>
              </div>
            )}
          </div>
        </SettingsSection>

        {/* ─── Application Name ────────────────────────────────────────────── */}
        <SettingsSection
          icon={Type}
          title="Application Name"
          description="Your platform display name"
          accent="#8b5cf6"
        >
          <div className="space-y-3">
            <input
              id="settings-app-name"
              type="text"
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
              placeholder="My Voice Agent"
              className="w-full px-4 py-3 text-xs bg-zinc-900/60 border border-white/5 rounded-xl text-white placeholder:text-zinc-600 focus:outline-none focus:border-purple-500/40 focus:ring-1 focus:ring-purple-500/20 transition-all"
            />
            <button
              id="settings-save-app-name"
              onClick={handleSaveAppName}
              disabled={savingAppName || !appName.trim()}
              className="flex items-center gap-1.5 px-3.5 py-2 text-[11px] font-semibold rounded-lg bg-purple-500/15 text-purple-300 border border-purple-500/20 hover:bg-purple-500/25 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              {savingAppName ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              Save Name
            </button>

            {/* Current value display */}
            <div className="p-3 rounded-xl bg-zinc-900/40 border border-white/[0.03]">
              <span className="text-[9px] text-zinc-600 font-mono uppercase tracking-wider block mb-1">Current Name</span>
              <span className="text-sm text-white font-medium">{settings?.appName || 'Voice Agent Platform'}</span>
            </div>
          </div>
        </SettingsSection>

        {/* ─── Voice Settings ──────────────────────────────────────────────── */}
        <SettingsSection
          icon={Volume2}
          title="Voice Settings"
          description="Configure voice input/output behavior"
          accent="#10b981"
        >
          <div className="space-y-4">
            {/* Enable/Disable toggle */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {voiceEnabled ? (
                  <Mic className="w-4 h-4 text-emerald-400" />
                ) : (
                  <MicOff className="w-4 h-4 text-zinc-500" />
                )}
                <div>
                  <span className="text-xs text-white font-medium">Voice Mode</span>
                  <span className="text-[10px] text-zinc-500 block">Enable or disable voice interactions</span>
                </div>
              </div>
              <button
                id="settings-voice-toggle"
                onClick={() => handleToggleVoice(!voiceEnabled)}
                disabled={savingVoice}
                className={`relative w-11 h-6 rounded-full transition-all duration-200 ${
                  voiceEnabled ? 'bg-emerald-500' : 'bg-zinc-700'
                }`}
              >
                <div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 ${
                  voiceEnabled ? 'translate-x-6' : 'translate-x-1'
                }`} />
              </button>
            </div>

            {/* Divider */}
            <div className="h-px bg-white/5" />

            {/* Speed control */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Gauge className="w-3.5 h-3.5 text-zinc-400" />
                  <span className="text-[11px] text-zinc-300">Speech Speed</span>
                </div>
                <span className="text-[11px] text-white font-mono font-bold">{voiceSpeed.toFixed(1)}x</span>
              </div>
              <input
                id="settings-voice-speed"
                type="range"
                min="0.5"
                max="2.0"
                step="0.1"
                value={voiceSpeed}
                onChange={(e) => setVoiceSpeed(parseFloat(e.target.value))}
                className="w-full h-1.5 rounded-full appearance-none bg-zinc-800 cursor-pointer accent-emerald-500"
              />
              <div className="flex justify-between text-[9px] text-zinc-600 font-mono">
                <span>0.5x</span>
                <span>1.0x</span>
                <span>2.0x</span>
              </div>
            </div>

            {/* Language select */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Globe className="w-3.5 h-3.5 text-zinc-400" />
                <span className="text-[11px] text-zinc-300">Voice Language</span>
              </div>
              <select
                id="settings-voice-language"
                value={voiceLanguage}
                onChange={(e) => setVoiceLanguage(e.target.value)}
                className="w-full px-3 py-2.5 text-xs bg-zinc-900/60 border border-white/5 rounded-xl text-white focus:outline-none focus:border-emerald-500/40 transition-all appearance-none cursor-pointer"
              >
                {voiceLanguages.map((lang) => (
                  <option key={lang.value} value={lang.value}>{lang.label}</option>
                ))}
              </select>
            </div>

            <button
              id="settings-save-voice"
              onClick={handleSaveVoiceSettings}
              disabled={savingVoice}
              className="flex items-center gap-1.5 px-3.5 py-2 text-[11px] font-semibold rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/20 hover:bg-emerald-500/25 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              {savingVoice ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              Save Voice Settings
            </button>
          </div>
        </SettingsSection>

        {/* ─── System Info ─────────────────────────────────────────────────── */}
        <SettingsSection
          icon={Shield}
          title="System Information"
          description="Platform version and environment"
          accent="#6366f1"
        >
          <div className="space-y-3">
            {[
              { label: 'Engine Version', value: settings?.systemVersion || '1.0.0', color: 'text-white' },
              { label: 'Environment', value: 'Development', color: 'text-teal-400' },
              { label: 'Primary Model', value: 'Gemini 2.5 Flash', color: 'text-white' },
              { label: 'Active Provider', value: settings?.activeProvider || 'gemini', color: 'text-purple-400' },
              { label: 'Storage Backend', value: 'SQLite (Fallback)', color: 'text-amber-400' },
            ].map((item) => (
              <div key={item.label} className="flex justify-between items-center text-xs">
                <span className="text-zinc-500">{item.label}</span>
                <span className={`font-mono font-semibold ${item.color}`}>{item.value}</span>
              </div>
            ))}

            <div className="h-px bg-white/5" />

            <div className="p-3 bg-indigo-500/5 border border-indigo-500/10 rounded-xl">
              <p className="text-[10px] text-indigo-300/70 leading-relaxed">
                Settings are persisted to the database. API keys are stored server-side and masked in the UI for security. Environment variables in <code className="text-indigo-300 bg-indigo-500/10 px-1 rounded">.env</code> take precedence on restart.
              </p>
            </div>
          </div>
        </SettingsSection>
      </div>
    </div>
  );
}
