import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

type QueueItem = {
  payload: Record<string, unknown>;
  timeoutMs: number;
  resolve: (value: any) => void;
  reject: (error: Error) => void;
};

type ActiveRequest = QueueItem & {
  id: number;
  timer: NodeJS.Timeout;
};

/**
 * A small persistent Python JSON-lines worker.
 *
 * Loading YOLO/PaddleOCR models on every HTTP request costs several seconds, which makes
 * real-time camera scanning impractical. Keeping one process alive per model lets requests be
 * serialized through stdin/stdout while models stay warm.
 */
export class PythonJsonWorker {
  private readonly label: string;
  private readonly python: string;
  private readonly scriptPath: string;
  private readonly scriptArgs: string[];
  private readonly defaultTimeoutMs: number;
  private child: ChildProcessWithoutNullStreams | null = null;
  private stdoutBuffer = '';
  private stderrTail = '';
  private nextId = 1;
  private queue: QueueItem[] = [];
  private active: ActiveRequest | null = null;
  private closed = false;

  constructor(
    label: string,
    python: string,
    scriptPath: string,
    scriptArgs: string[],
    defaultTimeoutMs: number,
  ) {
    this.label = label;
    this.python = python;
    this.scriptPath = scriptPath;
    this.scriptArgs = scriptArgs;
    this.defaultTimeoutMs = defaultTimeoutMs;
  }

  /** Start the Python process now so its model loads before the first user request. */
  warm(): void {
    if (this.closed) return;
    this.ensureChild();
  }

  run(payload: Record<string, unknown>, timeoutMs = this.defaultTimeoutMs): Promise<any> {
    if (this.closed) {
      return Promise.reject(new Error(`${this.label} worker is closed`));
    }
    return new Promise((resolve, reject) => {
      this.queue.push({ payload, timeoutMs, resolve, reject });
      this.drain();
    });
  }

  close(): void {
    this.closed = true;
    const child = this.child;
    this.child = null;
    if (child) {
      try { child.kill('SIGTERM'); } catch { /* already exited */ }
    }
    const error = new Error(`${this.label} worker was shut down`);
    if (this.active) {
      clearTimeout(this.active.timer);
      this.active.reject(error);
      this.active = null;
    }
    for (const item of this.queue.splice(0)) item.reject(error);
  }

  private drain(): void {
    if (this.closed || this.active || this.queue.length === 0) return;
    const item = this.queue.shift()!;
    const child = this.ensureChild();
    const id = this.nextId++;
    const timer = setTimeout(() => {
      if (this.active?.id !== id) return;
      this.failChild(child, new Error(`${this.label} timed out after ${item.timeoutMs}ms`));
    }, item.timeoutMs);
    this.active = { ...item, id, timer };

    try {
      child.stdin.write(`${JSON.stringify({ id, ...item.payload })}\n`);
    } catch (error) {
      this.failChild(child, error instanceof Error ? error : new Error(`${this.label} write failed`));
    }
  }

  private ensureChild(): ChildProcessWithoutNullStreams {
    if (this.child && this.child.exitCode === null) return this.child;

    const child = spawn(this.python, [this.scriptPath, ...this.scriptArgs], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });

    this.child = child;
    this.stdoutBuffer = '';
    this.stderrTail = '';

    child.stdin.on('error', (error) => {
      this.failChild(child, new Error(`${this.label} stdin error: ${error.message}`));
    });
    child.stdout.on('data', (chunk) => {
      if (this.child !== child) return;
      this.stdoutBuffer += String(chunk ?? '');
      this.consumeStdout(child);
    });
    child.stderr.on('data', (chunk) => {
      if (this.child !== child) return;
      this.stderrTail = (this.stderrTail + String(chunk ?? '')).slice(-4000);
    });
    child.on('error', (error) => {
      this.failChild(child, new Error(`${this.label} process error: ${error.message}`));
    });
    child.on('exit', (code, signal) => {
      if (this.child !== child) return;
      const detail = this.stderrTail.trim().split(/\r?\n/).filter(Boolean).slice(-1)[0] || '';
      this.failChild(
        child,
        new Error(
          `${this.label} worker exited unexpectedly (${signal || `code ${code ?? 'unknown'}`})${detail ? `: ${detail}` : ''}`,
        ),
      );
    });
    return child;
  }

  private consumeStdout(child: ChildProcessWithoutNullStreams): void {
    const lines = this.stdoutBuffer.split(/\r?\n/);
    this.stdoutBuffer = lines.pop() ?? '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      let payload: any;
      try {
        payload = JSON.parse(line);
      } catch {
        // Native libraries occasionally print warnings to stdout; ignore non-JSON lines.
        continue;
      }
      if (!payload || typeof payload !== 'object' || typeof payload.id !== 'number') continue;
      const active = this.active;
      if (!active || active.id !== payload.id) continue;
      clearTimeout(active.timer);
      this.active = null;
      active.resolve(payload);
      if (this.child === child) this.drain();
    }
  }

  private failChild(child: ChildProcessWithoutNullStreams, error: Error): void {
    if (this.child !== child) return;
    this.child = null;
    try { child.kill('SIGKILL'); } catch { /* already exited */ }

    const active = this.active;
    if (active) {
      clearTimeout(active.timer);
      this.active = null;
      active.reject(error);
    }

    // Give the next queued request a fresh worker.
    if (!this.closed && this.queue.length > 0) {
      setImmediate(() => this.drain());
    }
  }
}
