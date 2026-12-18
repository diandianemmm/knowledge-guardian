import { notFound } from "next/navigation";

// 运行时读取查询参数，避免被静态化
export const dynamic = "force-dynamic";

/**
 * P10.0 证据补洞专用：仅在带 ?boom=1 时抛错，用于验证应用级 error.tsx。
 * 默认访问（无 boom 参数）返回 404；该路由只用于证据脚本，无业务副作用。
 */
export default async function FaultPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const boom = params.boom;
  if (boom !== "1") notFound();
  throw new Error("P10.0 故障注入：验证应用级错误边界");
}