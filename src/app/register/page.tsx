import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { BrandMark } from "@/components/brand";

export default function RegisterPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <div className="relative z-10 w-full max-w-[440px]">
        <div className="mb-6 flex justify-center">
          <BrandMark size="lg" />
        </div>
        <div className="panel p-6 sm:p-7">
          <h1 className="text-[19px] font-semibold tracking-tight text-[var(--text)]">创建你的知识管家</h1>
          <p className="mt-1 text-[12.5px] text-[var(--text-2)]">
            数据完全属于你：所有知识、链接、记忆都通过用户 ID 隔离存储。
          </p>
          <div className="mt-6">
            <Suspense fallback={<div className="h-80 skeleton" />}>
              <AuthForm mode="register" />
            </Suspense>
          </div>
        </div>
        <p className="mt-4 text-center text-[11.5px] leading-relaxed text-[var(--text-3)]">
          注册即表示你了解：本应用为本地部署的个人工具，AI 能力需自行配置模型后启用。
        </p>
      </div>
    </main>
  );
}