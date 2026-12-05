import { ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { buildEnrichedEnv } from './cli-services';

interface PtyInstance {
  termId: string;
  proc: ChildProcessWithoutNullStreams;
  buffer: string;
}

export class PtyManager extends EventEmitter {
  private terms = new Map<string, PtyInstance>();

  private getBridgePath(): string {
    const prod = path.join(__dirname, 'pty-bridge.py');
    const unpacked = prod.replace(
      `${path.sep}app.asar${path.sep}`,
      `${path.sep}app.asar.unpacked${path.sep}`
    );
    if (unpacked !== prod && fs.existsSync(unpacked)) return unpacked;
    if (fs.existsSync(prod)) return prod;
    return path.join(process.cwd(), 'electron', 'pty-bridge.py');
  }

  create(opts: { cwd: string; cols?: number; rows?: number; command?: string[] }): { termId: string } {
    const termId = `term_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const bridge = this.getBridgePath();
    const cwd = opts.cwd && fs.existsSync(opts.cwd) ? opts.cwd : process.env.HOME || process.cwd();
    const args = [bridge, cwd, ...(opts.command || [])];

    const proc = spawn('/usr/bin/python3', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: buildEnrichedEnv({ TERM: 'xterm-256color', COLORTERM: 'truecolor' }),
    });

    const instance: PtyInstance = { termId, proc, buffer: '' };
    this.terms.set(termId, instance);

    if (opts.cols && opts.rows) {
      this.resize(termId, opts.cols, opts.rows);
    }

    proc.stdout.on('data', (chunk: Buffer) => {
      instance.buffer += chunk.toString('utf8');
      const lines = instance.buffer.split('\n');
      instance.buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line) as { type: string; data?: string; code?: number };
          if (msg.type === 'output' && typeof msg.data === 'string') {
            const decoded = Buffer.from(msg.data, 'base64').toString('utf8');
            this.emit('data', { termId, data: decoded });
          } else if (msg.type === 'exit') {
            this.emit('exit', { termId, code: msg.code ?? 0 });
            this.terms.delete(termId);
          }
        } catch {
          // ignore
        }
      }
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      this.emit('data', { termId, data: chunk.toString('utf8') });
    });

    proc.on('exit', (code) => {
      if (this.terms.has(termId)) {
        this.terms.delete(termId);
        this.emit('exit', { termId, code: code ?? 0 });
      }
    });

    return { termId };
  }

  write(termId: string, data: string): void {
    const inst = this.terms.get(termId);
    if (!inst || !inst.proc.stdin.writable) return;
    inst.proc.stdin.write(JSON.stringify({ type: 'input', data }) + '\n');
  }

  resize(termId: string, cols: number, rows: number): void {
    const inst = this.terms.get(termId);
    if (!inst || !inst.proc.stdin.writable) return;
    inst.proc.stdin.write(JSON.stringify({ type: 'resize', cols, rows }) + '\n');
  }

  kill(termId: string): void {
    const inst = this.terms.get(termId);
    if (!inst) return;
    this.terms.delete(termId);
    try {
      inst.proc.kill('SIGTERM');
    } catch {
      // ignore
    }
  }

  killAll(): void {
    for (const termId of Array.from(this.terms.keys())) {
      this.kill(termId);
    }
  }
}
