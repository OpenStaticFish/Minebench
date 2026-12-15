/**
 * Runs the game dev server and the marketing-site dev server side by side so
 * the whole project can be previewed with one command:
 *
 *   bun run dev        game (http://127.0.0.1:5173) + website (http://127.0.0.1:5174)
 *
 * Use `bun run dev:game` or `bun run dev:site` to start just one of them.
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');
const SITE_DIR = join(ROOT, 'website');
const BUN = process.execPath;
const RESET = '\x1b[0m';

interface ServerSpec {
  readonly name: string;
  readonly color: string;
  readonly cwd: string;
  readonly cmd: string[];
}

const servers: readonly ServerSpec[] = [
  { name: 'game', color: '\x1b[36m', cwd: ROOT, cmd: [BUN, 'run', 'dev:game'] },
  { name: 'site', color: '\x1b[35m', cwd: SITE_DIR, cmd: [BUN, 'run', 'dev'] },
];

if (!existsSync(join(SITE_DIR, 'package.json'))) {
  console.error('website/package.json is missing; cannot start the website dev server.');
  process.exit(1);
}

// Make the one-command workflow work on a fresh clone where only the root
// dependencies have been installed so far.
if (!existsSync(join(SITE_DIR, 'node_modules', 'vite'))) {
  console.log(`${RESET}Installing website dependencies (bun install in website/)…`);
  const install = Bun.spawnSync({
    cmd: [BUN, 'install'],
    cwd: SITE_DIR,
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if (install.exitCode !== 0) process.exit(install.exitCode ?? 1);
}

let stopping = false;
const decoder = new TextDecoder();

async function pump(stream: ReadableStream<Uint8Array>, prefix: string): Promise<void> {
  const reader = stream.getReader();
  let pending = '';
  const flush = (text: string): void => {
    if (stopping) return;
    pending += text;
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';
    for (const raw of lines) {
      const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
      process.stdout.write(`${prefix} ${line}\n`);
    }
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) flush(decoder.decode(value, { stream: true }));
    }
    flush(decoder.decode());
    if (pending && !stopping) process.stdout.write(`${prefix} ${pending}\n`);
  } catch {
    // Stream closed while shutting down.
  }
}

const children = servers.map((spec) => {
  const prefix = `${spec.color}${spec.name.padEnd(4)}${RESET} │`;
  const proc = Bun.spawn({
    cmd: spec.cmd,
    cwd: spec.cwd,
    env: { ...process.env },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  void pump(proc.stdout, prefix);
  void pump(proc.stderr, prefix);
  return { spec, proc };
});

console.log(`${RESET}Starting LUMENVALE dev servers — game + website (each prints its Local URL below).`);
console.log(`${RESET}The website's Play buttons open the bundled game snapshot. Press Ctrl+C once to stop both.\n`);

async function shutdown(code: number): Promise<never> {
  if (stopping) process.exit(code);
  stopping = true;

  for (const { proc } of children) {
    try {
      proc.kill();
    } catch {
      // Already gone.
    }
  }

  await Promise.race([
    Promise.all(children.map(({ proc }) => proc.exited.catch(() => 0))),
    new Promise<void>((resolveTimeout) => {
      setTimeout(resolveTimeout, 2500);
    }),
  ]);

  for (const { proc } of children) {
    try {
      proc.kill(9);
    } catch {
      // Already gone.
    }
  }
  process.exit(code);
}

process.on('SIGINT', () => {
  void shutdown(0);
});
process.on('SIGTERM', () => {
  void shutdown(0);
});

for (const { spec, proc } of children) {
  void proc.exited.then((code) => {
    if (stopping) return;
    console.error(`\n${RESET}[${spec.name}] dev server exited (code ${code}); stopping the other server.`);
    void shutdown(code === 0 ? 1 : code);
  });
}
