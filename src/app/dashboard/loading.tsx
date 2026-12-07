// Instant navigation skeleton: shown the moment a dashboard route is requested,
// so moving between tools feels immediate instead of landing on a blank screen
// while the page mounts and fetches. The sidebar/topbar (in the layout) stay put.
export default function DashboardLoading() {
  return (
    <div className="space-y-6 p-6" aria-busy="true" aria-label="Loading">
      {/* header */}
      <div className="space-y-3">
        <div className="skeleton h-8 w-72 rounded-lg" />
        <div className="skeleton h-4 w-96 max-w-full rounded" />
      </div>

      {/* stat row */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton h-24 rounded-2xl" />
        ))}
      </div>

      {/* main split */}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <div className="skeleton h-56 rounded-2xl" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="skeleton h-32 rounded-xl" />
            ))}
          </div>
        </div>
        <div className="space-y-4">
          <div className="skeleton h-40 rounded-2xl" />
          <div className="skeleton h-64 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}
