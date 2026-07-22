import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { db } from '../config/db';
import { qdrantService } from '../services/qdrant.service';
import { getAIProvider } from '../services/ai';

const router = Router();

// ─── Multer Storage ───────────────────────────────────────────────────────────
const uploadDir = path.resolve(__dirname, '../../../uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
    cb(null, `${unique}-${file.originalname}`);
  },
});

const ALLOWED_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/octet-stream', // for .md files some browsers send this
];

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB max
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowed = ['.pdf', '.docx', '.txt', '.csv', '.md', '.markdown'];
    if (allowed.includes(ext) || ALLOWED_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${ext}. Allowed: PDF, DOCX, TXT, CSV, Markdown`));
    }
  },
});

// ─── Document Text Extractors ─────────────────────────────────────────────────

async function extractTextFromFile(filePath: string, originalName: string): Promise<string> {
  const ext = path.extname(originalName).toLowerCase();

  if (ext === '.txt' || ext === '.md' || ext === '.markdown') {
    return fs.readFileSync(filePath, 'utf8');
  }

  if (ext === '.csv') {
    const raw = fs.readFileSync(filePath, 'utf8');
    // Convert CSV to readable text — each row becomes a sentence
    const lines = raw.split('\n').filter(l => l.trim());
    if (lines.length === 0) return '';
    const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));
    const rows = lines.slice(1).map(line => {
      const values = line.split(',').map(v => v.trim().replace(/"/g, ''));
      return headers.map((h, i) => `${h}: ${values[i] || ''}` ).join(', ');
    });
    return [lines[0], ...rows].join('\n');
  }

  if (ext === '.pdf') {
    // PDF parsing: extract raw buffer and try simple text extraction
    // For production, use pdf-parse; here we do a robust buffer scan
    try {
      const pdfParse = require('pdf-parse');
      const dataBuffer = fs.readFileSync(filePath);
      const data = await pdfParse(dataBuffer);
      return data.text;
    } catch {
      // pdf-parse not installed — do a best-effort raw text extraction
      const raw = fs.readFileSync(filePath, 'latin1');
      const matches = raw.match(/\(([^\)]{3,})\)/g) || [];
      return matches.map(m => m.slice(1, -1)).join(' ');
    }
  }

  if (ext === '.docx') {
    try {
      const mammoth = require('mammoth');
      const result = await mammoth.extractRawText({ path: filePath });
      return result.value;
    } catch (err) {
      throw new Error('Failed to parse DOCX file. Ensure mammoth is installed.');
    }
  }

  throw new Error(`Cannot extract text from file type: ${ext}`);
}

function detectFileType(originalName: string): string {
  const ext = path.extname(originalName).toLowerCase();
  const map: Record<string, string> = {
    '.pdf': 'pdf', '.docx': 'docx', '.txt': 'txt',
    '.csv': 'csv', '.md': 'markdown', '.markdown': 'markdown',
  };
  return map[ext] || 'txt';
}

// ─── Routes ───────────────────────────────────────────────────────────────────

// GET /api/knowledge — list all knowledge bases
router.get('/', async (_req: Request, res: Response) => {
  try {
    const result = await db.query('SELECT * FROM knowledge_bases ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/knowledge/upload — multipart file upload with parsing
router.post('/upload', upload.single('file'), async (req: Request, res: Response) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded.' });
  }

  const { name, description } = req.body;
  const docName = name || path.parse(req.file.originalname).name;
  const fileType = detectFileType(req.file.originalname);
  const kbId = `kb_${Math.random().toString(36).substr(2, 9)}`;
  const collectionName = `kb_${kbId.replace(/[^a-zA-Z0-9]/g, '_')}`;

  try {
    // Insert record immediately as 'processing'
    await db.query(
      `INSERT INTO knowledge_bases (id, name, description, file_name, file_type, file_size, vector_collection, status, embedding_status, chunk_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [kbId, docName, description || '', req.file.originalname, fileType, req.file.size, collectionName, 'syncing', 'processing', 0]
    );

    res.status(202).json({
      id: kbId, name: docName, file_name: req.file.originalname,
      file_type: fileType, file_size: req.file.size, status: 'syncing',
    });

    // Background processing pipeline
    setImmediate(async () => {
      try {
        // Step 1: Extract text
        const text = await extractTextFromFile(req.file!.path, req.file!.originalname);
        if (!text || text.trim().length === 0) throw new Error('No text could be extracted from the document.');

        // Step 2: Chunk + embed (qdrantService handles chunking internally)
        const chunkSize = 800;
        const overlap = 150;
        let start = 0;
        let chunkCount = 0;
        while (start < text.length) { chunkCount++; start += chunkSize - overlap; }

        await db.query(
          'UPDATE knowledge_bases SET chunk_count = $1, embedding_status = $2 WHERE id = $3',
          [chunkCount, 'embedding', kbId]
        );

        const success = await qdrantService.upsertDocuments(kbId, docName, text, chunkSize, overlap);
        
        // Step 3: Finalise
        const finalStatus = success ? 'synced' : 'error';
        const embStatus = success ? 'complete' : 'error';
        await db.query(
          'UPDATE knowledge_bases SET status = $1, embedding_status = $2, chunk_count = $3 WHERE id = $4',
          [finalStatus, embStatus, chunkCount, kbId]
        );
        console.log(`[KB] Document "${docName}" processed: ${chunkCount} chunks, status: ${finalStatus}`);
      } catch (err: any) {
        console.error('[KB] Background processing failed:', err.message);
        await db.query(
          "UPDATE knowledge_bases SET status = 'error', embedding_status = 'error' WHERE id = $1",
          [kbId]
        );
      } finally {
        // Clean up temp file
        try { fs.unlinkSync(req.file!.path); } catch {}
      }
    });

  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/knowledge/sync — legacy text sync (keep for backward compat)
router.post('/sync', async (req: Request, res: Response) => {
  const { name, description, content } = req.body;
  if (!name || !content) return res.status(400).json({ error: 'Name and content are required' });

  const kbId = `kb_${Math.random().toString(36).substr(2, 9)}`;
  const collectionName = `kb_${kbId.replace(/[^a-zA-Z0-9]/g, '_')}`;
  const fileSize = Buffer.byteLength(content, 'utf8');
  const chunkSize = 800;
  const overlap = 150;
  let chunkCount = 0;
  let start = 0;
  while (start < content.length) { chunkCount++; start += chunkSize - overlap; }

  try {
    await db.query(
      `INSERT INTO knowledge_bases (id, name, description, file_name, file_type, file_size, vector_collection, status, embedding_status, chunk_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [kbId, name, description || '', `${name.toLowerCase().replace(/\s+/g, '_')}.txt`, 'txt', fileSize, collectionName, 'syncing', 'processing', 0]
    );

    qdrantService.upsertDocuments(kbId, name, content, chunkSize, overlap)
      .then(async (success) => {
        const finalStatus = success ? 'synced' : 'error';
        const embStatus = success ? 'complete' : 'error';
        await db.query(
          'UPDATE knowledge_bases SET status = $1, embedding_status = $2, chunk_count = $3 WHERE id = $4',
          [finalStatus, embStatus, chunkCount, kbId]
        );
      })
      .catch(async () => {
        await db.query("UPDATE knowledge_bases SET status = 'error', embedding_status = 'error' WHERE id = $1", [kbId]);
      });

    res.status(202).json({ id: kbId, name, description, file_size: fileSize, status: 'syncing' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/knowledge/:id/chunks — get chunk details for a KB document
router.get('/:id/chunks', async (req: Request, res: Response) => {
  try {
    const chunks = await qdrantService.getChunks(req.params.id);
    res.json(chunks);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/knowledge/query — RAG: search + generate with Gemini + source attribution
router.post('/query', async (req: Request, res: Response) => {
  const { query, kbIds, limit = 5 } = req.body;
  if (!query || typeof query !== 'string') {
    return res.status(400).json({ error: 'A query string is required.' });
  }

  try {
    // 1. Determine which KB collections to search
    let targetKbIds: string[] = [];
    if (kbIds && Array.isArray(kbIds) && kbIds.length > 0) {
      targetKbIds = kbIds;
    } else {
      const kbRes = await db.query("SELECT id FROM knowledge_bases WHERE status = 'synced'");
      targetKbIds = kbRes.rows.map((r: any) => r.id);
    }

    if (targetKbIds.length === 0) {
      return res.json({
        query,
        chunks: [],
        answer: 'No synced knowledge bases found. Please upload and sync documents first.',
        sources: [],
      });
    }

    // 2. Vector search — retrieve top-k chunks
    const searchResults = await qdrantService.search(query, targetKbIds, limit);

    if (searchResults.length === 0) {
      return res.json({
        query,
        chunks: [],
        answer: 'No relevant content found in the knowledge base for this query.',
        sources: [],
      });
    }

    // 3. Build context from retrieved chunks
    const contextChunks = searchResults.map((r: any, idx: number) => ({
      index: idx + 1,
      text: r.payload?.text || '',
      score: parseFloat((r.score || 0).toFixed(4)),
      source: r.payload?.fileName || 'Unknown',
      kbId: r.payload?.kbId || '',
      chunkIndex: r.payload?.chunkIndex ?? idx,
    }));

    const context = contextChunks
      .map(c => `[Source ${c.index}: ${c.source}, Chunk #${c.chunkIndex}, Score: ${c.score}]\n${c.text}`)
      .join('\n\n---\n\n');

    // 4. RAG prompt with Gemini
    const systemInstruction = `You are an expert knowledge base assistant. Answer the user's question using ONLY the provided context below. 
Always cite your sources using the format: [Source N: filename]. 
If the context doesn't contain the answer, say "I don't have information about that in the current knowledge base."
Be concise, accurate, and always include source attribution at the end of your answer.

Context from knowledge base:
${context}`;

    const ai = getAIProvider();
    const answer = await ai.generateText(query, systemInstruction);

    // 5. Deduplicate sources list
    const uniqueSources = [...new Map(
      contextChunks.map(c => [c.source, { name: c.source, kbId: c.kbId }])
    ).values()];

    res.json({
      query,
      chunks: contextChunks,
      answer,
      sources: uniqueSources,
      totalChunksSearched: searchResults.length,
    });
  } catch (err: any) {
    console.error('[KB] RAG query error:', err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/knowledge/:id — remove KB and vectors
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const checkKb = await db.query('SELECT * FROM knowledge_bases WHERE id = $1', [req.params.id]);
    if (checkKb.rows.length === 0) return res.status(404).json({ error: 'Knowledge Base not found' });
    await qdrantService.deleteDocuments(req.params.id);
    await db.query('DELETE FROM knowledge_bases WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
