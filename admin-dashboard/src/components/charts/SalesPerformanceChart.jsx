import { useState } from 'react';

export default function SalesPerformanceChart({ data, period }) {
  const [hovered, setHovered] = useState(null);
  const rawMax = Math.max(...data.map((d) => d.orders), 0);
  const maxOrders = (rawMax > 0 ? rawMax : 5) * 1.15;
  const totalOrders = data.reduce((sum, d) => sum + d.orders, 0);

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Rendimiento de Ventas</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Tickets ({period === 'weekly' ? '7 días' : '12 meses'}):{' '}
            <span className="font-semibold text-slate-800">{totalOrders}</span>
          </p>
        </div>
        <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
          En vivo
        </span>
      </div>

      <div className="relative mt-6 flex h-48 items-end gap-2 border-b border-slate-100 pb-2 pt-6">
        {data.map((item, idx) => {
          const pct = item.orders === 0 ? 4 : Math.max(10, Math.round((item.orders / maxOrders) * 100));
          const isHovered = hovered === idx;
          return (
            <div
              key={item.key}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className="group relative flex h-full flex-1 flex-col items-center justify-end gap-2"
            >
              {isHovered && (
                <div className="absolute -top-7 z-10 whitespace-nowrap rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white shadow-md">
                  {item.orders} {item.orders === 1 ? 'venta' : 'ventas'}
                </div>
              )}
              <div className="flex h-full w-full items-end justify-center">
                <div
                  style={{ height: `${pct}%` }}
                  className={`w-full max-w-[26px] rounded-t-lg transition-all duration-300 ${
                    item.orders === 0
                      ? 'bg-slate-200'
                      : isHovered
                        ? 'bg-gradient-to-t from-blue-600 to-violet-500 shadow-md shadow-violet-500/25'
                        : 'bg-gradient-to-t from-blue-500/85 to-indigo-500/85'
                  }`}
                />
              </div>
              <span className={`text-[11px] font-medium ${isHovered ? 'text-violet-700 font-bold' : 'text-slate-400'}`}>
                {item.label}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
        <span>Máximo: {rawMax} ventas</span>
        <span>Promedio: {(totalOrders / Math.max(1, data.length)).toFixed(1)}</span>
      </div>
    </div>
  );
}
