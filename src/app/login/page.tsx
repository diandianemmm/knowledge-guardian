import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { BrandMark } from "@/components/brand";

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <div className="relative z-10 grid w-full max-w-5xl items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="hidden lg:block">
          <BrandMark size="lg" />
          <h1 className="mt-7 text-[34px] font-semibold leading-[1.25] tracking-tight text-[var(--text)]">
            让信息变成知识
            <br />
            让知识成为你的
            <span className="text-[var(--accent)]">
              长期资产
            </span>
          </h1>
          <p className="mt-4 max-w-md text-[13.5px] leading-relaxed text-[var(--text-2)]">
            收集网页与文档，组织分类与标签，建立知识与记忆之间的关联，再用你自己的 AI 模型检索它们。
            所有内容保存在你自己的数据库中。
          </p>
          <ul className="mt-7 space-y-2.5 text-[12.5px] text-[var(--text-2)]">
            {[
              "知识库 / 链接 / 记忆库一体管理，全部真实落库",
              "AI 模型自带密钥，服务端 AES-256-GCM 加密",
              "问答带来源引用，检索不到就明说，不编造答案",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#22C55E]" />
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto w-full max-w-[420px]">
          <div className="mb-6 lg:hidden">
            <BrandMark />
          </div>
          <div className="panel p-6 sm:p-7">
            <h2 className="text-[19px] font-semibold tracking-tight text-[var(--text)]">登录知识管家</h2>
            <p className="mt-1 text-[12.5px] text-[var(--text-2)]">使用你的邮箱与密码继续</p>
            <div className="mt-6">
              <Suspense fallback={<div className="h-64 skeleton" />}>
                <AuthForm mode="login" />
              </Suspense>
            </div>
          </div>
          <p className="mt-4 text-center text-[11.5px] text-[var(--text-3)]">
            本产品不采集第三方数据；登录会话保存在 HttpOnly Cookie 中。
          </p>
        </section>
      </div>
    </main>
  );
}