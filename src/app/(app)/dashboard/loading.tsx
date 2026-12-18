export default function DashboardLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="驾驶舱加载中">
      <div className="space-y-2">
        <div className="skeleton h-3 w-24" />
        <div className="skeleton h-7 w-64" />
        <div className="skeleton h-3 w-80" />
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="panel p-4">
            <div className="skeleton h-3 w-16" />
            <div className="skeleton mt-3 h-7 w-20" />
            <div className="skeleton mt-2 h-3 w-28" />
            <div className="skeleton mt-3 h-8 w-full" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.45fr_1fr]">
        <div className="panel p-5">
          <div className="skeleton h-4 w-24" />
          <div className="skeleton mt-4 h-[210px] w-full" />
        </div>
        <div className="panel space-y-2 p-5">
          <div className="skeleton h-4 w-28" />
          <div className="skeleton h-10 w-full" />
          <div className="skeleton h-10 w-full" />
          <div className="skeleton h-12 w-full" />
          <div className="skeleton h-12 w-full" />
        </div>
      </div>
    </div>
  );
}