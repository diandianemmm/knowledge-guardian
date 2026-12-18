import nodemailer from "nodemailer";
import { logger } from "./core/logger";

/**
 * 3.2.1 · 邮件投递适配层
 *
 * 边界（如实）：
 * - 只有配置 `SMTP_URL`（如 smtp://user:pass@smtp.example.com:587）时才真正发信；
 *   未配置时返回 delivered=false、mode=dev-file，由调用方落开发模式令牌文件并在界面标注「开发模式」；
 * - 配了 `SMTP_URL` 但缺 `SMTP_FROM` 视为配置不完整（mode=smtp-misconfigured），不猜测发件人；
 * - 发信失败不吞掉：返回错误摘要给调用方与日志，界面可据此提示，不伪装成已发送。
 */

export type MailTransportMode = "smtp" | "dev-file" | "smtp-misconfigured";

export type MailResult = {
  delivered: boolean;
  mode: MailTransportMode;
  detail: string;
};

export function mailTransportMode(): MailTransportMode {
  if (!process.env.SMTP_URL) return "dev-file";
  if (!process.env.SMTP_FROM) return "smtp-misconfigured";
  return "smtp";
}

export async function sendMail(input: { to: string; subject: string; text: string }): Promise<MailResult> {
  const mode = mailTransportMode();
  if (mode !== "smtp") {
    return {
      delivered: false,
      mode,
      detail: mode === "dev-file" ? "未配置 SMTP_URL，走开发模式令牌文件" : "已配置 SMTP_URL 但缺少 SMTP_FROM",
    };
  }

  try {
    const transport = nodemailer.createTransport(process.env.SMTP_URL as string);
    const info = await transport.sendMail({
      from: process.env.SMTP_FROM as string,
      to: input.to,
      subject: input.subject,
      text: input.text,
    });
    return { delivered: true, mode, detail: String(info.messageId || "sent") };
  } catch (error) {
    const detail = (error as Error).message.slice(0, 300);
    logger.warn("mail.send.failed", { message: detail });
    return { delivered: false, mode, detail };
  }
}