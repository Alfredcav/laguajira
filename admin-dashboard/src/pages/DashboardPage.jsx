import { DollarSign, Receipt, Package, AlertTriangle } from 'lucide-react';
import KpiCard from '../components/ui/KpiCard';
import RevenueChart from '../components/charts/RevenueChart';
import SalesPerformanceChart from '../components/charts/SalesPerformanceChart';
import SalesTable from '../components/dashboard/SalesTable';
import RecentActivity from '../components/dashboard/RecentActivity';
import { buildSalesSeries, formatMoney, roundCurrency } from '../utils/format';

export default function DashboardPage({
  period,
  onPeriodChange,
  sales,
  products,
  movements,
  config,
  onNavigate
}) {
  const totalRevenue = sales.reduce((sum, s) => roundCurrency(sum + Number(s.total || 0)), 0);
  const lowOrOutCount = products.filter(
    (p) => p.controlarStock && p.stock <= (p.stockMinimo ?? 5)
  ).length;
  const activeProducts = products.filter((p) => p.activo !== false).length;
  const chartData = buildSalesSeries(sales, period);

  const todayStr = new Date().toISOString().slice(0, 10);
  const todaySales = sales.filter((s) => String(s.fecha || '').slice(0, 10) === todayStr);
  const todayRevenue = todaySales.reduce((sum, s) => roundCurrency(sum + Number(s.total || 0)), 0);

  return (
    <div className="space-y-6">
      {/* Quick banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#0B1221] via-slate-900 to-indigo-950 p-5 text-white shadow-md">
        <div>
          <h2 className="text-base font-bold sm:text-lg">
            Bienvenido a {config?.businessName || 'La Guajira'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-300">
            Ventas de hoy: <strong className="text-white">{todaySales.length}</strong> · Ingresos hoy:{' '}
            <strong className="text-emerald-300">{formatMoney(todayRevenue, config)}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-600/30 transition hover:opacity-95"
        >
          <Receipt className="h-4 w-4" />
          Ver Ventas y Tickets
        </button>
      </div>

      {/* KPI Overview */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Ingresos Totales"
          value={formatMoney(totalRevenue, config)}
          growth={`${sales.length} tickets`}
          positive
          subtitle="acumulado en disco"
          icon={DollarSign}
          accent="purple"
        />
        <KpiCard
          title="Ventas Realizadas"
          value={sales.length.toLocaleString('es-ES')}
          growth={`${todaySales.length} hoy`}
          positive
          subtitle="registros guardados"
          icon={Receipt}
          accent="blue"
        />
        <KpiCard
          title="Artículos en Catálogo"
          value={products.length.toLocaleString('es-ES')}
          growth={`${activeProducts} activos`}
          positive
          subtitle="visibles en Caja"
          icon={Package}
          accent="indigo"
        />
        <KpiCard
          title="Alertas de Stock"
          value={lowOrOutCount.toLocaleString('es-ES')}
          growth={lowOrOutCount === 0 ? 'Todo OK' : 'Revisar'}
          positive={lowOrOutCount === 0}
          subtitle="bajo mínimo o agotados"
          icon={AlertTriangle}
          accent="emerald"
        />
      </section>

      {/* Analytics Section */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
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
      </section>

      {/* Sales Table + Recent Activity */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <SalesTable sales={sales} config={config} pageSize={5} />
        </div>
        <div>
          <RecentActivity
            sales={sales}
            movements={movements}
            products={products}
            config={config}
            onNavigate={onNavigate}
          />
        </div>
      </section>
    </div>
  );
}
