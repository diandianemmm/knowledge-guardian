/**
 * 3.0 · 统一日志
 *
 * 输出单行 JSON，便于容器收集与 grep；错误附加 stack 首行，不打印请求体（可能含敏感内容）。
 */

type Level = "info" | "warn" | "error";

export type LogFields = Record<string, unknown>;

function emit(level: Level, event: string, fields: LogFields = {}) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...fields,
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (event: string, fields?: LogFields) => emit("info", event, fields),
  warn: (event: string, fields?: LogFields) => emit("warn", event, fields),
  error: (event: string, fields?: LogFields) => emit("error", event, fields),
};

export function errorFields(error: unknown): LogFields {
  if (error instanceof Error) {
    return {
      error: error.message,
      name: error.name,
      stack: (error.stack || "").split("\n").slice(0, 3).join(" | "),
    };
  }
  return { error: String(error) };
}