import { QdrantClient } from '@qdrant/js-client-rest';
import { getAIProvider } from './ai';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

interface VectorPayload {
  text: string;
  kbId: string;
  fileName: string;
  chunkIndex: number;
  [key: string]: any;
}

interface VectorPoint {
  id: string;
  vector: number[];
  payload: VectorPayload;
}

class QdrantService {
  private client: QdrantClient | null = null;
  private isFallback = false;
  private fallbackStorePath = path.resolve(__dirname, '../../../vector_fallback.json');
  private fallbackMemoryStore: VectorPoint[] = [];

  constructor() {
    this.initialize();
  }

  private initialize() {
    const qdrantUrl = process.env.QDRANT_URL;
    if (qdrantUrl && qdrantUrl !== 'http://localhost:6333') {
      try {
        console.log(`Connecting to Qdrant at: ${qdrantUrl}`);
        this.client = new QdrantClient({ url: qdrantUrl });
        this.isFallback = false;
      } catch (err) {
        console.warn('Qdrant client initialization failed. Falling back to local vector store.', err);
        this.setupFallback();
      }
    } else {
      console.log('No Qdrant host configured or default placeholder detected. Using local fallback vector store...');
      this.setupFallback();
    }
  }

  private setupFallback() {
    this.isFallback = true;
    try {
      if (fs.existsSync(this.fallbackStorePath)) {
        const fileContent = fs.readFileSync(this.fallbackStorePath, 'utf8');
        this.fallbackMemoryStore = JSON.parse(fileContent);
        console.log(`Loaded ${this.fallbackMemoryStore.length} vectors from local fallback JSON store.`);
      } else {
        this.fallbackMemoryStore = [];
        fs.writeFileSync(this.fallbackStorePath, JSON.stringify([]));
        console.log('Created new local fallback vector store JSON file.');
      }
    } catch (err) {
      console.error('Failed to initialize local vector store file:', err);
      this.fallbackMemoryStore = [];
    }
  }

  private saveFallbackStore() {
    try {
      fs.writeFileSync(this.fallbackStorePath, JSON.stringify(this.fallbackMemoryStore, null, 2));
    } catch (err) {
      console.error('Failed to save local vector store:', err);
    }
  }

  public async createCollection(collectionName: string): Promise<boolean> {
    if (this.isFallback || !this.client) {
      console.log(`[Fallback] Simulated creation of vector collection: ${collectionName}`);
      return true;
    }

    try {
      // Create collection with 768 vector size (Gemini Text Embedding dimensions)
      await this.client.createCollection(collectionName, {
        vectors: {
          size: 768,
          distance: 'Cosine',
        },
      });
      console.log(`Qdrant collection "${collectionName}" created successfully.`);
      return true;
    } catch (err: any) {
      console.error(`Failed to create Qdrant collection "${collectionName}":`, err.message);
      this.isFallback = true;
      this.setupFallback();
      return true;
    }
  }

  public async upsertDocuments(
    kbId: string,
    fileName: string,
    text: string,
    chunkSize = 1000,
    overlap = 200
  ): Promise<boolean> {
    const aiProvider = getAIProvider();
    
    // 1. Simple text chunking
    const chunks: string[] = [];
    let start = 0;
    while (start < text.length) {
      const end = start + chunkSize;
      const chunk = text.slice(start, end);
      chunks.push(chunk);
      start += chunkSize - overlap;
    }

    console.log(`Ingesting "${fileName}". Split into ${chunks.length} chunks.`);

    const points: VectorPoint[] = [];

    // 2. Generate embeddings & form points
    for (let i = 0; i < chunks.length; i++) {
      const chunkText = chunks[i];
      try {
        const embedding = await aiProvider.generateEmbeddings(chunkText);
        const pointId = `${kbId}-${i}`;
        
        points.push({
          id: pointId,
          vector: embedding,
          payload: {
            text: chunkText,
            kbId,
            fileName,
            chunkIndex: i,
            createdAt: new Date().toISOString()
          }
        });
      } catch (err) {
        console.error(`Failed to generate embedding for chunk ${i}:`, err);
      }
    }

    if (points.length === 0) return false;

    // 3. Upsert
    if (this.isFallback || !this.client) {
      // Fallback in-memory upsert (remove old items of same kbId first)
      this.fallbackMemoryStore = this.fallbackMemoryStore.filter(p => p.payload.kbId !== kbId);
      this.fallbackMemoryStore.push(...points);
      this.saveFallbackStore();
      console.log(`[Fallback] Successfully stored ${points.length} vectors locally.`);
      return true;
    }

    try {
      const collectionName = `kb_${kbId.replace(/[^a-zA-Z0-9]/g, '_')}`;
      await this.createCollection(collectionName);
      
      await this.client.upsert(collectionName, {
        wait: true,
        points: points.map(p => ({
          id: p.id.hashCode(), // Qdrant accepts uuid or integer ids
          vector: p.vector,
          payload: p.payload,
        })),
      });
      console.log(`[Qdrant] Successfully upserted ${points.length} vectors.`);
      return true;
    } catch (err: any) {
      console.warn('Qdrant upsert failed, switching to local store fallback:', err.message);
      this.isFallback = true;
      this.setupFallback();
      
      this.fallbackMemoryStore = this.fallbackMemoryStore.filter(p => p.payload.kbId !== kbId);
      this.fallbackMemoryStore.push(...points);
      this.saveFallbackStore();
      return true;
    }
  }

  public async deleteDocuments(kbId: string): Promise<boolean> {
    if (this.isFallback || !this.client) {
      this.fallbackMemoryStore = this.fallbackMemoryStore.filter(p => p.payload.kbId !== kbId);
      this.saveFallbackStore();
      console.log(`[Fallback] Deleted vectors for kbId: ${kbId}`);
      return true;
    }

    try {
      const collectionName = `kb_${kbId.replace(/[^a-zA-Z0-9]/g, '_')}`;
      await this.client.deleteCollection(collectionName);
      return true;
    } catch (err: any) {
      console.warn(`Qdrant deletion failed for collection kb_${kbId}:`, err.message);
      this.fallbackMemoryStore = this.fallbackMemoryStore.filter(p => p.payload.kbId !== kbId);
      this.saveFallbackStore();
      return true;
    }
  }

  public async search(query: string, kbIds: string[], limit = 3): Promise<any[]> {
    if (kbIds.length === 0) return [];

    const aiProvider = getAIProvider();
    let queryEmbedding: number[];
    try {
      queryEmbedding = await aiProvider.generateEmbeddings(query);
    } catch (err) {
      console.error('Failed to create search embedding:', err);
      return [];
    }

    if (this.isFallback || !this.client) {
      // Local cosine similarity search
      const filtered = this.fallbackMemoryStore.filter(p => kbIds.includes(p.payload.kbId));
      if (filtered.length === 0) return [];

      const scored = filtered.map(point => {
        const score = this.cosineSimilarity(queryEmbedding, point.vector);
        return {
          payload: point.payload,
          score,
        };
      });

      scored.sort((a, b) => b.score - a.score);
      return scored.slice(0, limit);
    }

    // Connect to Qdrant and query
    try {
      const results: any[] = [];
      for (const kbId of kbIds) {
        const collectionName = `kb_${kbId.replace(/[^a-zA-Z0-9]/g, '_')}`;
        try {
          const res = await this.client.search(collectionName, {
            vector: queryEmbedding,
            limit,
          });
          results.push(...res);
        } catch {
          // Collection might not exist yet on Qdrant
        }
      }
      results.sort((a, b) => b.score - a.score);
      return results.slice(0, limit);
    } catch (err: any) {
      console.warn('Qdrant search failed, falling back to local search:', err.message);
      this.isFallback = true;
      this.setupFallback();
      return this.search(query, kbIds, limit);
    }
  }

  public async getChunks(kbId: string): Promise<any[]> {
    if (this.isFallback || !this.client) {
      return this.fallbackMemoryStore
        .filter(p => p.payload.kbId === kbId)
        .sort((a, b) => a.payload.chunkIndex - b.payload.chunkIndex)
        .map(p => ({
          chunkIndex: p.payload.chunkIndex,
          text: p.payload.text,
          textLength: p.payload.text.length,
          kbId: p.payload.kbId,
          fileName: p.payload.fileName,
        }));
    }
    // Qdrant: scroll through the collection
    try {
      const collectionName = `kb_${kbId.replace(/[^a-zA-Z0-9]/g, '_')}`;
      const result = await this.client.scroll(collectionName, { limit: 500, with_payload: true, with_vector: false });
      return (result.points || [])
        .map((p: any) => ({
          chunkIndex: p.payload?.chunkIndex ?? 0,
          text: p.payload?.text || '',
          textLength: (p.payload?.text || '').length,
          kbId: p.payload?.kbId || kbId,
          fileName: p.payload?.fileName || '',
        }))
        .sort((a: any, b: any) => a.chunkIndex - b.chunkIndex);
    } catch {
      return [];
    }
  }

  private cosineSimilarity(vecA: number[], vecB: number[]): number {
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    const length = Math.min(vecA.length, vecB.length);
    for (let i = 0; i < length; i++) {
      dotProduct += vecA[i] * vecB[i];
      normA += vecA[i] * vecA[i];
      normB += vecB[i] * vecB[i];
    }
    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }
}

// Simple helper to create a deterministic hash code from a string (for Qdrant point IDs)
// Qdrant allows string UUIDs as well, so this is just helper logic
/* eslint-disable no-bitwise */
String.prototype.hashCode = function () {
  let hash = 0;
  for (let i = 0; i < this.length; i++) {
    const char = this.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0; // Convert to 32bit integer
  }
  return Math.abs(hash);
};
/* eslint-enable no-bitwise */

declare global {
  interface String {
    hashCode(): number;
  }
}

export const qdrantService = new QdrantService();
