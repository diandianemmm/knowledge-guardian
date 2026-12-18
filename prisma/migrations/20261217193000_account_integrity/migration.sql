-- P10.2 账户完整性（additive）：
-- 1) 邮箱验证与找回密码的一次性令牌（只存 hash + 过期时间）
-- 2) 可选 TOTP 2FA（加密 secret、恢复码 hash 列表）
-- 3) 两步登录中间会话标记
-- 4) 既有账户视为已验证，避免历史账户被新限制阻断

ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" DATETIME;
ALTER TABLE "User" ADD COLUMN "emailTokenHash" TEXT NOT NULL DEFAULT '';
ALTER TABLE "User" ADD COLUMN "emailTokenExpires" DATETIME;
ALTER TABLE "User" ADD COLUMN "passwordTokenHash" TEXT NOT NULL DEFAULT '';
ALTER TABLE "User" ADD COLUMN "passwordTokenExpires" DATETIME;
ALTER TABLE "User" ADD COLUMN "totpSecret" TEXT NOT NULL DEFAULT '';
ALTER TABLE "User" ADD COLUMN "totpEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "totpRecoveryCodes" TEXT NOT NULL DEFAULT '[]';

ALTER TABLE "Session" ADD COLUMN "twoFactorPending" BOOLEAN NOT NULL DEFAULT false;

UPDATE "User" SET "emailVerifiedAt" = "createdAt" WHERE "emailVerifiedAt" IS NULL;