import {
  Bell,
  BookOpen,
  Brain,
  Network,
  Search,
  Shield,
  Sparkles,
} from "@/components/icons";

/** 图标注册表：数据里只存名字，避免数据文件直接依赖组件实现 */
const MAP = {
  book: BookOpen,
  sparkles: Sparkles,
  search: Search,
  network: Network,
  brain: Brain,
  bell: Bell,
  shield: Shield,
} as const;

export type FeatureIconName = keyof typeof MAP;

export function FeatureIcon({ name, size = 18, className }: { name: FeatureIconName; size?: number; className?: string }) {
  const Icon = MAP[name] ?? Sparkles;
  return <Icon size={size} className={className} />;
}