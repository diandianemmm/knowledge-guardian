import { describe, expect, it } from "vitest";
import { ipFamily, isPrivateAddress, stripBrackets } from "@/lib/ip";
import { assertPublicUrl } from "@/lib/ssrf";

describe("isPrivateAddress（SSRF 判定）", () => {
  const privates = [
    "0.0.0.0",
    "10.0.0.1",
    "10.255.255.255",
    "127.0.0.1",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "198.18.0.1",
    "198.51.100.7",
    "203.0.113.9",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fd00::1",
    "fc00::1",
    "fe80::1",
    "2001:db8::1",
    "64:ff9b::1",
    "::ffff:10.0.0.1",
  ];
  it.each(privates)("%s 判定为内网/保留地址", (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  const publics = ["8.8.8.8", "1.1.1.1", "172.32.0.1", "192.169.0.1", "11.0.0.1", "2001:4860:4860::8888"];
  it.each(publics)("%s 判定为公网地址", (address) => {
    expect(isPrivateAddress(address)).toBe(false);
  });

  it("stripBrackets 去掉 IPv6 方括号并转小写", () => {
    expect(stripBrackets("[::1]")).toBe("::1");
    expect(stripBrackets("Example.COM")).toBe("example.com");
  });

  it("ipFamily 区分 v4 / v6", () => {
    expect(ipFamily("1.2.3.4")).toBe(4);
    expect(ipFamily("::1")).toBe(6);
  });
});

describe("assertPublicUrl（保存阶段快速校验）", () => {
  it("拒绝非 http/https 协议", async () => {
    await expect(assertPublicUrl("ftp://example.com/x")).rejects.toThrow(/仅支持 http \/ https/);
  });

  it("拒绝格式错误的 URL", async () => {
    await expect(assertPublicUrl("not a url")).rejects.toThrow(/URL 格式不正确/);
  });

  it("拒绝 localhost 与各类内网域名后缀", async () => {
    await expect(assertPublicUrl("http://localhost:3000/x")).rejects.toThrow(/本机或内网/);
    await expect(assertPublicUrl("http://app.localhost/")).rejects.toThrow(/本机或内网/);
    await expect(assertPublicUrl("http://db.local/")).rejects.toThrow(/本机或内网/);
    await expect(assertPublicUrl("http://svc.internal/")).rejects.toThrow(/本机或内网/);
  });

  it("拒绝内网/保留 IP 字面量（含云元数据地址与 IPv6 回环）", async () => {
    await expect(assertPublicUrl("http://127.0.0.1/")).rejects.toThrow(/内网 IP/);
    await expect(assertPublicUrl("http://169.254.169.254/latest/meta-data")).rejects.toThrow(/内网 IP/);
    await expect(assertPublicUrl("http://10.0.0.5/")).rejects.toThrow(/内网 IP/);
    await expect(assertPublicUrl("http://[::1]/")).rejects.toThrow(/内网 IP/);
  });

  it("公网 IP 字面量通过（不做 DNS 查询）", async () => {
    const url = await assertPublicUrl("http://8.8.8.8/path");
    expect(url.hostname).toBe("8.8.8.8");
  });
});