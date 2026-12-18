import type { MetadataRoute } from "next";

/** 爬虫规则：官网可抓、接口与需要登录的页面不抓；sitemap 指向同源 */
export default function robots(): MetadataRoute.Robots {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/features", "/downloads", "/docs", "/faq", "/changelog", "/about"],
        disallow: ["/api/", "/dashboard", "/knowledge", "/ai", "/graph", "/memories", "/settings", "/audit", "/links", "/taxonomy"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}