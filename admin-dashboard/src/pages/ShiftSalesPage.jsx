import { RefreshCw, MonitorSmartphone, Receipt, Wallet, UserCheck, DollarSign } from 'lucide-react';
import KpiCard from '../components/ui/KpiCard';
import SalesTable from '../components/dashboard/SalesTable';
import { formatDateEs, formatMoney, roundCurrency } from '../utils/format';

export default function ShiftSalesPage({
  activeShift,
  sales = [],
  config,
  currentUser,
  onRefresh,
  onGoToTpv,
  theme = 'default'
}) {
  const isSage = theme === 'sage';

  if (!activeShift) {
    return (
      <div
        className={`mx-auto max-w-2xl p-8 text-center ${
          isSage ? 'lg-soft-card' : 'rounded-2xl border border-slate-200 bg-white shadow-sm'
        }`}
      >
        <div
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
            isSage ? 'bg-[var(--lg-sage-soft)] text-[var(--lg-sage-dark)]' : 'bg-violet-50 text-violet-600'
          }`}
        >
          <Receipt className="h-7 w-7" />
        </div>
        <h2 className={`mt-4 text-lg font-bold ${isSage ? 'text-[var(--lg-ink)]' : 'text-slate-900'}`}>
          Sin turno activo
        </h2>
        <p className={`mt-2 text-sm ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-500'}`}>
          No tienes un turno iniciado en este momento. Inicia tu turno en Caja (TPV) para registrar y consultar aquí las ventas generadas durante tu turno actual.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onGoToTpv}
            className={`inline-flex min-h-[46px] items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white shadow-sm ${
              isSage ? 'rounded-[16px] lg-btn-sage' : 'rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-95'
            }`}
          >
            <MonitorSmartphone className="h-4 w-4" />
            Ir a Caja (TPV)
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className={`inline-flex min-h-[46px] items-center gap-2 border bg-white px-4 py-2.5 text-sm font-semibold ${
              isSage
                ? 'rounded-[16px] border-[var(--lg-border)] text-[var(--lg-ink)] hover:bg-[var(--lg-cream)]'
                : 'rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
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
      <div
        className={`flex flex-wrap items-center justify-between gap-4 px-5 py-4 ${
          isSage
            ? 'lg-soft-sage-card'
            : 'rounded-2xl border border-emerald-200 bg-emerald-50/70'
        }`}
      >
        <div>
          <p
            className={`text-xs font-semibold uppercase tracking-wider ${
              isSage ? 'text-[var(--lg-sage-dark)]' : 'text-emerald-700'
            }`}
          >
            Turno en curso
          </p>
          <p className={`mt-0.5 text-sm font-bold ${isSage ? 'text-[var(--lg-ink)]' : 'text-slate-900'}`}>
            {activeShift.nombreCompleto || activeShift.userName || `${currentUser?.nombre || ''} ${currentUser?.apellido || ''}`.trim() || currentUser?.usuario} ({activeShift.rol || activeShift.userRol || currentUser?.rol || 'Cajera'})
          </p>
          <div className={`mt-1 flex flex-wrap items-center gap-2 text-xs ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-600'}`}>
            <span>
              Inicio: {formatDateEs(activeShift.fechaInicio || activeShift.startedAt)} · Fondo inicial:{' '}
              {formatMoney(activeShift.fondoInicial, config)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className={`inline-flex min-h-[42px] items-center gap-2 border bg-white px-4 py-2 text-xs font-semibold shadow-sm ${
              isSage
                ? 'rounded-[14px] border-[var(--lg-border)] text-[var(--lg-petrol)] hover:bg-[var(--lg-cream)]'
                : 'rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Actualizar
          </button>
          <button
            type="button"
            onClick={onGoToTpv}
            className={`inline-flex min-h-[42px] items-center gap-2 px-4 py-2 text-xs font-semibold text-white shadow-sm ${
              isSage ? 'rounded-[14px] lg-btn-petrol' : 'rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-95'
            }`}
          >
            <MonitorSmartphone className="h-3.5 w-3.5" />
            Ir a Caja (TPV)
          </button>
        </div>
      </div>

      {isSage ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              title: 'Cajera en turno',
              value: activeShift.nombreCompleto || activeShift.userName || currentUser?.nombre || 'Cajera',
              sub: 'Turno abierto',
              icon: UserCheck,
              iconBox: 'bg-[var(--lg-petrol)] text-white'
            },
            {
              title: 'Fondo inicial',
              value: formatMoney(activeShift.fondoInicial, config),
              sub: 'Efectivo de apertura',
              icon: Wallet,
              iconBox: 'bg-[var(--lg-sage-soft)] text-[var(--lg-sage-dark)]'
            },
            {
              title: 'Ventas del turno',
              value: String(sales.length),
              sub: `${sales.length} tickets generados`,
              icon: Receipt,
              iconBox: 'bg-[var(--lg-gold-soft)] text-[var(--lg-gold-dark)]'
            },
            {
              title: 'Total vendido',
              value: formatMoney(totalSold, config),
              sub: `Acumulado del turno (${config?.currencySymbol || 'CUP'})`,
              icon: DollarSign,
              iconBox: 'bg-[var(--lg-sage)] text-white'
            }
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.title} className="lg-soft-card p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[var(--lg-muted)]">{card.title}</p>
                  <p className="mt-1 truncate text-xl font-extrabold text-[var(--lg-ink)]">{card.value}</p>
                  <p className="mt-0.5 text-[11px] font-medium text-[var(--lg-muted)]">{card.sub}</p>
                </div>
                <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${card.iconBox}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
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
      )}

      <SalesTable
        sales={sales}
        config={config}
        pageSize={8}
        title="Ventas generadas en este turno"
        theme={theme}
      />
    </div>
  );
}
