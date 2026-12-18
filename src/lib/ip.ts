import net from "node:net";

/**
 * 统一的内网 / 保留地址判定，供链接抓取（ssrf.ts）与模型出口（outbound.ts）共用。
 * 覆盖：回环、私网、链路本地、云元数据（169.254.169.254 / 100.64/10）、CGNAT、
 * 文档与基准测试网段、组播与保留段，以及 IPv6 回环、ULA、链路本地、NAT64、文档段。
 */
export function isPrivateAddress(address: string) {
  if (net.isIPv4(address)) {
    const parts = address.split(".").map(Number);
    const [a, b, c] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  const lower = address.toLowerCase();
  if (lower === "::1" || lower === "::") return true;
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
  if (lower.startsWith("fe80") || lower.startsWith("fec0")) return true;
  if (lower.startsWith("2001:db8")) return true;
  if (lower.startsWith("64:ff9b")) return true;
  if (lower.startsWith("::ffff:")) return isPrivateAddress(lower.replace("::ffff:", ""));
  return false;
}

export function stripBrackets(hostname: string) {
  return hostname.replace(/^\[/, "").replace(/\]$/, "").toLowerCase();
}

export function ipFamily(address: string): 4 | 6 {
  return net.isIPv6(address) ? 6 : 4;
}