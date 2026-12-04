/**
 * Starts both development servers at once:
 *
 *   game  http://localhost:5173
 *   site  http://localhost:5174   (its Play buttons link to the game)
 *
 * Each server's output is prefixed with its name. Ctrl-C stops both; if either
 * server exits, the other is stopped too, so a port clash shows up immediately
 * instead of leaving half of the pair running.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SERVERS = [
  // The game's port is fixed here because the site's Play links point at it.
  { name: 'game', script: 'dev', args: ['--strictPort'] },
  { name: 'site', script: 'site:dev', args: [] },
] as const;

const colour = process.stdout.isTTY ? '\u001b[36m' : '';
const reset = process.stdout.isTTY ? '\u001b[0m' : '';

/** Copy a child's output to ours, one line at a time, with a name in front. */
async function relay(source: ReadableStream<Uint8Array>, name: string, target: NodeJS.WriteStream): Promise<void> {
  const decoder = new TextDecoder();
  const reader = source.getReader();
  let buffer = '';
  const tag = `${colour}[${name}]${reset} `;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        target.write(`${tag}${buffer.slice(0, newline)}\n`);
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf('\n');
      }
    }
    if (buffer !== '') target.write(`${tag}${buffer}\n`);
  } catch {
    // The stream closes when the child is killed; nothing left to report.
  }
}

const children = SERVERS.map((server) => {
  const child = Bun.spawn([process.execPath, 'run', server.script, ...server.args], {
    cwd: ROOT,
    // Not a terminal, so Vite does not treat keystrokes as its own shortcuts.
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  void relay(child.stdout, server.name, process.stdout);
  void relay(child.stderr, server.name, process.stderr);
  return child;
});

let stopping = false;
function stop(code: number): void {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    try {
      child.kill();
    } catch {
      // Already gone.
    }
  }
  process.exit(code);
}

process.on('SIGINT', () => stop(130));
process.on('SIGTERM', () => stop(143));

// Wait for whichever server stops first, then bring the other one down with it.
const first = await Promise.race(children.map(async (child) => ({ code: await child.exited, pid: child.pid })));
if (first.code !== 0 && first.code !== 130 && first.code !== 143) {
  console.error(`${colour}[dev]${reset} a server stopped unexpectedly (exit code ${first.code})`);
}
stop(first.code);
