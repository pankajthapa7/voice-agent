'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Database, Upload, Trash2, RefreshCw, FileText, File,
  FileSpreadsheet, CheckCircle2, AlertCircle, Loader2,
  Search, Sparkles, ChevronRight, ChevronDown, HardDrive,
  Layers, Cpu, BookOpen, ArrowRight, X, Plus, Eye,
  BarChart3, Clock, Hash, Zap
} from 'lucide-react';
import { api, KnowledgeBase, KBChunk, RAGResult } from '@/lib/api';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { motion as m } from 'framer-motion';

// ─── File type metadata ───────────────────────────────────────────────────────

const FILE_TYPE_META: Record<string, { icon: React.ComponentType<any>; color: string; bg: string; border: string; label: string }> = {
  pdf:      { icon: FileText,        color: 'text-red-400',     bg: 'bg-red-500/10',      border: 'border-red-500/25',     label: 'PDF' },
  docx:     { icon: FileText,        color: 'text-blue-400',    bg: 'bg-blue-500/10',     border: 'border-blue-500/25',    label: 'DOCX' },
  txt:      { icon: File,            color: 'text-zinc-300',    bg: 'bg-zinc-500/10',     border: 'border-zinc-500/25',    label: 'TXT' },
  csv:      { icon: FileSpreadsheet, color: 'text-emerald-400', bg: 'bg-emerald-500/10',  border: 'border-emerald-500/25', label: 'CSV' },
  markdown: { icon: FileText,        color: 'text-violet-400',  bg: 'bg-violet-500/10',   border: 'border-violet-500/25',  label: 'MD' },
};

function getFileMeta(type: string) {
  return FILE_TYPE_META[type] ?? FILE_TYPE_META.txt;
}

function detectExtType(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || 'txt';
  if (ext === 'md' || ext === 'markdown') return 'markdown';
  return ext;
}

// ─── Pipeline Steps ───────────────────────────────────────────────────────────

const PIPELINE_STEPS = [
  { key: 'upload',    label: 'Upload',    icon: Upload,    desc: 'File received' },
  { key: 'parse',     label: 'Parse',     icon: FileText,  desc: 'Text extraction' },
  { key: 'chunk',     label: 'Chunk',     icon: Layers,    desc: 'Split into segments' },
  { key: 'embed',     label: 'Embed',     icon: Cpu,       desc: 'Generate embeddings' },
  { key: 'store',     label: 'Store',     icon: Database,  desc: 'Index in Qdrant' },
];

function PipelineViz({ status, embStatus }: { status: string; embStatus: string }) {
  const activeIdx =
    status === 'error'   ? -1 :
    status === 'synced'  ? 4 :
    embStatus === 'embedding' ? 3 :
    embStatus === 'processing' ? 2 :
    status === 'syncing' ? 1 : 0;

  return (
    <div className="flex items-center gap-0 w-full mt-3">
      {PIPELINE_STEPS.map((step, idx) => {
        const StepIcon = step.icon;
        const isDone    = idx <= activeIdx && status !== 'error';
        const isActive  = idx === activeIdx + 1 && status === 'syncing';
        const isError   = status === 'error';

        return (
          <React.Fragment key={step.key}>
            <div className="flex flex-col items-center gap-1 flex-1">
              <div className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-all duration-500 ${
                isError   ? 'bg-red-500/10 border-red-500/30 text-red-400' :
                isDone    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400' :
                isActive  ? 'bg-primary/15 border-primary/40 text-primary animate-pulse' :
                            'bg-zinc-900/60 border-white/5 text-zinc-600'
              }`}>
                <StepIcon className="w-3.5 h-3.5" />
              </div>
              <span className={`text-[9px] font-mono ${
                isDone ? 'text-emerald-400' : isActive ? 'text-primary' : 'text-zinc-600'
              }`}>{step.label}</span>
            </div>
            {idx < PIPELINE_STEPS.length - 1 && (
              <div className={`h-[1px] flex-1 mx-1 transition-all duration-500 ${
                idx < activeIdx && !isError ? 'bg-emerald-500/40' : 'bg-zinc-800'
              }`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Similarity Score Bar ─────────────────────────────────────────────────────

function ScoreBar({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  const color = pct >= 75 ? 'bg-emerald-400' : pct >= 50 ? 'bg-amber-400' : 'bg-red-400';
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
        <motion.div
          className={`h-full ${color} rounded-full`}
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
        />
      </div>
      <span className={`text-[10px] font-mono font-bold ${
        pct >= 75 ? 'text-emerald-400' : pct >= 50 ? 'text-amber-400' : 'text-red-400'
      }`}>{pct}%</span>
    </div>
  );
}

// ─── RAG Chunk Card ───────────────────────────────────────────────────────────

function RAGChunkCard({ chunk, idx }: { chunk: any; idx: number }) {
  const [expanded, setExpanded] = useState(idx === 0);
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: idx * 0.07 }}
      className="rounded-xl border border-white/5 bg-zinc-900/30 overflow-hidden"
    >
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between p-3.5 text-left hover:bg-zinc-900/20 transition-colors"
      >
        <div className="flex items-center gap-3">
          <span className="w-6 h-6 rounded-lg bg-primary/10 border border-primary/20 text-primary text-[10px] font-bold font-mono flex items-center justify-center">
            {chunk.index}
          </span>
          <div>
            <p className="text-[11px] font-semibold text-zinc-200 truncate max-w-[280px]">
              {chunk.source}  <span className="text-zinc-500">· Chunk #{chunk.chunkIndex}</span>
            </p>
            <ScoreBar score={chunk.score} />
          </div>
        </div>
        <ChevronDown className={`w-4 h-4 text-zinc-500 transition-transform shrink-0 ${expanded ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 border-t border-white/5 pt-3">
              <p className="text-[11px] text-zinc-300 leading-relaxed font-mono bg-zinc-950/50 p-3 rounded-lg border border-white/5 max-h-36 overflow-y-auto">
                {chunk.text}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─── KB Document Card ─────────────────────────────────────────────────────────

function KBCard({
  kb, selected, onSelect, onDelete, onViewChunks
}: {
  kb: KnowledgeBase;
  selected: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onViewChunks: () => void;
}) {
  const meta = getFileMeta(kb.file_type || detectExtType(kb.file_name));
  const MetaIcon = meta.icon;
  const chunkCount = kb.chunk_count || 0;

  const formatSize = (b: number) => {
    if (b < 1024) return `${b} B`;
    if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / 1048576).toFixed(1)} MB`;
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`rounded-2xl border transition-all duration-200 overflow-hidden cursor-pointer ${
        selected
          ? `${meta.bg} ${meta.border} shadow-lg`
          : 'bg-zinc-950/30 border-white/5 hover:border-white/10 hover:bg-zinc-950/50'
      }`}
      onClick={onSelect}
    >
      <div className="p-4 space-y-3">
        {/* Top row */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-xl ${meta.bg} border ${meta.border} flex items-center justify-center shrink-0`}>
              <MetaIcon className={`w-4.5 h-4.5 ${meta.color}`} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-white truncate leading-tight">{kb.name}</h3>
              <p className="text-[10px] text-zinc-500 font-mono mt-0.5 truncate">{kb.file_name}</p>
            </div>
          </div>

          {/* Status badge */}
          <div className={`shrink-0 flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-mono ${
            kb.status === 'synced'
              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
              : kb.status === 'error'
              ? 'bg-red-500/10 text-red-400 border border-red-500/20'
              : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
          }`}>
            {kb.status === 'synced'
              ? <><CheckCircle2 className="w-3 h-3" /> Synced</>
              : kb.status === 'error'
              ? <><AlertCircle className="w-3 h-3" /> Error</>
              : <><Loader2 className="w-3 h-3 animate-spin" /> Syncing</>
            }
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-zinc-900/60 rounded-lg p-2 text-center border border-white/5">
            <div className="text-xs font-bold text-white">{chunkCount}</div>
            <div className="text-[9px] text-zinc-500 font-mono">Chunks</div>
          </div>
          <div className="bg-zinc-900/60 rounded-lg p-2 text-center border border-white/5">
            <div className={`text-xs font-bold ${meta.color}`}>{meta.label}</div>
            <div className="text-[9px] text-zinc-500 font-mono">Type</div>
          </div>
          <div className="bg-zinc-900/60 rounded-lg p-2 text-center border border-white/5">
            <div className="text-xs font-bold text-white">{formatSize(kb.file_size)}</div>
            <div className="text-[9px] text-zinc-500 font-mono">Size</div>
          </div>
        </div>

        {/* Embedding status + pipeline */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono">
            <span className="text-zinc-500">Embedding Pipeline</span>
            <span className={`${
              kb.embedding_status === 'complete' ? 'text-emerald-400' :
              kb.embedding_status === 'error'    ? 'text-red-400' :
              kb.embedding_status === 'embedding' ? 'text-primary' : 'text-amber-400'
            }`}>
              {(kb.embedding_status || 'pending').toUpperCase()}
            </span>
          </div>
          <PipelineViz status={kb.status} embStatus={kb.embedding_status || 'pending'} />
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 pt-1 border-t border-white/5">
          <button
            onClick={e => { e.stopPropagation(); onViewChunks(); }}
            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-mono text-zinc-300 hover:text-white bg-zinc-900/40 hover:bg-zinc-800 border border-white/5 transition-all"
          >
            <Eye className="w-3 h-3" /> Chunks
          </button>
          <button
            onClick={e => { e.stopPropagation(); onDelete(); }}
            className="flex items-center justify-center w-8 h-8 rounded-lg text-zinc-500 hover:text-red-400 bg-zinc-900/40 hover:bg-red-500/10 border border-white/5 hover:border-red-500/20 transition-all"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </motion.div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function KnowledgeBasePage() {
  const [kbList, setKbList] = useState<KnowledgeBase[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedKb, setSelectedKb] = useState<KnowledgeBase | null>(null);

  // Upload state
  const [dragOver, setDragOver] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadName, setUploadName] = useState('');
  const [uploadDesc, setUploadDesc] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadTab, setUploadTab] = useState<'file' | 'text'>('file');
  const [textContent, setTextContent] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Chunk viewer
  const [chunks, setChunks] = useState<KBChunk[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(false);
  const [showChunks, setShowChunks] = useState(false);

  // RAG query
  const [ragQuery, setRagQuery] = useState('');
  const [ragLoading, setRagLoading] = useState(false);
  const [ragResult, setRagResult] = useState<RAGResult | null>(null);
  const [ragError, setRagError] = useState<string | null>(null);
  const [selectedKbIds, setSelectedKbIds] = useState<string[]>([]);

  // Auto-poll while syncing
  useEffect(() => {
    fetchKb(true);
  }, []);

  useEffect(() => {
    const hasSyncing = kbList.some(k => k.status === 'syncing');
    if (!hasSyncing) return;
    const interval = setInterval(() => fetchKb(false), 3000);
    return () => clearInterval(interval);
  }, [kbList]);

  const fetchKb = async (initial = false) => {
    if (initial) setLoading(true); else setRefreshing(true);
    try {
      const data = await api.getKnowledgeBases();
      setKbList(Array.isArray(data) ? data : []);
    } catch (e) { console.error(e); }
    finally { setLoading(false); setRefreshing(false); }
  };

  // Drag-and-drop handlers
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFileSelect(file);
  }, []);

  const handleFileSelect = (file: File) => {
    setUploadFile(file);
    if (!uploadName) setUploadName(file.name.replace(/\.[^/.]+$/, ''));
  };

  const handleUploadFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', uploadFile);
      fd.append('name', uploadName || uploadFile.name);
      fd.append('description', uploadDesc);
      await api.uploadDocument(fd);
      setUploadFile(null); setUploadName(''); setUploadDesc('');
      await fetchKb(false);
    } catch (err: any) {
      alert(`Upload failed: ${err.message}`);
    } finally { setUploading(false); }
  };

  const handleUploadText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textContent || !uploadName) return;
    setUploading(true);
    try {
      await api.syncDocument(uploadName, uploadDesc, textContent);
      setTextContent(''); setUploadName(''); setUploadDesc('');
      await fetchKb(false);
    } catch (err: any) {
      alert(`Sync failed: ${err.message}`);
    } finally { setUploading(false); }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this document and all its embeddings?')) return;
    await api.deleteKnowledgeBase(id);
    if (selectedKb?.id === id) setSelectedKb(null);
    await fetchKb(false);
  };

  const handleViewChunks = async (kb: KnowledgeBase) => {
    setSelectedKb(kb);
    setShowChunks(true);
    setLoadingChunks(true);
    try {
      const data = await api.getKBChunks(kb.id);
      setChunks(Array.isArray(data) ? data : []);
    } catch { setChunks([]); }
    finally { setLoadingChunks(false); }
  };

  const handleRAGQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ragQuery.trim()) return;
    setRagLoading(true);
    setRagResult(null);
    setRagError(null);
    try {
      const ids = selectedKbIds.length > 0 ? selectedKbIds : undefined;
      const result = await api.queryKnowledge(ragQuery.trim(), ids, 5);
      setRagResult(result);
    } catch (err: any) {
      setRagError(err.message || 'RAG query failed');
    } finally { setRagLoading(false); }
  };

  const toggleKbSelection = (id: string) => {
    setSelectedKbIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const syncedKbs = kbList.filter(k => k.status === 'synced');

  return (
    <div className="space-y-6">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Database className="w-6 h-6 text-primary" />
            Knowledge Base System
          </h1>
          <p className="text-zinc-400 text-xs mt-1">
            Upload PDF, DOCX, TXT, CSV, or Markdown files. Auto-chunked, embedded, and indexed in Qdrant for RAG retrieval.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {/* Summary stats */}
          <div className="hidden md:flex items-center gap-4 bg-zinc-900/40 border border-white/5 rounded-xl px-4 py-2.5">
            <div className="text-center">
              <div className="text-sm font-bold text-white">{kbList.length}</div>
              <div className="text-[9px] text-zinc-500 font-mono">DOCS</div>
            </div>
            <div className="w-px h-6 bg-white/5" />
            <div className="text-center">
              <div className="text-sm font-bold text-emerald-400">{syncedKbs.length}</div>
              <div className="text-[9px] text-zinc-500 font-mono">INDEXED</div>
            </div>
            <div className="w-px h-6 bg-white/5" />
            <div className="text-center">
              <div className="text-sm font-bold text-primary">
                {kbList.reduce((s, k) => s + (k.chunk_count || 0), 0)}
              </div>
              <div className="text-[9px] text-zinc-500 font-mono">CHUNKS</div>
            </div>
          </div>
          <button
            onClick={() => fetchKb(false)}
            disabled={refreshing}
            className="flex items-center gap-1.5 text-xs px-3.5 py-2.5 rounded-xl border border-white/10 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">

        {/* ── Left Column: Upload + Document List ─────────────────────────── */}
        <div className="xl:col-span-1 space-y-4">

          {/* Upload Panel */}
          <Card className="bg-zinc-950/20 border-white/5 overflow-hidden">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                <Upload className="w-4 h-4 text-primary" />
                Add Document
              </CardTitle>
              {/* Tab switcher */}
              <div className="flex mt-2 bg-zinc-900/60 rounded-lg p-0.5 border border-white/5">
                {(['file', 'text'] as const).map(tab => (
                  <button
                    key={tab}
                    onClick={() => setUploadTab(tab)}
                    className={`flex-1 py-1.5 rounded-md text-[11px] font-mono transition-all ${
                      uploadTab === tab
                        ? 'bg-zinc-800 text-white shadow-sm'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    {tab === 'file' ? '📎 File Upload' : '📝 Paste Text'}
                  </button>
                ))}
              </div>
            </CardHeader>

            <CardContent className="space-y-3 pb-5">
              {uploadTab === 'file' ? (
                <form onSubmit={handleUploadFile} className="space-y-3">
                  {/* Drag-drop zone */}
                  <div
                    onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`relative flex flex-col items-center justify-center p-6 rounded-xl border-2 border-dashed cursor-pointer transition-all duration-200 ${
                      dragOver
                        ? 'border-primary/60 bg-primary/5 scale-[1.01]'
                        : uploadFile
                        ? 'border-emerald-500/40 bg-emerald-500/5'
                        : 'border-white/8 bg-zinc-900/20 hover:border-white/15 hover:bg-zinc-900/30'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.docx,.txt,.csv,.md,.markdown"
                      className="hidden"
                      onChange={e => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
                    />
                    {uploadFile ? (
                      <>
                        <CheckCircle2 className="w-8 h-8 text-emerald-400 mb-2" />
                        <p className="text-xs font-semibold text-emerald-400 text-center">{uploadFile.name}</p>
                        <p className="text-[10px] text-zinc-500 font-mono mt-1">
                          {(uploadFile.size / 1024).toFixed(1)} KB · Click to change
                        </p>
                      </>
                    ) : (
                      <>
                        <Upload className="w-7 h-7 text-zinc-500 mb-2" />
                        <p className="text-xs font-semibold text-zinc-300">Drop file or click to browse</p>
                        <p className="text-[10px] text-zinc-500 font-mono mt-1">PDF · DOCX · TXT · CSV · MD</p>
                        <p className="text-[10px] text-zinc-600 font-mono">Max 20 MB</p>
                      </>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Document Name</label>
                    <input
                      value={uploadName}
                      onChange={e => setUploadName(e.target.value)}
                      placeholder="My Knowledge Document"
                      className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:border-primary/50 transition-all"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Description (optional)</label>
                    <input
                      value={uploadDesc}
                      onChange={e => setUploadDesc(e.target.value)}
                      placeholder="Brief description of this document"
                      className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:border-primary/50 transition-all"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={uploading || !uploadFile}
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-xl grad-primary text-white font-semibold text-xs hover:opacity-90 disabled:opacity-40 transition-all shadow-lg shadow-primary/15"
                  >
                    {uploading ? <><Loader2 className="w-4 h-4 animate-spin" /> Processing...</> : <><Upload className="w-4 h-4" /> Upload & Index</>}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleUploadText} className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Document Name *</label>
                    <input
                      value={uploadName}
                      onChange={e => setUploadName(e.target.value)}
                      placeholder="SaaSify_Pricing_Guide"
                      className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:border-primary/50 transition-all"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Description</label>
                    <input
                      value={uploadDesc}
                      onChange={e => setUploadDesc(e.target.value)}
                      placeholder="Optional description"
                      className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:border-primary/50 transition-all"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Document Content *</label>
                    <textarea
                      value={textContent}
                      onChange={e => setTextContent(e.target.value)}
                      rows={7}
                      placeholder="Paste your document content here. Pricing tiers, product specs, FAQs, policies..."
                      className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-600 resize-none outline-none focus:border-primary/50 transition-all font-mono"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={uploading || !textContent || !uploadName}
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-xl grad-primary text-white font-semibold text-xs hover:opacity-90 disabled:opacity-40 transition-all shadow-lg shadow-primary/15"
                  >
                    {uploading ? <><Loader2 className="w-4 h-4 animate-spin" /> Indexing...</> : <><Cpu className="w-4 h-4" /> Chunk & Embed</>}
                  </button>
                </form>
              )}
            </CardContent>
          </Card>

          {/* Document List */}
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="w-7 h-7 text-primary animate-spin" />
              <span className="text-xs text-zinc-400 font-mono">Loading vector collections...</span>
            </div>
          ) : kbList.length === 0 ? (
            <Card className="bg-zinc-950/20 border-white/5 border-dashed">
              <CardContent className="py-10 text-center space-y-2">
                <Database className="w-8 h-8 text-zinc-700 mx-auto" />
                <p className="text-xs text-zinc-500 font-mono">No documents indexed yet.</p>
                <p className="text-[11px] text-zinc-600">Upload your first document above.</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {kbList.map(kb => (
                <KBCard
                  key={kb.id}
                  kb={kb}
                  selected={selectedKb?.id === kb.id}
                  onSelect={() => setSelectedKb(selectedKb?.id === kb.id ? null : kb)}
                  onDelete={() => handleDelete(kb.id)}
                  onViewChunks={() => handleViewChunks(kb)}
                />
              ))}
            </div>
          )}
        </div>

        {/* ── Right Column: RAG Query Interface ────────────────────────────── */}
        <div className="xl:col-span-2 space-y-5">

          {/* RAG Query Card */}
          <Card className="bg-zinc-950/20 border-white/5 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-64 h-64 rounded-full bg-primary/5 blur-[80px] pointer-events-none" />
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" />
                Knowledge Testing Interface — RAG Query
              </CardTitle>
              <CardDescription className="text-xs text-zinc-400">
                Ask a question. Gemini searches the vector store, retrieves relevant chunks, and generates an answer with source attribution.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* KB selector */}
              {syncedKbs.length > 0 && (
                <div className="space-y-2">
                  <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">
                    Search Scope {selectedKbIds.length > 0 ? `(${selectedKbIds.length} selected)` : '(all indexed docs)'}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {syncedKbs.map(kb => {
                      const meta = getFileMeta(kb.file_type || detectExtType(kb.file_name));
                      const isSel = selectedKbIds.includes(kb.id);
                      return (
                        <button
                          key={kb.id}
                          onClick={() => toggleKbSelection(kb.id)}
                          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-mono border transition-all ${
                            isSel
                              ? `${meta.bg} ${meta.border} ${meta.color}`
                              : 'bg-zinc-900/40 border-white/5 text-zinc-400 hover:border-white/10'
                          }`}
                        >
                          {isSel && <CheckCircle2 className="w-3 h-3" />}
                          {kb.name}
                        </button>
                      );
                    })}
                    {selectedKbIds.length > 0 && (
                      <button
                        onClick={() => setSelectedKbIds([])}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-mono text-zinc-500 hover:text-zinc-300 border border-white/5 transition-all"
                      >
                        <X className="w-3 h-3" /> Clear
                      </button>
                    )}
                  </div>
                </div>
              )}

              <form onSubmit={handleRAGQuery} className="flex gap-2">
                <div className="flex-1 relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <input
                    value={ragQuery}
                    onChange={e => setRagQuery(e.target.value)}
                    placeholder="What are the enterprise pricing tiers for SaaSify?"
                    className="w-full bg-zinc-900/60 border border-white/8 rounded-xl pl-10 pr-4 py-3 text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all"
                  />
                </div>
                <button
                  type="submit"
                  disabled={ragLoading || !ragQuery.trim() || syncedKbs.length === 0}
                  className="flex items-center gap-2 px-5 py-3 rounded-xl grad-primary text-white font-semibold text-xs hover:opacity-90 disabled:opacity-40 transition-all shadow-lg shadow-primary/15 whitespace-nowrap"
                >
                  {ragLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                  {ragLoading ? 'Searching...' : 'Ask AI'}
                </button>
              </form>

              {syncedKbs.length === 0 && (
                <div className="text-center py-4 text-[11px] text-zinc-500 font-mono border border-dashed border-white/5 rounded-xl">
                  Index at least one document to enable knowledge querying.
                </div>
              )}

              {/* Quick example queries */}
              {!ragResult && !ragLoading && syncedKbs.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider">Try asking...</p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      'What are the main features?',
                      'How does pricing work?',
                      'What integrations are supported?',
                      'What are the support options?',
                    ].map(q => (
                      <button
                        key={q}
                        onClick={() => setRagQuery(q)}
                        className="text-[11px] font-mono text-zinc-400 hover:text-zinc-200 px-2.5 py-1.5 rounded-lg bg-zinc-900/40 border border-white/5 hover:border-white/10 transition-all"
                      >
                        "{q}"
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {ragError && (
                <div className="p-3 rounded-xl border border-red-500/25 bg-red-500/8 flex items-center gap-2 text-xs text-red-400">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {ragError}
                </div>
              )}
            </CardContent>
          </Card>

          {/* RAG Results */}
          <AnimatePresence>
            {ragLoading && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <Card className="bg-zinc-950/20 border-white/5">
                  <CardContent className="py-14 flex flex-col items-center gap-4">
                    <div className="flex gap-3">
                      {['Searching vectors...', 'Ranking chunks...', 'Generating answer...'].map((step, i) => (
                        <motion.div
                          key={step}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: i * 0.3 }}
                          className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400 bg-zinc-900/60 border border-white/5 px-3 py-1.5 rounded-lg"
                        >
                          <Loader2 className="w-3 h-3 animate-spin text-primary" />
                          {step}
                        </motion.div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            )}

            {ragResult && !ragLoading && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-4"
              >
                {/* AI Answer */}
                <Card className="bg-zinc-950/20 border-primary/15 relative overflow-hidden">
                  <div className="absolute top-0 right-0 w-48 h-48 rounded-full bg-primary/5 blur-[60px] pointer-events-none" />
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-primary" />
                        AI Generated Answer
                      </CardTitle>
                      <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-500">
                        <Hash className="w-3 h-3" />
                        {ragResult.totalChunksSearched} chunks retrieved
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {/* Answer text */}
                    <div className="p-4 rounded-xl bg-primary/5 border border-primary/15">
                      <p className="text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">{ragResult.answer}</p>
                    </div>

                    {/* Sources */}
                    {ragResult.sources.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider flex items-center gap-1.5">
                          <BookOpen className="w-3 h-3" /> Sources Used
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {ragResult.sources.map((src, i) => {
                            const meta = getFileMeta(detectExtType(src.name));
                            const SrcIcon = meta.icon;
                            return (
                              <div
                                key={i}
                                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[10px] font-mono ${meta.bg} ${meta.border} ${meta.color}`}
                              >
                                <SrcIcon className="w-3 h-3" />
                                Source {i + 1}: {src.name}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Retrieved Chunks */}
                {ragResult.chunks.length > 0 && (
                  <Card className="bg-zinc-950/20 border-white/5">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                        <Layers className="w-4 h-4 text-zinc-400" />
                        Retrieved Chunks
                        <span className="text-[10px] font-mono text-zinc-500 bg-zinc-900 border border-white/5 px-2 py-0.5 rounded-md">
                          {ragResult.chunks.length} results
                        </span>
                      </CardTitle>
                      <CardDescription className="text-xs text-zinc-400">
                        Ranked by cosine similarity. Click each chunk to expand its content.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {ragResult.chunks.map((chunk, idx) => (
                        <RAGChunkCard key={idx} chunk={chunk} idx={idx} />
                      ))}
                    </CardContent>
                  </Card>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* ── Chunk Viewer Modal ─────────────────────────────────────────────── */}
      <AnimatePresence>
        {showChunks && selectedKb && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 0.6 }} exit={{ opacity: 0 }}
              onClick={() => setShowChunks(false)}
              className="fixed inset-0 bg-black z-40"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 20 }}
              transition={{ type: 'spring', bounce: 0.15, duration: 0.4 }}
              className="fixed inset-4 md:inset-8 z-50 bg-zinc-950 border border-white/10 rounded-2xl flex flex-col overflow-hidden shadow-2xl"
            >
              {/* Modal header */}
              <div className="flex items-center justify-between p-5 border-b border-white/5 shrink-0">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-primary" />
                    Chunk Browser — {selectedKb.name}
                  </h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                    {chunks.length} chunks · {selectedKb.file_type?.toUpperCase()} · {(selectedKb.file_size / 1024).toFixed(1)} KB
                  </p>
                </div>
                <button
                  onClick={() => setShowChunks(false)}
                  className="w-8 h-8 rounded-lg bg-zinc-900 border border-white/5 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Chunk list */}
              <div className="flex-1 overflow-y-auto p-5 space-y-2">
                {loadingChunks ? (
                  <div className="flex flex-col items-center justify-center h-64 gap-3">
                    <Loader2 className="w-7 h-7 text-primary animate-spin" />
                    <p className="text-xs text-zinc-400 font-mono">Loading chunks from vector store...</p>
                  </div>
                ) : chunks.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-64 gap-2">
                    <Layers className="w-8 h-8 text-zinc-700" />
                    <p className="text-xs text-zinc-500 font-mono">No chunks found in vector store.</p>
                  </div>
                ) : (
                  chunks.map((chunk, idx) => (
                    <motion.div
                      key={idx}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: idx * 0.02 }}
                      className="p-4 rounded-xl bg-zinc-900/40 border border-white/5 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-7 h-7 rounded-lg bg-primary/10 border border-primary/20 text-primary text-[10px] font-bold font-mono flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <span className="text-[10px] text-zinc-500 font-mono">
                            Chunk #{chunk.chunkIndex} · {chunk.textLength.toLocaleString()} chars
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] text-zinc-300 font-mono leading-relaxed bg-zinc-950/60 p-3 rounded-lg border border-white/5 max-h-32 overflow-y-auto">
                        {chunk.text}
                      </p>
                    </motion.div>
                  ))
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
