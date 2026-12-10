import { RefreshCw, MonitorSmartphone, Receipt, Wallet, UserCheck, DollarSign } from 'lucide-react';
import KpiCard from '../components/ui/KpiCard';
import SalesTable from '../components/dashboard/SalesTable';
import ShiftElapsedClock from '../components/ui/ShiftElapsedClock';
import { formatDateEs, formatMoney, roundCurrency } from '../utils/format';

export default function ShiftSalesPage({
  activeShift,
  sales = [],
  config,
  currentUser,
  onRefresh,
  onGoToTpv
}) {
  if (!activeShift) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
          <Receipt className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900">Sin turno activo</h2>
        <p className="mt-2 text-sm text-slate-500">
          No tienes un turno iniciado en este momento. Inicia tu turno en Caja (TPV) para registrar y consultar aquí las ventas generadas durante tu turno actual.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onGoToTpv}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95"
          >
            <MonitorSmartphone className="h-4 w-4" />
            Ir a Caja (TPV)
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </button>
        </div>
      </div>
    );
  }

  const totalSold = roundCurrency(
    sales.reduce((acc, sale) => acc + Number(sale.total || 0), 0)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Turno en curso
          </p>
          <p className="mt-0.5 text-sm font-bold text-slate-900">
            {activeShift.nombreCompleto || activeShift.userName || `${currentUser?.nombre || ''} ${currentUser?.apellido || ''}`.trim() || currentUser?.usuario} ({activeShift.rol || activeShift.userRol || currentUser?.rol || 'Cajera'})
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span>
              Inicio: {formatDateEs(activeShift.fechaInicio || activeShift.startedAt)} · Fondo inicial:{' '}
              {formatMoney(activeShift.fondoInicial, config)}
            </span>
            <ShiftElapsedClock startedAt={activeShift.fechaInicio || activeShift.startedAt} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Actualizar
          </button>
          <button
            type="button"
            onClick={onGoToTpv}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95"
          >
            <MonitorSmartphone className="h-3.5 w-3.5" />
            Ir a Caja (TPV)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Cajera en turno"
          value={activeShift.nombreCompleto || activeShift.userName || currentUser?.nombre || 'Cajera'}
          growth={activeShift.rol || activeShift.userRol || 'Cajera'}
          subtitle="Turno abierto"
          icon={UserCheck}
          accent="indigo"
        />
        <KpiCard
          title="Fondo inicial"
          value={formatMoney(activeShift.fondoInicial, config)}
          growth="Caja"
          subtitle="Efectivo de apertura"
          icon={Wallet}
          accent="blue"
        />
        <KpiCard
          title="Ventas del turno"
          value={String(sales.length)}
          growth={`${sales.length} tickets`}
          subtitle="Generadas en este turno"
          icon={Receipt}
          accent="purple"
        />
        <KpiCard
          title="Total vendido"
          value={formatMoney(totalSold, config)}
          growth={config?.currencySymbol || 'CUP'}
          subtitle="Acumulado del turno"
          icon={DollarSign}
          accent="emerald"
        />
      </div>

      <SalesTable
        sales={sales}
        config={config}
        pageSize={8}
        title="Ventas generadas en este turno"
      />
    </div>
  );
}
