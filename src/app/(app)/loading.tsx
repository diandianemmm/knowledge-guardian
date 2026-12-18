/**
 * 应用级骨架：所有未单独提供 loading.tsx 的路由共用。
 * 覆盖列表与图表两类骨架，避免切换页面时白屏或跳动。
 */
export default function AppLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="页面加载中">
      <div className="space-y-2">
        <div className="skeleton h-3 w-20" />
        <div className="skeleton h-7 w-56" />
        <div className="skeleton h-3 w-72" />
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="panel p-4">
            <div className="skeleton h-3 w-16" />
            <div className="skeleton mt-3 h-6 w-20" />
          </div>
        ))}
      </div>

      <div className="panel p-4">
        <div className="flex items-center justify-between">
          <div className="skeleton h-4 w-24" />
          <div className="skeleton h-8 w-28" />
        </div>
        <div className="mt-4 space-y-2.5">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="flex items-center gap-3">
              <div className="skeleton h-8 w-8 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="skeleton h-3 w-2/3" />
                <div className="skeleton h-2.5 w-1/3" />
              </div>
              <div className="skeleton h-6 w-16 shrink-0" />
            </div>
          ))}
        </div>
      </div>

      <div className="panel p-5">
        <div className="skeleton h-4 w-28" />
        <div className="skeleton mt-4 h-[180px] w-full" />
      </div>
    </div>
  );
}