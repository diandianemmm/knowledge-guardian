import { describe, expect, it } from "vitest";
import crypto from "node:crypto";
import {
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  otpauthUri,
  totpCode,
  verifyTotp,
} from "@/lib/totp";

/**
 * RFC 6238 官方测试向量（SHA1，密钥 "12345678901234567890"，6 位）
 * 参考：https://datatracker.ietf.org/doc/html/rfc6238#appendix-B
 */
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("base32", () => {
  it("编码与 RFC 4648 一致（无填充）", () => {
    expect(base32Encode(Buffer.from("12345678901234567890"))).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  });

  it("解码后可往返", () => {
    const decoded = base32Decode(base32Encode(Buffer.from("hello")));
    expect(decoded.toString("utf8")).toBe("hello");
  });
});

describe("totpCode（RFC 6238 向量）", () => {
  const vectors: [number, string][] = [
    [59, "287082"],
    [1_111_111_109, "081804"],
    [1_111_111_111, "050471"],
    [1_234_567_890, "005924"],
    [2_000_000_000, "279037"],
    [20_000_000_000, "353130"],
  ];

  it.each(vectors)("T=%i 秒得到 %s", (seconds, expected) => {
    expect(totpCode(RFC_SECRET, seconds * 1000)).toBe(expected);
  });

  it("输出恒为 6 位数字", () => {
    const code = totpCode(generateTotpSecret(), Date.now());
    expect(code).toMatch(/^\d{6}$/);
  });
});

describe("verifyTotp（±1 窗口）", () => {
  const secret = generateTotpSecret();

  it("当前时间码通过", () => {
    expect(verifyTotp(secret, totpCode(secret, Date.now()))).toBe(true);
  });

  it("错误码拒绝", () => {
    expect(verifyTotp(secret, "000000")).toBe(false);
    const correct = totpCode(secret, Date.now());
    const wrong = String((Number(correct) + 1) % 1_000_000).padStart(6, "0");
    expect(verifyTotp(secret, wrong)).toBe(false);
  });

  it("窗口内上一/下一周期通过，超出窗口拒绝", () => {
    const now = Date.now();
    expect(verifyTotp(secret, totpCode(secret, now - 30_000), 1)).toBe(true);
    expect(verifyTotp(secret, totpCode(secret, now + 30_000), 1)).toBe(true);
    expect(verifyTotp(secret, totpCode(secret, now - 150_000), 1)).toBe(false);
  });

  it("非 6 位输入拒绝", () => {
    expect(verifyTotp(secret, "12345")).toBe(false);
    expect(verifyTotp(secret, "")).toBe(false);
  });
});

describe("恢复码与 otpauth", () => {
  it("生成 10 个互不相同的恢复码", () => {
    const codes = generateRecoveryCodes(10);
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
  });

  it("恢复码哈希稳定且不可逆（去分隔符 + 大写后 SHA-256）", () => {
    expect(hashRecoveryCode("ABCD-EFGH")).toBe(hashRecoveryCode("ABCD-EFGH"));
    expect(hashRecoveryCode("ABCD-EFGH")).toMatch(/^[a-f0-9]{64}$/);
    // 实现会去掉分隔符并统一大写，便于用户任意格式输入
    expect(hashRecoveryCode("ABCD-EFGH")).toBe(
      crypto.createHash("sha256").update("ABCDEFGH").digest("hex"),
    );
    expect(hashRecoveryCode("abcd efgh")).toBe(hashRecoveryCode("ABCD-EFGH"));
  });

  it("otpauth URI 含 issuer/account/secret 与 TOTP 参数", () => {
    const secret = generateTotpSecret();
    const uri = otpauthUri(secret, "user@example.com");
    expect(uri.startsWith("otpauth://totp/")).toBe(true);
    expect(uri).toContain("secret=");
    expect(uri).toContain("issuer=Knowledge%20Guardian");
    expect(uri).toContain("user%40example.com");
  });
});