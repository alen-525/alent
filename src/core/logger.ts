export type LogLevel = "debug" | "info" | "warn" | "error";

export interface Logger {
  debug(message: string): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
  write(text: string): void;
}

export interface LoggerOptions {
  level?: LogLevel;
  env?: NodeJS.ProcessEnv;
}

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export function createLogger(options: LoggerOptions = {}): Logger {
  const env = options.env ?? process.env;
  const level = options.level ?? parseLevel(env.ALENT_LOG_LEVEL);
  const threshold = LEVEL_ORDER[level];

  return {
    debug: (message) => emit("debug", message, threshold),
    info: (message) => emit("info", message, threshold),
    warn: (message) => emit("warn", message, threshold),
    error: (message) => emit("error", message, threshold),
    // 交互式界面的原始输出：不追加换行，也不受日志级别过滤。
    write: (text) => {
      process.stdout.write(text);
    },
  };
}

function emit(level: LogLevel, message: string, threshold: number): void {
  if (LEVEL_ORDER[level] < threshold) {
    return;
  }

  const stream =
    level === "warn" || level === "error" ? process.stderr : process.stdout;
  stream.write(`${message}\n`);
}

function parseLevel(raw: string | undefined): LogLevel {
  const normalized = raw?.trim().toLowerCase();
  if (
    normalized === "debug" ||
    normalized === "info" ||
    normalized === "warn" ||
    normalized === "error"
  ) {
    return normalized;
  }
  return "info";
}
