// Tiny console logger that satisfies the subset of the FastifyBaseLogger
// surface our ingest jobs actually use. Lets us run jobs from one-shot scripts
// without pulling Fastify.

export interface MiniLogger {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
  debug(obj: unknown, msg?: string): void;
  fatal(obj: unknown, msg?: string): void;
  trace(obj: unknown, msg?: string): void;
  child(_bindings: object): MiniLogger;
  level: string;
}

function emit(level: string, a: unknown, b?: string) {
  const ts = new Date().toISOString();
  if (typeof a === 'string') {
    console.log(`[${ts}] ${level} ${a}`);
  } else {
    console.log(`[${ts}] ${level}`, JSON.stringify(a), b ?? '');
  }
}

export function createLogger(): MiniLogger {
  const self: MiniLogger = {
    level: 'info',
    info: (a, b) => emit('INFO ', a, b),
    warn: (a, b) => emit('WARN ', a, b),
    error: (a, b) => emit('ERROR', a, b),
    debug: () => undefined,
    fatal: (a, b) => emit('FATAL', a, b),
    trace: () => undefined,
    child: () => self,
  };
  return self;
}
