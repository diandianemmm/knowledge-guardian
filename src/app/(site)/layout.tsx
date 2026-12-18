import type { Metadata } from "next";
import { SiteShell } from "@/components/site/site-shell";
import { siteConfig } from "@/lib/site-config";
import "./site.css";

export const metadata: Metadata = {
  title: { default: `${siteConfig.name} · ${siteConfig.englishName}`, template: `%s · ${siteConfig.name}` },
  description: siteConfig.description,
  applicationName: siteConfig.englishName,
  keywords: ["个人知识管理", "AI 知识库", "RAG", "知识图谱", "长期记忆", "Knowledge Guardian"],
  openGraph: {
    type: "website",
    siteName: siteConfig.englishName,
    title: `${siteConfig.name} · ${siteConfig.englishName}`,
    description: siteConfig.description,
    images: [{ url: "/screens/dashboard.png", width: 1440, height: 900, alt: "知识管家驾驶舱界面" }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${siteConfig.name} · ${siteConfig.englishName}`,
    description: siteConfig.description,
    images: ["/screens/dashboard.png"],
  },
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <SiteShell>{children}</SiteShell>;
}