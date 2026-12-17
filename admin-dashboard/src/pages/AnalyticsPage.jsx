import { DollarSign, Receipt, TrendingUp, PackageCheck } from 'lucide-react';
import RevenueChart from '../components/charts/RevenueChart';
import SalesPerformanceChart from '../components/charts/SalesPerformanceChart';
import KpiCard from '../components/ui/KpiCard';
import { buildSalesSeries, formatMoney, roundCurrency } from '../utils/format';

export default function AnalyticsPage({ period, onPeriodChange, sales, products, config }) {
  const chartData = buildSalesSeries(sales, period);

  const totalRevenue = sales.reduce((sum, s) => roundCurrency(sum + Number(s.total || 0)), 0);
  const avgTicket = sales.length > 0 ? roundCurrency(totalRevenue / sales.length) : 0;

  let totalUnitsSold = 0;
  const prodStats = new Map();
  const prodCategoryById = new Map(products.map((p) => [p.id, p.categoria || 'Sin categoría']));
  const catRevenue = new Map();

  for (const s of sales) {
    for (const item of s.items || []) {
      const qty = Number(item.cantidad || 0);
      const sub = Number(item.subtotal || item.precio * qty || 0);
      totalUnitsSold += qty;

      const prev = prodStats.get(item.producto) || { nombre: item.producto, unidades: 0, ingresos: 0 };
      prev.unidades += qty;
      prev.ingresos = roundCurrency(prev.ingresos + sub);
      prodStats.set(item.producto, prev);

      const cat =
        (item.id && prodCategoryById.get(item.id)) ||
        (item.itemType === 'service'
          ? 'Billar / Servicios'
          : item.itemType === 'elaborated'
            ? 'Elaboración'
            : 'Sin categoría');
      catRevenue.set(cat, roundCurrency((catRevenue.get(cat) || 0) + sub));
    }
  }

  const topProducts = Array.from(prodStats.values())
    .sort((a, b) => b.ingresos - a.ingresos)
    .slice(0, 5);

  const sortedCategories = Array.from(catRevenue.entries()).sort((a, b) => b[1] - a[1]);
  const totalCatRev = sortedCategories.reduce((s, [, v]) => s + v, 0) || 1;

  const inventoryValue = products
    .filter((p) => p.controlarStock)
    .reduce((sum, p) => roundCurrency(sum + Number(p.precio) * Math.max(0, Number(p.stock))), 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Ingresos Acumulados"
          value={formatMoney(totalRevenue, config)}
          growth={`${sales.length} ventas`}
          positive
          subtitle="histórico local"
          icon={DollarSign}
          accent="purple"
        />
        <KpiCard
          title="Ticket Promedio"
          value={formatMoney(avgTicket, config)}
          growth="por venta"
          positive
          subtitle="media por ticket"
          icon={TrendingUp}
          accent="blue"
        />
        <KpiCard
          title="Unidades Vendidas"
          value={totalUnitsSold.toLocaleString('es-ES')}
          growth={`${topProducts.length} top`}
          positive
          subtitle="artículos despachados"
          icon={Receipt}
          accent="indigo"
        />
        <KpiCard
          title="Valor en Inventario"
          value={formatMoney(inventoryValue, config)}
          growth={`${products.length} artículos`}
          positive
          subtitle="mercancía disponible"
          icon={PackageCheck}
          accent="emerald"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <RevenueChart
            data={chartData}
            period={period}
            onPeriodChange={onPeriodChange}
            config={config}
          />
        </div>
        <div>
          <SalesPerformanceChart data={chartData} period={period} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Category Breakdown */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Ingresos por Categoría</h2>
          <p className="text-xs text-slate-500">Distribución según las ventas realizadas</p>

          {sortedCategories.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              Registra ventas en Caja para ver el desglose por categoría.
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              {sortedCategories.map(([cat, rev], idx) => {
                const pct = Math.round((rev / totalCatRev) * 100);
                const colors = [
                  'from-violet-600 to-indigo-600',
                  'from-blue-600 to-cyan-500',
                  'from-indigo-500 to-purple-500',
                  'from-emerald-500 to-teal-500',
                  'from-amber-500 to-orange-500'
                ];
                return (
                  <div key={cat}>
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-slate-700">{cat}</span>
                      <span className="font-semibold text-slate-900">
                        {formatMoney(rev, config)} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full rounded-full bg-gradient-to-r ${colors[idx % colors.length]}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Top Products */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Artículos Más Vendidos</h2>
          <p className="text-xs text-slate-500">Ordenados por ingresos generados</p>

          {topProducts.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              Aún no hay ventas registradas.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100">
              {topProducts.map((p, idx) => (
                <div key={p.nombre} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800">{p.nombre}</p>
                      <p className="text-xs text-slate-400">{p.unidades} unidades vendidas</p>
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-bold text-slate-900">
                    {formatMoney(p.ingresos, config)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
