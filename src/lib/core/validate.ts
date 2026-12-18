import { z, type ZodType } from "zod";
import { ApiError, readJson } from "../http";

/**
 * 3.0 · 统一参数校验
 *
 * 用 zod schema 收敛请求体：类型错误、缺字段、越界统一变成 400 + 中文字段提示，
 * 不再靠每个 handler 手写 str()/int() 的重复判断。未声明的字段会被剥离（防参数污染）。
 */

export async function parseJson<S extends ZodType>(
  request: Request,
  schema: S,
  label = "请求体",
): Promise<z.infer<S>> {
  const raw = await readJson<unknown>(request);
  const result = schema.safeParse(raw ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue.path.join(".");
    throw new ApiError(400, path ? `${label}·${path}：${issue.message}` : `${label}：${issue.message}`);
  }
  return result.data as z.infer<S>;
}

export { z };