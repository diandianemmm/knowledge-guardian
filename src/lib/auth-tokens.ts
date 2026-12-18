import { promises as fs } from "node:fs";
import path from "node:path";
import { hashToken, randomToken } from "./crypto";
import { logger } from "./core/logger";
import { mailTransportMode, sendMail } from "./mailer";

const TOKEN_TTL_MS = 15 * 60 * 1000;

/**
 * 令牌投递：优先走配置好的 SMTP（`SMTP_URL` + `SMTP_FROM`）；
 * 未配置或发送失败时落到开发模式令牌文件，界面按返回的 mode 明确标注，不伪装成已发邮件。
 */
export const DEV_TOKEN_FILE = path.join(process.cwd(), "storage", "dev", "tokens.log");

export function emailTransportMode(): "dev" | "smtp" | "smtp-misconfigured" {
  const mode = mailTransportMode();
  return mode === "dev-file" ? "dev" : mode;
}

export function maskEmail(email: string) {
  const [name, domain] = String(email || "").split("@");
  if (!domain) return "***";
  return `${name.slice(0, 1)}${"*".repeat(Math.max(2, name.length - 1))}@${domain}`;
}

/** 生成一次性令牌：库里只存 hash，明文只用于投递 */
export function issueOneTimeToken() {
  const token = randomToken(24);
  return { token, hash: hashToken(token), expiresAt: new Date(Date.now() + TOKEN_TTL_MS) };
}

export async function deliverToken(kind: "verify-email" | "reset-password", email: string, token: string) {
  const mode = emailTransportMode();
  const ttlMinutes = Math.round(TOKEN_TTL_MS / 60000);
  const subject = kind === "verify-email" ? "知识管家 · 邮箱验证" : "知识管家 · 重置密码";
  const sent = await sendMail({
    to: email,
    subject,
    text: `你的验证令牌：${token}\n有效期 ${ttlMinutes} 分钟，如非本人操作请忽略本邮件。`,
  });
  if (sent.delivered) {
    logger.info("auth.email.token_sent", { kind, maskedEmail: maskEmail(email), transport: "smtp" });
    return { mode, delivered: true, detail: sent.detail };
  }
  logger.info("auth.email.token_issued", {
    kind,
    maskedEmail: maskEmail(email),
    transport: "dev-file",
    reason: sent.detail,
    ttlMinutes,
  });
  await fs.mkdir(path.dirname(DEV_TOKEN_FILE), { recursive: true });
  await fs.appendFile(
    DEV_TOKEN_FILE,
    JSON.stringify({ kind, email, token, mode, at: new Date().toISOString() }) + "\n",
    "utf8",
  );
}