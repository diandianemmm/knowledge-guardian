import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";
import { InputContextMenu } from "@/components/ui/input-context-menu";

export const metadata: Metadata = {
  title: "知识管家 · Knowledge Guardian",
  description: "以个人知识资产为核心的个人知识操作系统：收集、组织、关联、理解、检索与积累。",
  applicationName: "Knowledge Guardian",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#080B12",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <script
          dangerouslySetInnerHTML={{
            __html:
              '(function(){try{var t=localStorage.getItem("kg_theme");if(t==="light")document.documentElement.dataset.theme="light";else if(t==="deep")document.documentElement.dataset.theme="deep";}catch(e){}})();',
          }}
        />
        <ToastProvider>
          {children}
          <InputContextMenu />
        </ToastProvider>
      </body>
    </html>
  );
}