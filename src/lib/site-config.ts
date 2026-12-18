import { APP_VERSION } from "@/components/shell/nav-config";

/**
 * 3.2.1 · 站点配置（官网 / 下载中心 / 文档入口的唯一来源）
 *
 * 原则：只读环境变量，一处修改全站生效；没配就是没配——
 * 对应入口渲染「未配置」状态并说明要用哪个变量，绝不填占位链接、不指向不存在的地址。
 */
export type SiteConfig = {
  name: string;
  englishName: string;
  version: string;
  tagline: string;
  description: string;
  webAppUrl: string;
  githubRepoUrl: string;
  githubReleasesUrl: string;
  docsUrl: string;
  license: string;
};

function read(value: string | undefined) {
  return (value ?? "").trim();
}

export const siteConfig: SiteConfig = {
  name: "知识管家",
  englishName: "Knowledge Guardian",
  version: read(process.env.NEXT_PUBLIC_PRODUCT_VERSION) || APP_VERSION,
  tagline: "把散落的知识，变成可检索、可关联、可积累的个人知识操作系统",
  description:
    "知识管家是本地优先的个人知识管理系统：九类知识资产、混合检索、知识图谱、AI 问答与桌面桌宠，数据默认只存在你自己的机器上。",
  webAppUrl: read(process.env.NEXT_PUBLIC_WEB_APP_URL),
  githubRepoUrl: read(process.env.NEXT_PUBLIC_GITHUB_REPO_URL),
  githubReleasesUrl: read(process.env.NEXT_PUBLIC_GITHUB_RELEASES_URL),
  docsUrl: read(process.env.NEXT_PUBLIC_DOCS_URL),
  license: read(process.env.NEXT_PUBLIC_LICENSE),
};

export type SiteLinkKey = "webAppUrl" | "githubRepoUrl" | "githubReleasesUrl" | "docsUrl" | "license";

export function siteLinkState(key: SiteLinkKey): { configured: boolean; url: string; env: string } {
  const envMap: Record<SiteLinkKey, string> = {
    webAppUrl: "NEXT_PUBLIC_WEB_APP_URL",
    githubRepoUrl: "NEXT_PUBLIC_GITHUB_REPO_URL",
    githubReleasesUrl: "NEXT_PUBLIC_GITHUB_RELEASES_URL",
    docsUrl: "NEXT_PUBLIC_DOCS_URL",
    license: "NEXT_PUBLIC_LICENSE",
  };
  const url = siteConfig[key];
  return { configured: Boolean(url), url, env: envMap[key] };
}

export const NAV_LINKS = [
  { href: "/site", label: "首页" },
  { href: "/site/features", label: "功能" },
  { href: "/site/downloads", label: "下载" },
  { href: "/site/docs", label: "文档" },
  { href: "/site/faq", label: "常见问题" },
  { href: "/site/changelog", label: "更新日志" },
] as const;