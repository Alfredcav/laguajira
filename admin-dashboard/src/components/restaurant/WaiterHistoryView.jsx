import { useMemo, useState } from 'react';
import { History, ChefHat, Wine, CheckCircle2, RefreshCw } from 'lucide-react';
import { formatDateEs } from '../../utils/format';

export default function WaiterHistoryView({
  orders = [],
  currentUser,
  onRefresh
}) {
  const [stationFilter, setStationFilter] = useState('all'); // 'all' | 'cocina' | 'bar'
  const [onlyMine, setOnlyMine] = useState(false);

  const deliveredOrders = useMemo(() => {
    return (Array.isArray(orders) ? orders : [])
      .filter((o) => Boolean(o.entregadoMesera))
      .filter((o) => {
        if (onlyMine && o.enviadoPorId && o.enviadoPorId !== currentUser?.id) return false;
        if (stationFilter !== 'all') {
          const dest = o.destinoKds === 'bar' ? 'bar' : 'cocina';
          if (dest !== stationFilter) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          new Date(b.entregadoMeseraEn || b.entregadoEn || b.enviadoEn || 0).getTime() -
          new Date(a.entregadoMeseraEn || a.entregadoEn || a.enviadoEn || 0).getTime()
      );
  }, [orders, stationFilter, onlyMine, currentUser?.id]);

  const cocinaCount = deliveredOrders.filter((o) => o.destinoKds !== 'bar').length;
  const barCount = deliveredOrders.filter((o) => o.destinoKds === 'bar').length;

  return (
    <div className="space-y-5">
      <div className="lg-soft-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[var(--lg-ink)]">
              Historial de servicio
            </h1>
            <p className="text-xs text-[var(--lg-muted)]">
              Comandas completadas y entregadas durante la jornada reciente.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyMine((v) => !v)}
              className={`min-h-[46px] touch-manipulation rounded-[16px] px-4 py-2 text-xs font-extrabold transition ${
                onlyMine
                  ? 'lg-btn-petrol'
                  : 'border border-[var(--lg-border)] bg-[var(--lg-cream)] text-[var(--lg-ink)]'
              }`}
            >
              {onlyMine ? 'Solo mis entregas' : 'Todas las entregas'}
            </button>
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex min-h-[46px] touch-manipulation items-center gap-2 rounded-[16px] border border-[var(--lg-border)] bg-[var(--lg-cream)] px-4 py-2 text-xs font-extrabold text-[var(--lg-petrol)]"
            >
              <RefreshCw className="h-4 w-4" />
              Actualizar
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3">
          <div className="rounded-[16px] bg-[var(--lg-sage-soft)] p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--lg-sage-dark)]">
              Total entregadas
            </p>
            <p className="mt-0.5 text-2xl font-extrabold text-[var(--lg-ink)]">
              {deliveredOrders.length}
            </p>
          </div>
          <div className="rounded-[16px] bg-[var(--lg-cream)] p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--lg-muted)]">
              Cocina
            </p>
            <p className="mt-0.5 text-2xl font-extrabold text-[var(--lg-petrol)]">
              {cocinaCount}
            </p>
          </div>
          <div className="rounded-[16px] bg-[var(--lg-petrol-soft)] p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--lg-petrol)]">
              Bar
            </p>
            <p className="mt-0.5 text-2xl font-extrabold text-[var(--lg-petrol)]">
              {barCount}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {[
            { id: 'all', label: 'Todas las áreas' },
            { id: 'cocina', label: 'Cocina' },
            { id: 'bar', label: 'Bar' }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStationFilter(f.id)}
              className={`min-h-[44px] touch-manipulation rounded-[14px] px-4 py-2 text-xs font-extrabold transition ${
                stationFilter === f.id
                  ? 'lg-btn-sage'
                  : 'bg-[var(--lg-cream)] text-[var(--lg-muted)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {deliveredOrders.length === 0 ? (
        <div className="lg-soft-card p-12 text-center">
          <History className="mx-auto h-11 w-11 text-[var(--lg-sage)]" />
          <h3 className="mt-3 text-base font-extrabold text-[var(--lg-ink)]">
            Aún no hay entregas registradas en esta vista
          </h3>
          <p className="mt-1 text-sm text-[var(--lg-muted)]">
            Cuando Cocina o Bar marquen comandas como entregadas aparecerán en el historial.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {deliveredOrders.map((ord) => {
            const isBar = ord.destinoKds === 'bar';
            return (
              <div key={ord.id} className="lg-soft-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--lg-sage-soft)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--lg-petrol)]">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--lg-sage)]" />
                        Entregado
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--lg-petrol-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--lg-petrol)]">
                        {isBar ? <Wine className="h-3 w-3" /> : <ChefHat className="h-3 w-3" />}
                        {isBar ? 'Bar' : 'Cocina'}
                      </span>
                    </div>
                    <h3 className="mt-2 truncate text-base font-extrabold text-[var(--lg-ink)]">
                      {ord.mesaNombre}
                    </h3>
                    <p className="text-xs text-[var(--lg-muted)]">
                      {ord.numeroComanda} · {ord.enviadoPor || 'Servicio'}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-[var(--lg-muted)]">
                    {formatDateEs(ord.entregadoEn || ord.enviadoEn)}
                  </span>
                </div>

                <ul className="space-y-1.5 rounded-[16px] bg-[var(--lg-cream)] p-3 text-xs">
                  {(ord.items || []).map((it) => (
                    <li key={it.id} className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--lg-ink)]">
                        {it.cantidad}× {it.productoNombre}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
