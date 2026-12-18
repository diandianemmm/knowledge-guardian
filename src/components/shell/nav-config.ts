import {
  BookOpen,
  Brain,
  Home,
  Layers,
  Link2,
  Network,
  Settings,
  Shield,
  Sparkles,
  Bot,
} from "@/components/icons";

export const APP_VERSION = "3.2.1";

export type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  desc: string;
  match?: "exact";
};

export type NavGroup = { title: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    title: "工作空间",
    items: [
      { href: "/dashboard", label: "智能驾驶舱", icon: Home, desc: "知识资产、系统状态与最近活动" },
      { href: "/knowledge", label: "知识库", icon: BookOpen, desc: "九类知识资产的创建与编辑" },
      { href: "/memories", label: "记忆中心", icon: Brain, desc: "长期记忆的管理与组织" },
      { href: "/links", label: "链接收藏", icon: Link2, desc: "服务端抓取的网页知识收集" },
      { href: "/graph", label: "知识图谱", icon: Network, desc: "由真实关联生成的知识网络" },
    ],
  },
  {
    title: "知识组织",
    items: [{ href: "/taxonomy", label: "分类与标签", icon: Layers, desc: "知识的唯一归属与横向维度" }],
  },
  {
    title: "AI 智能中心",
    items: [
      { href: "/ai", label: "AI 助手", icon: Sparkles, desc: "基于知识库的检索增强问答" },
      { href: "/ai/models", label: "模型管理", icon: Bot, desc: "多服务商模型、密钥与连接状态" },
    ],
  },
  {
    title: "系统管理",
    items: [
      { href: "/audit", label: "审计中心", icon: Shield, desc: "只读的操作与登录记录" },
      { href: "/settings", label: "系统设置", icon: Settings, desc: "账户、偏好、数据与安全" },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);

export function findNav(pathname: string) {
  const exact = ALL_NAV_ITEMS.find((item) => item.href === pathname);
  if (exact) return exact;
  return [...ALL_NAV_ITEMS]
    .sort((a, b) => b.href.length - a.href.length)
    .find((item) => pathname.startsWith(`${item.href}/`));
}