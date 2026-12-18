import { redirect } from "next/navigation";

/** 兼容旧链接（3.2.1 MAX 起官网迁到根级路由），永久重定向到新地址 */
export default function LegacyRedirect() {
  redirect("/downloads");
}
