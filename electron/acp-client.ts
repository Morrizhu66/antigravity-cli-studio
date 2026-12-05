import { ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import type {
  AcpConfigOption,
  AcpConnectionState,
  AcpElicitationRequest,
  AcpElicitationResponse,
  AcpInitializeResult,
  AcpPermissionRequest,
  AcpPromptBlock,
  AcpPromptResult,
  AcpSessionListItem,
  AcpSessionNewResult,
  AcpSessionUpdateEvent,
} from '../src/types/acp';
import type { AcpStatusSnapshot } from '../src/types/ipc';
import { buildEnrichedEnv, getCliInfo, resolveAgyBinary } from './cli-services';

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer?: NodeJS.Timeout;
}

interface PendingPermission {
  rpcId: number | string;
  sessionId: string;
}

export interface AcpConnectOptions {
  agyPath?: string;
  appDataDir?: string;
  sandbox?: boolean;
  dangerouslySkipPermissions?: boolean;
}

export class AcpClient extends EventEmitter {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private buffer = '';
  private nextId = 1;
  private pending = new Map<number, PendingRpc>();
  private activePromptRpcBySession = new Map<
    string,
    { rpcId: number; cancelTimer?: NodeJS.Timeout }
  >();
  private pendingPermissions = new Map<string, PendingPermission>();
  private pendingElicitations = new Map<string, PendingPermission>();
  private suppressedReplaySessions = new Set<string>();
  private state: AcpConnectionState = 'disconnected';
  private lastError = '';
  private initResult: AcpInitializeResult | undefined;
  private agyPath = '';
  private agyVersion = '';
  private connectOpts: AcpConnectOptions = {};
  private connectingPromise: Promise<AcpStatusSnapshot> | null = null;
  private connectEpoch = 0;

  getStatus(): AcpStatusSnapshot {
    return {
      state: this.state,
      error: this.lastError || undefined,
      initResult: this.initResult,
      agyPath: this.agyPath || undefined,
      agyVersion: this.agyVersion || undefined,
      sandbox: Boolean(this.connectOpts.sandbox),
      dangerouslySkipPermissions: Boolean(this.connectOpts.dangerouslySkipPermissions),
    };
  }

  private setStatus(state: AcpConnectionState, error = '') {
    this.state = state;
    this.lastError = error;
    this.emit('status', this.getStatus());
  }

  async connect(opts: AcpConnectOptions = {}): Promise<AcpStatusSnapshot> {
    if (this.state === 'ready' && this.proc) {
      return this.getStatus();
    }
    if (this.connectingPromise) {
      return this.connectingPromise;
    }

    this.connectOpts = opts;
    this.connectingPromise = this.doConnect(opts).finally(() => {
      this.connectingPromise = null;
    });
    return this.connectingPromise;
  }

  async restart(opts: AcpConnectOptions = {}): Promise<AcpStatusSnapshot> {
    await this.disconnect();
    return this.connect(opts);
  }

  async disconnect(): Promise<void> {
    this.connectEpoch += 1;
    for (const entry of this.activePromptRpcBySession.values()) {
      if (entry.cancelTimer) clearTimeout(entry.cancelTimer);
    }
    this.activePromptRpcBySession.clear();
    for (const [id, p] of this.pending.entries()) {
      if (p.timer) clearTimeout(p.timer);
      p.reject(new Error('ACP connection closed'));
      this.pending.delete(id);
    }
    this.pendingPermissions.clear();
    this.pendingElicitations.clear();
    this.suppressedReplaySessions.clear();
    if (this.proc) {
      try {
        this.proc.kill('SIGTERM');
      } catch {
        // ignore
      }
      this.proc = null;
    }
    this.buffer = '';
    this.initResult = undefined;
    this.setStatus('disconnected');
  }

  private async doConnect(opts: AcpConnectOptions): Promise<AcpStatusSnapshot> {
    const myEpoch = ++this.connectEpoch;
    const cli = await getCliInfo(opts.agyPath);
    if (this.connectEpoch !== myEpoch) {
      return this.getStatus();
    }
    if (!cli.found) {
      this.setStatus('error', '未找到 agy 可执行文件，请在设置中指定路径。');
      return this.getStatus();
    }

    this.agyPath = cli.path;
    this.agyVersion = cli.version;
    this.setStatus('connecting');

    const args = ['acp'];
    if (opts.appDataDir && opts.appDataDir.trim() && opts.appDataDir.trim() !== 'antigravity-cli') {
      args.push('--app-data-dir', opts.appDataDir.trim());
    }
    if (opts.sandbox) {
      args.push('--sandbox');
    }
    if (opts.dangerouslySkipPermissions) {
      args.push('--dangerously-skip-permissions');
    }

    const bin = resolveAgyBinary(opts.agyPath);
    if (this.connectEpoch !== myEpoch) {
      return this.getStatus();
    }
    const proc = spawn(bin, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: buildEnrichedEnv(),
    });
    this.proc = proc;
    this.buffer = '';

    let stderrTail = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stderrTail = (stderrTail + text).slice(-4000);
    });

    proc.stdout.on('data', (chunk: Buffer) => {
      this.buffer += chunk.toString('utf8');
      const lines = this.buffer.split('\n');
      this.buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        this.handleLine(line);
      }
    });

    proc.on('exit', (code, signal) => {
      if (this.proc === proc) {
        this.proc = null;
        for (const entry of this.activePromptRpcBySession.values()) {
          if (entry.cancelTimer) clearTimeout(entry.cancelTimer);
        }
        this.activePromptRpcBySession.clear();
        for (const [id, p] of this.pending.entries()) {
          if (p.timer) clearTimeout(p.timer);
          p.reject(new Error(`agy acp exited (code=${code}, signal=${signal})`));
          this.pending.delete(id);
        }
        this.pendingPermissions.clear();
        this.pendingElicitations.clear();
        if (this.state !== 'disconnected') {
          this.setStatus(
            'error',
            stderrTail.trim() || `agy acp 进程已退出 (code=${code ?? 'null'})`
          );
        }
      }
    });

    proc.on('error', (err) => {
      if (this.proc === proc) {
        this.setStatus('error', err.message);
      }
    });

    try {
      const res = (await this.sendRequest(
        'initialize',
        {
          protocolVersion: 1,
          clientCapabilities: {
            fs: { readTextFile: true, writeTextFile: true },
            terminal: true,
            elicitation: { form: {}, url: {} },
          },
          clientInfo: {
            name: 'antigravity-cli-studio',
            version: '1.0.0',
          },
        },
        15000
      )) as AcpInitializeResult;

      this.initResult = res;
      this.setStatus('ready');
      return this.getStatus();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.setStatus('error', msg);
      return this.getStatus();
    }
  }

  private handleLine(line: string): void {
    let msg: {
      jsonrpc?: string;
      id?: number | string;
      method?: string;
      params?: Record<string, unknown>;
      result?: unknown;
      error?: { code?: number; message?: string; data?: unknown };
    };
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }

    // Response to our outgoing request
    if (msg.id !== undefined && msg.method === undefined) {
      const key = typeof msg.id === 'number' ? msg.id : Number(msg.id);
      this.clearActivePromptRpcByRpcId(key);
      const pending = this.pending.get(key);
      if (pending) {
        this.pending.delete(key);
        if (pending.timer) clearTimeout(pending.timer);
        if (msg.error) {
          pending.reject(new Error(msg.error.message || `JSON-RPC error ${msg.error.code}`));
        } else {
          pending.resolve(msg.result);
        }
      }
      return;
    }

    // Server -> Client notification
    if (msg.method === 'session/update' && msg.id === undefined) {
      const event = msg.params as unknown as AcpSessionUpdateEvent;
      const kind = event?.update?.sessionUpdate;
      if (
        event?.sessionId &&
        this.suppressedReplaySessions.has(event.sessionId) &&
        (kind === 'user_message_chunk' ||
          kind === 'agent_message_chunk' ||
          kind === 'agent_thought_chunk' ||
          kind === 'tool_call' ||
          kind === 'tool_call_update' ||
          kind === 'plan')
      ) {
        return;
      }
      this.emit('sessionUpdate', event);
      return;
    }

    // Server -> Client request (e.g. session/request_permission)
    if (msg.method === 'session/request_permission' && msg.id !== undefined) {
      const params = (msg.params || {}) as {
        sessionId?: string;
        toolCall?: AcpPermissionRequest['toolCall'];
        options?: AcpPermissionRequest['options'];
      };
      const requestId = `perm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      this.pendingPermissions.set(requestId, {
        rpcId: msg.id,
        sessionId: params.sessionId || '',
      });
      const payload: AcpPermissionRequest = {
        requestId,
        sessionId: params.sessionId || '',
        toolCall: params.toolCall || { toolCallId: requestId, title: 'Tool permission requested' },
        options: Array.isArray(params.options) ? params.options : [],
      };
      this.emit('permissionRequest', payload);
      return;
    }

    // Server -> Client interactive question / form request (ask_question & MCP elicitation)
    if (msg.method === 'elicitation/create' && msg.id !== undefined) {
      const params = (msg.params || {}) as {
        sessionId?: string;
        toolCallId?: string;
        mode?: string;
        message?: string;
        url?: string;
        requestedSchema?: AcpElicitationRequest['requestedSchema'];
      };
      const requestId = `elic_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      this.pendingElicitations.set(requestId, {
        rpcId: msg.id,
        sessionId: params.sessionId || '',
      });
      const payload: AcpElicitationRequest = {
        requestId,
        sessionId: params.sessionId || '',
        toolCallId: params.toolCallId,
        mode: params.mode || 'form',
        message: params.message || 'The agent has a question.',
        url: params.url,
        requestedSchema: params.requestedSchema,
      };
      this.emit('elicitationRequest', payload);
      return;
    }

    // Fallback: reply method-not-found to any unknown server->client request so agent never hangs
    if (msg.method && msg.id !== undefined) {
      this.writeRaw({
        jsonrpc: '2.0',
        id: msg.id,
        error: { code: -32601, message: `Method not implemented by client: ${msg.method}` },
      });
    }
  }

  private clearActivePromptRpcByRpcId(rpcId: number): void {
    for (const [sid, entry] of this.activePromptRpcBySession.entries()) {
      if (entry.rpcId === rpcId) {
        if (entry.cancelTimer) clearTimeout(entry.cancelTimer);
        this.activePromptRpcBySession.delete(sid);
        break;
      }
    }
  }

  private clearActivePromptRpcBySession(sessionId: string, rpcId?: number): void {
    const entry = this.activePromptRpcBySession.get(sessionId);
    if (!entry) return;
    if (rpcId !== undefined && entry.rpcId !== rpcId) return;
    if (entry.cancelTimer) clearTimeout(entry.cancelTimer);
    this.activePromptRpcBySession.delete(sessionId);
  }

  private writeRaw(payload: unknown): void {
    if (!this.proc || !this.proc.stdin.writable) {
      throw new Error('ACP process is not running');
    }
    this.proc.stdin.write(JSON.stringify(payload) + '\n');
  }

  private sendRequest(
    method: string,
    params: unknown,
    timeoutMs = 0,
    onCreated?: (id: number) => void
  ): Promise<unknown> {
    if (!this.proc || !this.proc.stdin.writable) {
      return Promise.reject(new Error('ACP process is not connected'));
    }
    const id = this.nextId++;
    onCreated?.(id);
    return new Promise((resolve, reject) => {
      let timer: NodeJS.Timeout | undefined;
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          this.pending.delete(id);
          this.clearActivePromptRpcByRpcId(id);
          reject(new Error(`ACP request timeout: ${method}`));
        }, timeoutMs);
      }
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.writeRaw({ jsonrpc: '2.0', id, method, params });
      } catch (err) {
        if (timer) clearTimeout(timer);
        this.pending.delete(id);
        this.clearActivePromptRpcByRpcId(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  private sendNotification(method: string, params: unknown): void {
    this.writeRaw({ jsonrpc: '2.0', method, params });
  }

  async ensureReady(): Promise<void> {
    if (this.state !== 'ready' || !this.proc) {
      const status = await this.connect(this.connectOpts);
      if (status.state !== 'ready') {
        throw new Error(status.error || 'Failed to start agy acp');
      }
    }
  }

  async listSessions(cwd?: string): Promise<AcpSessionListItem[]> {
    await this.ensureReady();
    const res = (await this.sendRequest('session/list', cwd ? { cwd } : {}, 15000)) as {
      sessions?: AcpSessionListItem[];
    };
    return Array.isArray(res?.sessions) ? res.sessions : [];
  }

  async newSession(cwd: string, additionalDirs: string[] = []): Promise<AcpSessionNewResult> {
    await this.ensureReady();
    const params: Record<string, unknown> = { cwd, mcpServers: [] };
    if (additionalDirs.length > 0) {
      params.additionalDirectories = additionalDirs;
    }
    return (await this.sendRequest('session/new', params, 30000)) as AcpSessionNewResult;
  }

  async loadOrResumeSession(sessionId: string, cwd: string): Promise<AcpSessionNewResult> {
    await this.ensureReady();
    // Prefer session/resume first: it reattaches the session instantly WITHOUT replaying
    // historical session/update notifications that would duplicate local transcript state.
    try {
      const res = (await this.sendRequest(
        'session/resume',
        { sessionId, cwd, mcpServers: [] },
        30000
      )) as Partial<AcpSessionNewResult>;
      return { sessionId, ...res } as AcpSessionNewResult;
    } catch {
      // Fall back to session/load while suppressing replayed history chunks.
      this.suppressedReplaySessions.add(sessionId);
      try {
        const res = (await this.sendRequest(
          'session/load',
          { sessionId, cwd, mcpServers: [] },
          30000
        )) as Partial<AcpSessionNewResult>;
        return { sessionId, ...res } as AcpSessionNewResult;
      } finally {
        setTimeout(() => {
          this.suppressedReplaySessions.delete(sessionId);
        }, 50);
      }
    }
  }

  async forkSession(sessionId: string, cwd: string): Promise<AcpSessionNewResult> {
    await this.ensureReady();
    return (await this.sendRequest(
      'session/fork',
      { sessionId, cwd, mcpServers: [] },
      30000
    )) as AcpSessionNewResult;
  }

  async closeSession(sessionId: string): Promise<void> {
    if (this.state !== 'ready') return;
    try {
      await this.sendRequest('session/close', { sessionId }, 8000);
    } catch {
      // ignore if session already closed
    }
  }

  async sendPrompt(sessionId: string, prompt: AcpPromptBlock[]): Promise<AcpPromptResult> {
    await this.ensureReady();
    let rpcId: number | undefined;
    try {
      // Prompts can run for minutes while agent edits & runs tests -> no short timeout.
      return (await this.sendRequest('session/prompt', { sessionId, prompt }, 0, (id) => {
        rpcId = id;
        this.activePromptRpcBySession.set(sessionId, { rpcId: id });
      })) as AcpPromptResult;
    } finally {
      this.clearActivePromptRpcBySession(sessionId, rpcId);
    }
  }

  cancelTurn(sessionId: string, forceTimeoutMs = 3500): void {
    // 1. Unblock any pending permission or elicitation requests keeping the turn suspended
    for (const [reqId, item] of Array.from(this.pendingPermissions.entries())) {
      if (item.sessionId === sessionId) {
        this.resolvePermission(reqId, null);
      }
    }
    for (const [reqId, item] of Array.from(this.pendingElicitations.entries())) {
      if (item.sessionId === sessionId) {
        this.resolveElicitation(reqId, { action: 'cancel' });
      }
    }

    // 2. Send JSON-RPC session/cancel notification when connected
    if (this.state === 'ready' && this.proc && this.proc.stdin.writable) {
      try {
        this.sendNotification('session/cancel', { sessionId });
      } catch {
        // ignore write race
      }
    }

    // 3. Guarantee prompt settlement even if agy acp hangs or drops session/cancel
    const active = this.activePromptRpcBySession.get(sessionId);
    if (active && !active.cancelTimer) {
      const targetRpcId = active.rpcId;
      active.cancelTimer = setTimeout(() => {
        const cur = this.activePromptRpcBySession.get(sessionId);
        if (!cur || cur.rpcId !== targetRpcId) return;
        this.activePromptRpcBySession.delete(sessionId);
        const pending = this.pending.get(targetRpcId);
        if (pending) {
          if (pending.timer) clearTimeout(pending.timer);
          this.pending.delete(targetRpcId);
          pending.resolve({ stopReason: 'cancelled' });
        }
        void this.closeSession(sessionId);
      }, forceTimeoutMs);
    }
  }

  async setConfigOption(
    sessionId: string,
    configId: string,
    value: string
  ): Promise<{ configOptions?: AcpConfigOption[] }> {
    await this.ensureReady();
    return (await this.sendRequest(
      'session/set_config_option',
      { sessionId, configId, value },
      15000
    )) as { configOptions?: AcpConfigOption[] };
  }

  async setMode(sessionId: string, modeId: string): Promise<void> {
    await this.ensureReady();
    try {
      await this.sendRequest('session/set_mode', { sessionId, modeId }, 10000);
    } catch {
      await this.setConfigOption(sessionId, 'mode', modeId);
    }
  }

  resolvePermission(requestId: string, optionId: string | null): void {
    const item = this.pendingPermissions.get(requestId);
    if (!item) return;
    this.pendingPermissions.delete(requestId);
    if (!this.proc || !this.proc.stdin.writable) return;

    const outcome = optionId
      ? { outcome: 'selected', optionId }
      : { outcome: 'cancelled' };

    this.writeRaw({
      jsonrpc: '2.0',
      id: item.rpcId,
      result: { outcome },
    });
  }

  resolveElicitation(requestId: string, response: AcpElicitationResponse): void {
    const item = this.pendingElicitations.get(requestId);
    if (!item) return;
    this.pendingElicitations.delete(requestId);
    if (!this.proc || !this.proc.stdin.writable) return;

    const result: Record<string, unknown> = { action: response.action };
    if (response.action === 'accept' && response.content !== undefined) {
      result.content = response.content;
    }

    this.writeRaw({
      jsonrpc: '2.0',
      id: item.rpcId,
      result,
    });
  }
}
