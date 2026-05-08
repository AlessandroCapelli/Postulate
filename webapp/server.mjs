import express from 'express';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const JOBS_PATH = join(ROOT, 'data', 'jobs.json');
const QUEUE_PATH = join(ROOT, 'data', 'queue.json');
const LOCK_PATH = join(ROOT, 'data', 'jobs.json.lock');
const DIST_PATH = join(__dirname, 'dist', 'webapp', 'browser');
const GENERATED_PATH = join(ROOT, 'generated');

const PATCH_WHITELIST = new Set(['state', 'notes', 'appliedAt']);
const VALID_STATES = new Set(['new', 'saved', 'applied', 'interview', 'rejected', 'discarded']);
const PORT = Number(process.env.PORT) || 5173;

const EMPTY_DOC = { schemaVersion: 1, lastSync: null, jobs: [] };

const app = express();
app.use(express.json({ limit: '1mb' }));

async function withLock(fn) {
  const start = Date.now();
  while (true) {
    try {
      await writeFile(LOCK_PATH, String(process.pid), { flag: 'wx' });
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (Date.now() - start > 5000) throw new Error('lock timeout');
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  try {
    return await fn();
  } finally {
    try {
      await unlink(LOCK_PATH);
    } catch {
      /* ignore */
    }
  }
}

async function atomicWriteJson(path, value) {
  const tmp = `${path}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2) + '\n');
  await rename(tmp, path);
}

async function readJobsDoc() {
  try {
    return JSON.parse(await readFile(JOBS_PATH, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return EMPTY_DOC;
    throw e;
  }
}

async function readQueue() {
  try {
    const txt = await readFile(QUEUE_PATH, 'utf8');
    const parsed = JSON.parse(txt);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

app.get('/api/jobs', async (_req, res) => {
  try {
    const doc = await readJobsDoc();
    res.json(doc);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/queue', async (_req, res) => {
  try {
    res.json(await readQueue());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch('/api/jobs/:id', async (req, res) => {
  const { id } = req.params;
  const patch = req.body ?? {};

  for (const key of Object.keys(patch)) {
    if (!PATCH_WHITELIST.has(key))
      return res.status(400).json({ error: `field not allowed: ${key}` });
  }
  if (patch.state != null && !VALID_STATES.has(patch.state)) {
    return res.status(400).json({ error: `invalid state: ${patch.state}` });
  }
  if (patch.notes != null && typeof patch.notes !== 'string') {
    return res.status(400).json({ error: 'notes must be string' });
  }
  if (patch.appliedAt != null && typeof patch.appliedAt !== 'string') {
    return res.status(400).json({ error: 'appliedAt must be ISO string' });
  }

  try {
    const updated = await withLock(async () => {
      const doc = await readJobsDoc();
      const idx = doc.jobs.findIndex((j) => j.id === id);
      if (idx < 0) throw new Error('not found');
      const prev = doc.jobs[idx];
      const next = { ...prev, ...patch };
      const history = Array.isArray(prev.history) ? prev.history : [];
      if (patch.state !== undefined && patch.state !== prev.state) {
        next.history = [...history, { state: patch.state, at: new Date().toISOString() }];
      } else {
        next.history = history;
      }
      doc.jobs[idx] = next;
      await atomicWriteJson(JOBS_PATH, doc);
      return next;
    });
    res.json(updated);
  } catch (e) {
    const code = e.message === 'not found' ? 404 : 500;
    res.status(code).json({ error: e.message });
  }
});

app.delete('/api/jobs/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const removed = await withLock(async () => {
      const doc = await readJobsDoc();
      const idx = doc.jobs.findIndex((j) => j.id === id);
      if (idx < 0) throw new Error('not found');
      const [job] = doc.jobs.splice(idx, 1);
      await atomicWriteJson(JOBS_PATH, doc);

      if (job.assets?.cvPath) {
        const dir = resolve(ROOT, dirname(job.assets.cvPath));
        const insideGenerated = dir === GENERATED_PATH || dir.startsWith(GENERATED_PATH + sep);
        if (insideGenerated && existsSync(dir)) {
          await rm(dir, { recursive: true, force: true });
        }
      }

      const queue = await readQueue();
      const filtered = queue.filter((e) => e.jobId !== id);
      if (filtered.length !== queue.length) {
        await atomicWriteJson(QUEUE_PATH, filtered);
      }

      return job;
    });
    res.json({ ok: true, removed: removed.id });
  } catch (e) {
    const code = e.message === 'not found' ? 404 : 500;
    res.status(code).json({ error: e.message });
  }
});

app.post('/api/queue', async (req, res) => {
  const { jobId } = req.body ?? {};
  if (!jobId || typeof jobId !== 'string') return res.status(400).json({ error: 'jobId required' });

  try {
    await withLock(async () => {
      const queue = await readQueue();
      queue.push({ jobId, action: 'both', queuedAt: new Date().toISOString() });
      await atomicWriteJson(QUEUE_PATH, queue);
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const AGENT_NAMES = ['find-jobs', 'generate-assets'];
const agents = Object.fromEntries(
  AGENT_NAMES.map((n) => [
    n,
    {
      running: false,
      child: null,
      pid: null,
      startedAt: null,
      endedAt: null,
      exitCode: null,
      lastLine: null,
      lastLineAt: null,
      buffer: '',
    },
  ]),
);

function snapshotAgent(name) {
  const a = agents[name];
  return {
    running: a.running,
    pid: a.pid,
    startedAt: a.startedAt,
    endedAt: a.endedAt,
    exitCode: a.exitCode,
    lastLine: a.lastLine,
    lastLineAt: a.lastLineAt,
  };
}

const NOISE_LINE = /DEP0190|node --trace-deprecation|^Use `node|^\(Use `node/i;

function startAgent(name, extraPrompt) {
  const a = agents[name];
  if (!a || a.running) return false;

  const args = [join(ROOT, 'scripts', 'run-agent.mjs'), name, '--auto'];
  if (extraPrompt && extraPrompt.trim()) args.push(extraPrompt.trim());

  const child = spawn(process.execPath, args, {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: false,
    env: { ...process.env, NODE_NO_WARNINGS: '1' },
  });

  a.running = true;
  a.child = child;
  a.pid = child.pid ?? null;
  a.startedAt = new Date().toISOString();
  a.endedAt = null;
  a.exitCode = null;
  a.lastLine = null;
  a.lastLineAt = null;
  a.buffer = '';

  const onChunk = (chunk) => {
    a.buffer += chunk.toString();
    const lines = a.buffer.split(/\r?\n/);
    a.buffer = lines.pop() || '';
    for (const line of lines) {
      const t = line.trim();
      if (!t || NOISE_LINE.test(t)) continue;
      a.lastLine = t.length > 200 ? t.slice(0, 200) + '…' : t;
      a.lastLineAt = new Date().toISOString();
    }
  };
  child.stdout.on('data', onChunk);
  child.stderr.on('data', onChunk);

  child.on('exit', (code, signal) => {
    a.running = false;
    a.child = null;
    a.pid = null;
    a.endedAt = new Date().toISOString();
    a.exitCode = code !== null ? code : signal ? -1 : 0;
    if (a.buffer.trim() && !NOISE_LINE.test(a.buffer)) {
      a.lastLine = a.buffer.trim().slice(0, 200);
      a.lastLineAt = new Date().toISOString();
    }
    a.buffer = '';
  });
  child.on('error', (e) => {
    a.running = false;
    a.child = null;
    a.pid = null;
    a.endedAt = new Date().toISOString();
    a.exitCode = -1;
    a.lastLine = `ERROR: ${e.message}`;
    a.lastLineAt = new Date().toISOString();
  });
  return true;
}

function stopAgent(name) {
  const a = agents[name];
  if (!a || !a.running || !a.child) return false;
  try {
    a.child.kill('SIGTERM');
    setTimeout(() => {
      try {
        if (a.running && a.child) a.child.kill('SIGKILL');
      } catch {
        /* ignore */
      }
    }, 2000);
    return true;
  } catch {
    return false;
  }
}

app.get('/api/agents', (_req, res) => {
  res.json(Object.fromEntries(AGENT_NAMES.map((n) => [n, snapshotAgent(n)])));
});

app.post('/api/agents/:name/start', (req, res) => {
  const { name } = req.params;
  if (!AGENT_NAMES.includes(name)) return res.status(400).json({ error: 'unknown agent' });
  const extra = (req.body?.extraPrompt ?? '').toString();
  if (!startAgent(name, extra)) return res.status(409).json({ error: 'agent already running' });
  res.json({ ok: true, status: snapshotAgent(name) });
});

app.post('/api/agents/:name/stop', (req, res) => {
  const { name } = req.params;
  if (!AGENT_NAMES.includes(name)) return res.status(400).json({ error: 'unknown agent' });
  if (!stopAgent(name)) return res.status(409).json({ error: 'agent not running' });
  res.json({ ok: true });
});

app.use('/generated', express.static(GENERATED_PATH, { fallthrough: false }));

if (existsSync(DIST_PATH)) {
  app.use(express.static(DIST_PATH));
  app.get(/^\/(?!api\/|generated\/).*/, (_req, res) => res.sendFile(join(DIST_PATH, 'index.html')));
}

try {
  await unlink(LOCK_PATH);
} catch {}

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Postulate API+UI on http://127.0.0.1:${PORT}`);
});
