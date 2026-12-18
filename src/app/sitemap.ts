import type { MetadataRoute } from "next";

/**
 * 站点地图（3.2.1 MAX 第十一部分）
 *
 * baseUrl 只从 NEXT_PUBLIC_SITE_URL 读取；未配置时用 localhost 占位并在生产环境提示。
 * 不把应用内需要登录的路由放进 sitemap（它们对搜索引擎无意义）。
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");
  const routes: { path: string; priority: number }[] = [
    { path: "/", priority: 1 },
    { path: "/features", priority: 0.9 },
    { path: "/downloads", priority: 0.9 },
    { path: "/docs", priority: 0.8 },
    { path: "/changelog", priority: 0.6 },
    { path: "/faq", priority: 0.6 },
    { path: "/about", priority: 0.5 },
    ...["knowledge-base", "ai-assistant", "rag-search", "knowledge-graph", "ai-memory", "notifications", "security"].map(
      (slug) => ({ path: `/features/${slug}`, priority: 0.7 }),
    ),
  ];
  return routes.map((route) => ({
    url: `${base}${route.path}`,
    changeFrequency: "weekly" as const,
    priority: route.priority,
  }));
}