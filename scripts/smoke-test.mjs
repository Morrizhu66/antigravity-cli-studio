import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const rootDir = process.cwd();
const agyBin = path.join(os.homedir(), '.gemini', 'bin', 'agy');
const smokeDataDirName = 'antigravity-cli-smoke';
const smokeDataDirPath = path.join(os.homedir(), '.gemini', smokeDataDirName);

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function testCliSubcommands() {
  console.log('1. Testing agy CLI binary & subcommands...');
  assert(fs.existsSync(agyBin), `agy binary exists at ${agyBin}`);
  const { stdout: ver } = await execFileAsync(agyBin, ['--version'], { timeout: 6000 });
  console.log('   agy --version:', ver.trim());
  assert(ver.trim().length > 0, 'version non-empty');

  const { stdout: modelsOut } = await execFileAsync(agyBin, ['models'], { timeout: 15000 });
  assert(modelsOut.includes('gemini-4'), 'agy models returns gemini-4 models');
  console.log('   agy models OK');

  const { stdout: pluginOut } = await execFileAsync(agyBin, ['plugin', 'list', '--json'], { timeout: 10000 });
  const parsedPlugins = JSON.parse(pluginOut.slice(pluginOut.indexOf('[')));
  assert(Array.isArray(parsedPlugins), 'agy plugin list --json returns array');
  console.log(`   agy plugin list --json OK (${parsedPlugins.length} plugins)`);
}

async function testAcpRoundTrip() {
  console.log('2. Testing real agy acp round-trip (isolated app-data-dir)...');
  const proc = spawn(agyBin, ['acp', '--app-data-dir', smokeDataDirName], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let buf = '';
  let sessionId = null;
  let receivedText = '';
  const pending = new Map();
  let nextId = 1;

  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timeout waiting for ${method}`));
      }, 20000);
      pending.set(id, { resolve, reject, timer });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });

  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg.result);
      } else if (msg.method === 'session/update') {
        const u = msg.params?.update;
        if (u?.sessionUpdate === 'agent_message_chunk' && u.content?.text) {
          receivedText += u.content.text;
        }
      }
    }
  });

  try {
    const init = await rpc('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: true },
      clientInfo: { name: 'smoke-test', version: '1.0.0' },
    });
    assert(init.protocolVersion === 1, 'initialize protocolVersion === 1');

    const sess = await rpc('session/new', { cwd: rootDir, mcpServers: [] });
    sessionId = sess.sessionId;
    assert(typeof sessionId === 'string' && sessionId.length > 0, 'session/new returns sessionId');

    const promptRes = await rpc('session/prompt', {
      sessionId,
      prompt: [{ type: 'text', text: 'Reply with only the single word: PONG' }],
    });
    console.log('   ACP streamed reply:', JSON.stringify(receivedText.trim()), 'stopReason:', promptRes.stopReason);
    assert(receivedText.toUpperCase().includes('PONG'), 'ACP response contains PONG');

    await rpc('session/close', { sessionId });
    console.log('   ACP session/close OK');
  } finally {
    proc.kill('SIGTERM');
    fs.rmSync(smokeDataDirPath, { recursive: true, force: true });
  }
}

async function testPtyBridge() {
  console.log('3. Testing Python PTY bridge...');
  const bridge = path.join(rootDir, 'dist-electron', 'pty-bridge.py');
  assert(fs.existsSync(bridge), 'dist-electron/pty-bridge.py exists');

  const proc = spawn('/usr/bin/python3', [bridge, rootDir, '/bin/sh', '-c', 'echo PTY_BRIDGE_OK'], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let output = '';
  let exitCode = null;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('PTY bridge timeout')), 6000);
    proc.stdout.on('data', (chunk) => {
      for (const line of chunk.toString('utf8').split('\n')) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if (msg.type === 'output') {
          output += Buffer.from(msg.data, 'base64').toString('utf8');
        } else if (msg.type === 'exit') {
          exitCode = msg.code;
          clearTimeout(timer);
          resolve();
        }
      }
    });
  });

  assert(output.includes('PTY_BRIDGE_OK') && exitCode === 0, `PTY output valid (code=${exitCode})`);
  console.log('   PTY bridge OK');
}

async function main() {
  await testCliSubcommands();
  await testAcpRoundTrip();
  await testPtyBridge();
  console.log('ALL_SMOKE_TESTS_PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
