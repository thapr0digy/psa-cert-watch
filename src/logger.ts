type Level = "info" | "warn" | "error" | "debug";

function emit(level: Level, scope: string, msg: string) {
  const ts = new Date().toISOString();
  const line = `${ts} [${level.toUpperCase()}] (${scope}) ${msg}`;
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export function createLogger(scope: string) {
  return {
    info: (msg: string) => emit("info", scope, msg),
    warn: (msg: string) => emit("warn", scope, msg),
    error: (msg: string) => emit("error", scope, msg),
    debug: (msg: string) => {
      if (process.env.DEBUG) emit("debug", scope, msg);
    },
  };
}

export type Logger = ReturnType<typeof createLogger>;
