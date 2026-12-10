import { useState } from 'react';
import { formatMoney } from '../../utils/format';

export default function RevenueChart({ data, period, onPeriodChange, config }) {
  const [hoveredIndex, setHoveredIndex] = useState(null);

  const width = 640;
  const height = 240;
  const pad = { top: 20, right: 20, bottom: 32, left: 64 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const rawMax = Math.max(...data.map((d) => d.revenue), 0);
  const maxVal = (rawMax > 0 ? rawMax : 1000) * 1.15;
  const stepX = data.length > 1 ? innerW / (data.length - 1) : innerW;

  const toX = (i) => pad.left + i * stepX;
  const toY = (val) => pad.top + innerH - (val / maxVal) * innerH;

  const revenuePoints = data.map((d, i) => `${toX(i)},${toY(d.revenue)}`).join(' ');
  const areaPath = `M ${toX(0)},${pad.top + innerH} L ${data
    .map((d, i) => `${toX(i)},${toY(d.revenue)}`)
    .join(' L ')} L ${toX(data.length - 1)},${pad.top + innerH} Z`;

  const gridLevels = [0.25, 0.5, 0.75, 1];
  const totalRevenue = data.reduce((sum, d) => sum + d.revenue, 0);

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Ingresos</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Total del período:{' '}
            <span className="font-semibold text-slate-800">{formatMoney(totalRevenue, config)}</span>
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          {[
            { id: 'weekly', label: 'Semanal' },
            { id: 'monthly', label: 'Mensual' }
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onPeriodChange(p.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                period === p.id
                  ? 'bg-white text-violet-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative mt-4">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full overflow-visible">
          <defs>
            <linearGradient id="revFillGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7c3aed" stopOpacity="0.26" />
              <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="revStrokeGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#7c3aed" />
              <stop offset="100%" stopColor="#2563eb" />
            </linearGradient>
          </defs>

          {gridLevels.map((lvl) => {
            const y = pad.top + innerH - lvl * innerH;
            const val = Math.round(maxVal * lvl);
            return (
              <g key={lvl}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray="4 4"
                />
                <text x={pad.left - 8} y={y + 4} textAnchor="end" className="fill-slate-400 text-[11px]">
                  {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
                </text>
              </g>
            );
          })}

          <path d={areaPath} fill="url(#revFillGrad)" />
          <polyline
            fill="none"
            stroke="url(#revStrokeGrad)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={revenuePoints}
          />

          {data.map((d, i) => {
            const x = toX(i);
            const y = toY(d.revenue);
            const isHovered = hoveredIndex === i;
            return (
              <g
                key={d.key}
                onMouseEnter={() => setHoveredIndex(i)}
                onMouseLeave={() => setHoveredIndex(null)}
                className="cursor-pointer"
              >
                <rect x={x - 18} y={pad.top} width="36" height={innerH} fill="transparent" />
                {isHovered && (
                  <line x1={x} y1={pad.top} x2={x} y2={pad.top + innerH} stroke="#c4b5fd" strokeWidth="1.5" />
                )}
                <circle
                  cx={x}
                  cy={y}
                  r={isHovered ? 6 : 3.5}
                  fill="#ffffff"
                  stroke={isHovered ? '#2563eb' : '#7c3aed'}
                  strokeWidth="2.5"
                />
                <text
                  x={x}
                  y={height - 8}
                  textAnchor="middle"
                  className={`text-[11px] font-medium ${isHovered ? 'fill-violet-700 font-bold' : 'fill-slate-400'}`}
                >
                  {d.label}
                </text>
              </g>
            );
          })}
        </svg>

        {hoveredIndex !== null && data[hoveredIndex] && (
          <div className="pointer-events-none absolute right-4 top-2 rounded-xl border border-slate-200 bg-slate-900 px-3 py-2 text-xs text-white shadow-lg">
            <p className="font-semibold text-violet-300">{data[hoveredIndex].label}</p>
            <p className="mt-0.5">Ingresos: {formatMoney(data[hoveredIndex].revenue, config)}</p>
            <p className="text-slate-300">Ventas: {data[hoveredIndex].orders}</p>
          </div>
        )}
      </div>
    </div>
  );
}
