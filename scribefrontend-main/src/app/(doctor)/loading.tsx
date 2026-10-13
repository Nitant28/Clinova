export default function DoctorLoading() {
  return (
    <div className="p-6 lg:p-10 max-w-7xl mx-auto space-y-6" aria-busy="true">
      <div className="h-8 w-56 rounded-lg bg-slate-800 animate-pulse" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 rounded-2xl bg-slate-800/80 animate-pulse" />
        ))}
      </div>
      <div className="h-64 rounded-2xl bg-slate-800/60 animate-pulse" />
    </div>
  )
}
