import { Pool } from 'pg';
import sqlite3 from 'sqlite3';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

interface DbResult {
  rows: any[];
  rowCount?: number;
  lastInsertId?: number;
}

class DatabaseService {
  private pgPool: Pool | null = null;
  private sqliteDb: sqlite3.Database | null = null;
  private isSQLite = false;

  constructor() {
    this.initialize();
  }

  private initialize() {
    const dbUrl = process.env.DATABASE_URL;
    if (dbUrl && dbUrl !== 'postgresql://postgres:postgres@localhost:5432/voice_agent_saas') {
      try {
        console.log('Attempting to connect to PostgreSQL...');
        this.pgPool = new Pool({
          connectionString: dbUrl,
          connectionTimeoutMillis: 5000,
        });
        this.isSQLite = false;
      } catch (err) {
        console.warn('PostgreSQL pool creation failed. Falling back to SQLite.', err);
        this.setupSQLite();
      }
    } else {
      console.log('No PostgreSQL configuration found or default placeholder detected. Using SQLite fallback...');
      this.setupSQLite();
    }
  }

  private setupSQLite() {
    this.isSQLite = true;
    const dbPath = path.resolve(__dirname, '../../../voice_agent.db');
    console.log(`Initializing SQLite database at: ${dbPath}`);
    this.sqliteDb = new sqlite3.Database(dbPath, (err) => {
      if (err) {
        console.error('Failed to open SQLite database:', err);
      } else {
        console.log('SQLite database opened successfully.');
      }
    });
  }

  public async query(sql: string, params: any[] = []): Promise<DbResult> {
    // Check if PG connection works by executing. Fallback if it fails.
    if (!this.isSQLite && this.pgPool) {
      try {
        const res = await this.pgPool.query(sql, params);
        return {
          rows: res.rows,
          rowCount: res.rowCount ?? res.rows.length,
        };
      } catch (err: any) {
        console.warn('PostgreSQL query error, falling back to SQLite...', err.message);
        this.isSQLite = true;
        this.setupSQLite();
        // Run database table creations on SQLite as well just in case
        await this.runMigrations();
      }
    }

    // SQLite implementation
    return new Promise((resolve, reject) => {
      if (!this.sqliteDb) {
        return reject(new Error('SQLite database not initialized'));
      }

      // Convert PostgreSQL positional parameters ($1, $2) to SQLite's (?)
      // sql: SELECT * FROM table WHERE a = $1 AND b = $2
      let sqliteSql = sql;
      // Match $1, $2 etc. and replace with ?
      sqliteSql = sqliteSql.replace(/\$\d+/g, '?');

      // SQLite uses different functions for SELECT vs INSERT/UPDATE/DELETE to get metadata
      const isSelect = sqliteSql.trim().toUpperCase().startsWith('SELECT');

      if (isSelect) {
        this.sqliteDb.all(sqliteSql, params, (err, rows) => {
          if (err) {
            console.error(`SQLite SELECT error running: ${sqliteSql}`, err);
            return reject(err);
          }
          resolve({ rows: rows || [], rowCount: rows ? rows.length : 0 });
        });
      } else {
        this.sqliteDb.run(sqliteSql, params, function (err) {
          if (err) {
            console.error(`SQLite EXEC error running: ${sqliteSql}`, err);
            return reject(err);
          }
          resolve({
            rows: [],
            rowCount: this.changes,
            lastInsertId: this.lastID,
          });
        });
      }
    });
  }

  public async runMigrations() {
    console.log('Running database setup / migrations...');
    // Create necessary tables if they don't exist
    const createTablesSql = `
      CREATE TABLE IF NOT EXISTS users (
        id VARCHAR(100) PRIMARY KEY,
        email VARCHAR(255) UNIQUE NOT NULL,
        name VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS agents (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        system_prompt TEXT NOT NULL,
        voice VARCHAR(100) DEFAULT 'en-US-Journey-F',
        temperature REAL DEFAULT 0.7,
        tools TEXT DEFAULT '[]',
        model VARCHAR(100) DEFAULT 'gemini-2.5-flash',
        status VARCHAR(50) DEFAULT 'active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id VARCHAR(100) PRIMARY KEY,
        agent_id VARCHAR(100) NOT NULL,
        duration INTEGER DEFAULT 0,
        token_count INTEGER DEFAULT 0,
        status VARCHAR(50) DEFAULT 'completed',
        user_id VARCHAR(100) DEFAULT 'default_user',
        current_state VARCHAR(100) DEFAULT 'Greeting',
        current_intent VARCHAR(100) DEFAULT 'none',
        session_variables TEXT DEFAULT '{}',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS messages (
        id VARCHAR(100) PRIMARY KEY,
        conversation_id VARCHAR(100) NOT NULL,
        role VARCHAR(50) NOT NULL,
        content TEXT NOT NULL,
        audio_url TEXT,
        duration INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS knowledge_bases (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        file_name VARCHAR(255),
        file_type VARCHAR(50) DEFAULT 'txt',
        file_size INTEGER DEFAULT 0,
        vector_collection VARCHAR(255),
        chunk_count INTEGER DEFAULT 0,
        embedding_status VARCHAR(50) DEFAULT 'pending',
        status VARCHAR(50) DEFAULT 'synced',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS workflows (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        nodes TEXT DEFAULT '[]',
        edges TEXT DEFAULT '[]',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS memories (
        id VARCHAR(100) PRIMARY KEY,
        agent_id VARCHAR(100) NOT NULL,
        user_key VARCHAR(255) NOT NULL,
        fact TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS analytics (
        id VARCHAR(100) PRIMARY KEY,
        metric_name VARCHAR(255) NOT NULL,
        metric_value REAL NOT NULL,
        dimension VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS multi_agents (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        role VARCHAR(100) NOT NULL,
        system_prompt TEXT NOT NULL,
        status VARCHAR(50) DEFAULT 'idle',
        current_task VARCHAR(255) DEFAULT 'Awaiting input...',
        response_time REAL DEFAULT 0,
        success_rate REAL DEFAULT 100.0,
        usage_count INTEGER DEFAULT 0,
        is_builtin INTEGER DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS bookings (
        id VARCHAR(100) PRIMARY KEY,
        customer_name VARCHAR(255) NOT NULL,
        phone VARCHAR(50),
        email VARCHAR(255),
        date VARCHAR(50) NOT NULL,
        time VARCHAR(20) NOT NULL,
        service_type VARCHAR(100) NOT NULL,
        duration_minutes INTEGER DEFAULT 30,
        notes TEXT,
        status VARCHAR(50) DEFAULT 'confirmed',
        confirmation_id VARCHAR(100),
        meeting_link VARCHAR(512),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS tool_call_logs (
        id VARCHAR(100) PRIMARY KEY,
        tool_name VARCHAR(100) NOT NULL,
        user_request TEXT NOT NULL,
        inputs TEXT NOT NULL,
        outputs TEXT NOT NULL,
        status VARCHAR(50) DEFAULT 'success',
        latency_ms INTEGER DEFAULT 0,
        ai_response TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS settings (
        key VARCHAR(100) PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    if (this.isSQLite) {
      // Execute the tables creation script. SQLite run can execute one query at a time, 
      // or we can use db.exec for multi-statement scripts.
      return new Promise<void>((resolve, reject) => {
        this.sqliteDb?.exec(createTablesSql, (err) => {
          if (err) {
            console.error('Failed to run SQLite migrations:', err);
            reject(err);
          } else {
            console.log('SQLite migrations completed successfully.');
            // Run alters to update older databases safely (ignore errors if columns exist)
            this.sqliteDb?.run("ALTER TABLE conversations ADD COLUMN user_id VARCHAR(100) DEFAULT 'default_user'", () => {});
            this.sqliteDb?.run("ALTER TABLE conversations ADD COLUMN current_state VARCHAR(100) DEFAULT 'Greeting'", () => {});
            this.sqliteDb?.run("ALTER TABLE conversations ADD COLUMN current_intent VARCHAR(100) DEFAULT 'none'", () => {});
            this.sqliteDb?.run("ALTER TABLE conversations ADD COLUMN session_variables TEXT DEFAULT '{}'", () => {});
            // KB extra columns
            this.sqliteDb?.run("ALTER TABLE knowledge_bases ADD COLUMN file_type VARCHAR(50) DEFAULT 'txt'", () => {});
            this.sqliteDb?.run("ALTER TABLE knowledge_bases ADD COLUMN chunk_count INTEGER DEFAULT 0", () => {});
            this.sqliteDb?.run("ALTER TABLE knowledge_bases ADD COLUMN embedding_status VARCHAR(50) DEFAULT 'pending'", () => {});
            resolve();
          }
        });
      });
    } else {
      if (this.pgPool) {
        try {
          await this.pgPool.query(createTablesSql);
          console.log('PostgreSQL migrations completed successfully.');
          try { await this.pgPool.query("ALTER TABLE conversations ADD COLUMN user_id VARCHAR(100) DEFAULT 'default_user'"); } catch {}
          try { await this.pgPool.query("ALTER TABLE conversations ADD COLUMN current_state VARCHAR(100) DEFAULT 'Greeting'"); } catch {}
          try { await this.pgPool.query("ALTER TABLE conversations ADD COLUMN current_intent VARCHAR(100) DEFAULT 'none'"); } catch {}
          try { await this.pgPool.query("ALTER TABLE conversations ADD COLUMN session_variables TEXT DEFAULT '{}'"); } catch {}
          // KB extra columns
          try { await this.pgPool.query("ALTER TABLE knowledge_bases ADD COLUMN IF NOT EXISTS file_type VARCHAR(50) DEFAULT 'txt'"); } catch {}
          try { await this.pgPool.query("ALTER TABLE knowledge_bases ADD COLUMN IF NOT EXISTS chunk_count INTEGER DEFAULT 0"); } catch {}
          try { await this.pgPool.query("ALTER TABLE knowledge_bases ADD COLUMN IF NOT EXISTS embedding_status VARCHAR(50) DEFAULT 'pending'"); } catch {}
        } catch (err) {
          console.error('Failed to run PostgreSQL migrations:', err);
          // Don't throw, let it fail over to SQLite
          this.isSQLite = true;
          this.setupSQLite();
          await this.runMigrations();
        }
      }
    }
  }
}

export const db = new DatabaseService();
