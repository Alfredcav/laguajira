import { TrendingUp, TrendingDown } from 'lucide-react';

export default function KpiCard({ title, value, growth, positive = true, icon: Icon, accent = 'purple', subtitle }) {
  const accentMap = {
    purple: 'from-violet-600 to-indigo-600 shadow-violet-500/20',
    blue: 'from-blue-600 to-cyan-500 shadow-blue-500/20',
    indigo: 'from-indigo-600 to-purple-600 shadow-indigo-500/20',
    emerald: 'from-emerald-600 to-teal-500 shadow-emerald-500/20'
  };

  return (
    <div className="group rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{value}</p>
        </div>
        {Icon && (
          <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg transition-transform duration-200 group-hover:scale-105 ${accentMap[accent] || accentMap.purple}`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center gap-2 text-xs">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
            positive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
          }`}
        >
          {positive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
          {growth}
        </span>
        <span className="text-slate-400">{subtitle || 'vs. last period'}</span>
      </div>
    </div>
  );
}
