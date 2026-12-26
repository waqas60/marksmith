import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOCAL_FILE = path.resolve(__dirname, '../../data/visitors.json');
const SERVERLESS_TMP_FILE = '/tmp/marksmith-visitors.json';
const REDIS_SET_KEY = 'marksmith:unique_visitors';

function getRedisConfig(): { url: string; token: string } | null {
  const url = (
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_REDIS_REST_URL ||
    ''
  ).trim().replace(/\/+$/, '');
  const token = (
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    ''
  ).trim();
  if (!url || !token) return null;
  return { url, token };
}

function getFilePath(): string {
  return process.env.VERCEL ? SERVERLESS_TMP_FILE : LOCAL_FILE;
}

function loadFileState(): { total: number; seenIds: string[] } {
  const target = getFilePath();
  try {
    if (fs.existsSync(target)) {
      const parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
      if (typeof parsed?.total === 'number' && Array.isArray(parsed?.seenIds)) {
        return { total: parsed.total, seenIds: parsed.seenIds };
      }
    }
  } catch {
    // ignore corrupt/missing file
  }
  return { total: 0, seenIds: [] };
}

function saveFileState(state: { total: number; seenIds: string[] }) {
  const target = getFilePath();
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const trimmed = state.seenIds.length > 5000 ? state.seenIds.slice(-5000) : state.seenIds;
    fs.writeFileSync(target, JSON.stringify({ total: state.total, seenIds: trimmed }, null, 2));
  } catch {
    // ignore read-only fs errors
  }
}

async function redisCommand(
  cfg: { url: string; token: string },
  command: string[]
): Promise<unknown> {
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });
  if (!res.ok) throw new Error(`REDIS_${res.status}`);
  const data = (await res.json()) as { result?: unknown };
  return data.result;
}

export function sanitizeVisitorId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

export async function getVisitorCount(): Promise<{ count: number; persistent: boolean }> {
  const redis = getRedisConfig();
  if (redis) {
    try {
      const count = await redisCommand(redis, ['SCARD', REDIS_SET_KEY]);
      return { count: Number(count) || 0, persistent: true };
    } catch {
      // fall through cleanly to file fallback
    }
  }
  const state = loadFileState();
  return { count: state.total, persistent: !process.env.VERCEL };
}

export async function recordVisitor(
  rawId: unknown
): Promise<{ count: number; persistent: boolean }> {
  const id = sanitizeVisitorId(rawId);
  const redis = getRedisConfig();

  if (redis) {
    try {
      if (id) {
        await redisCommand(redis, ['SADD', REDIS_SET_KEY, id]);
      }
      const count = await redisCommand(redis, ['SCARD', REDIS_SET_KEY]);
      return { count: Number(count) || 0, persistent: true };
    } catch {
      // fall through cleanly to file fallback
    }
  }

  const state = loadFileState();
  if (id && !state.seenIds.includes(id)) {
    state.total += 1;
    state.seenIds.push(id);
    saveFileState(state);
  }
  return { count: state.total, persistent: !process.env.VERCEL };
}
