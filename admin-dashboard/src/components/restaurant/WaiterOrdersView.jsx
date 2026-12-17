import { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  ChefHat,
  Wine,
  BellRing,
  CheckCircle2,
  Flame,
  ArrowRight,
  RefreshCw,
  Truck
} from 'lucide-react';
import { apiFetch } from '../../utils/api';

const TRACKING_META = {
  pendiente: {
    label: 'Pendiente',
    cardBg: 'bg-[var(--lg-gold-soft)] border-[var(--lg-gold)]',
    badgeCls: 'bg-[var(--lg-gold)] text-[var(--lg-ink)]',
    icon: Clock
  },
  en_preparacion: {
    label: 'En preparación',
    cardBg: 'bg-[var(--lg-petrol-soft)] border-[var(--lg-petrol)]/35',
    badgeCls: 'bg-[var(--lg-petrol)] text-white',
    icon: Flame
  },
  listo: {
    label: 'Listo · Por entregar',
    cardBg: 'bg-[var(--lg-sage-soft)] border-[var(--lg-sage)] ring-2 ring-[var(--lg-sage)]/25',
    badgeCls: 'bg-[var(--lg-sage)] text-white',
    icon: BellRing
  },
  despachado: {
    label: 'Despachado · Por entregar',
    cardBg: 'bg-[var(--lg-sage-soft)] border-[var(--lg-sage)] ring-2 ring-[var(--lg-sage)]/25',
    badgeCls: 'bg-[var(--lg-sage)] text-white',
    icon: BellRing
  },
  entregado: {
    label: 'Entregado',
    cardBg: 'bg-[var(--lg-white)] border-[var(--lg-border)]',
    badgeCls: 'bg-[var(--lg-petrol-soft)] text-[var(--lg-ink)]',
    icon: CheckCircle2
  }
};

function getWaiterOrderKey(ord) {
  if (ord?.entregadoMesera) return 'entregado';
  if (ord?.estado === 'entregado') return 'despachado';
  if (ord?.estado === 'listo') return 'listo';
  if (ord?.estado === 'en_preparacion') return 'en_preparacion';
  return 'pendiente';
}

function formatElapsed(iso, nowMs) {
  if (!iso) return '00:00';
  const start = new Date(iso).getTime();
  if (!Number.isFinite(start)) return '00:00';
  const sec = Math.max(0, Math.floor((nowMs - start) / 1000));
  const min = Math.floor(sec / 60);
  const remSec = sec % 60;
  return `${String(min).padStart(2, '0')}:${String(remSec).padStart(2, '0')}`;
}

export default function WaiterOrdersView({
  orders = [],
  currentUser,
  onOpenAccount,
  onRefresh,
  onNotify
}) {
  const [statusFilter, setStatusFilter] = useState('attention'); // 'attention' | 'ready' | 'pendiente' | 'en_preparacion' | 'entregado' | 'all'
  const [stationFilter, setStationFilter] = useState('all'); // 'all' | 'cocina' | 'bar'
  const [onlyMine, setOnlyMine] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  const scopedOrders = useMemo(() => {
    return (Array.isArray(orders) ? orders : []).filter((o) => {
      if (onlyMine && o.enviadoPorId && o.enviadoPorId !== currentUser?.id) return false;
      if (stationFilter !== 'all') {
        const dest = o.destinoKds === 'bar' ? 'bar' : 'cocina';
        if (dest !== stationFilter) return false;
      }
      return true;
    });
  }, [orders, onlyMine, stationFilter, currentUser?.id]);

  const counts = useMemo(
    () => ({
      attention: scopedOrders.filter((o) => !o.entregadoMesera).length,
      ready: scopedOrders.filter(
        (o) => !o.entregadoMesera && (o.estado === 'listo' || o.estado === 'entregado')
      ).length,
      pendiente: scopedOrders.filter((o) => !o.entregadoMesera && o.estado === 'pendiente').length,
      en_preparacion: scopedOrders.filter(
        (o) => !o.entregadoMesera && o.estado === 'en_preparacion'
      ).length,
      entregado: scopedOrders.filter((o) => Boolean(o.entregadoMesera)).length,
      all: scopedOrders.length
    }),
    [scopedOrders]
  );

  const visibleOrders = useMemo(() => {
    let list;
    if (statusFilter === 'all') {
      list = scopedOrders;
    } else if (statusFilter === 'attention') {
      list = scopedOrders.filter((o) => !o.entregadoMesera);
    } else if (statusFilter === 'ready') {
      list = scopedOrders.filter(
        (o) => !o.entregadoMesera && (o.estado === 'listo' || o.estado === 'entregado')
      );
    } else if (statusFilter === 'entregado') {
      list = scopedOrders.filter((o) => Boolean(o.entregadoMesera));
    } else {
      list = scopedOrders.filter((o) => !o.entregadoMesera && o.estado === statusFilter);
    }

    const priority = { listo: 1, despachado: 1, pendiente: 2, en_preparacion: 3, entregado: 4 };
    return [...list].sort(
      (a, b) => (priority[getWaiterOrderKey(a)] || 9) - (priority[getWaiterOrderKey(b)] || 9)
    );
  }, [scopedOrders, statusFilter]);

  const handleMarkWaiterDelivered = async (ord) => {
    if (!ord?.id || busyId) return;
    setBusyId(ord.id);
    try {
      await apiFetch(`/api/kds/orders/${encodeURIComponent(ord.id)}/waiter-deliver`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      await onRefresh?.();
      onNotify?.(`${ord.numeroComanda} marcada como entregada al cliente`);
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Controls */}
      <div className="lg-soft-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[var(--lg-ink)]">
              Seguimiento de pedidos
            </h1>
            <p className="text-xs text-[var(--lg-muted)]">
              Aunque Cocina o Bar despachen una orden, permanecerá aquí hasta que tú la marques como entregada.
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
              {onlyMine ? 'Mostrando: Mis pedidos' : 'Todos los pedidos'}
            </button>

            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex min-h-[46px] touch-manipulation items-center gap-2 rounded-[16px] border border-[var(--lg-border)] bg-[var(--lg-cream)] px-4 py-2 text-xs font-extrabold text-[var(--lg-petrol)] transition hover:bg-[var(--lg-sage-soft)]"
            >
              <RefreshCw className="h-4 w-4" />
              Actualizar
            </button>
          </div>
        </div>

        {/* Status Filters + Station Filter */}
        <div className="flex flex-col gap-3 border-t border-[var(--lg-border)] pt-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap">
            {[
              { id: 'attention', label: `Activos (${counts.attention})` },
              { id: 'ready', label: `Por entregar (${counts.ready})` },
              { id: 'pendiente', label: `Pendiente (${counts.pendiente})` },
              { id: 'en_preparacion', label: `En preparación (${counts.en_preparacion})` },
              { id: 'entregado', label: `Entregados (${counts.entregado})` }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-[46px] shrink-0 touch-manipulation rounded-[16px] px-4 py-2 text-xs font-extrabold transition ${
                  statusFilter === tab.id
                    ? tab.id === 'ready'
                      ? 'lg-btn-sage'
                      : 'lg-btn-petrol'
                    : 'bg-[var(--lg-cream)] text-[var(--lg-ink)] hover:bg-[var(--lg-sage-soft)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {[
              { id: 'all', label: 'Todas áreas' },
              { id: 'cocina', label: 'Cocina' },
              { id: 'bar', label: 'Bar' }
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStationFilter(st.id)}
                className={`min-h-[44px] touch-manipulation rounded-[14px] px-3.5 py-2 text-xs font-bold transition ${
                  stationFilter === st.id
                    ? 'bg-[var(--lg-sage)] text-white'
                    : 'bg-[var(--lg-cream)] text-[var(--lg-muted)]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Cards Grid */}
      {visibleOrders.length === 0 ? (
        <div className="lg-soft-card p-12 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-[var(--lg-sage)]" />
          <h3 className="mt-3 text-base font-extrabold text-[var(--lg-ink)]">
            No hay pedidos en este estado
          </h3>
          <p className="mt-1 text-sm text-[var(--lg-muted)]">
            Los nuevos pedidos y cambios desde Cocina o Bar aparecerán aquí automáticamente.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleOrders.map((ord) => {
            const key = getWaiterOrderKey(ord);
            const meta = TRACKING_META[key] || TRACKING_META.pendiente;
            const StatusIcon = meta.icon;
            const isBar = ord.destinoKds === 'bar';
            const canConfirmDelivery =
              !ord.entregadoMesera && (ord.estado === 'listo' || ord.estado === 'entregado');

            return (
              <div
                key={ord.id}
                className={`flex flex-col justify-between rounded-[20px] border p-4 shadow-[var(--lg-shadow-soft)] transition ${meta.cardBg}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${meta.badgeCls}`}
                        >
                          <StatusIcon className="h-3.5 w-3.5" />
                          {meta.label}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-bold text-[var(--lg-petrol)]">
                          {isBar ? <Wine className="h-3.5 w-3.5" /> : <ChefHat className="h-3.5 w-3.5" />}
                          {isBar ? 'Bar' : 'Cocina'}
                        </span>
                      </div>

                      <h3 className="mt-2 truncate text-lg font-extrabold text-[var(--lg-ink)]">
                        {ord.mesaNombre}
                      </h3>
                      <p className="text-xs font-medium text-[var(--lg-muted)]">
                        {ord.areaNombre ? `${ord.areaNombre} · ` : ''}
                        {ord.numeroComanda} · {ord.enviadoPor || 'Servicio'}
                      </p>
                    </div>

                    <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-white/85 px-2.5 py-1.5 font-mono text-xs font-extrabold text-[var(--lg-ink)]">
                      <Clock className="h-3.5 w-3.5 text-[var(--lg-petrol)]" />
                      {formatElapsed(ord.enviadoEn, nowMs)}
                    </span>
                  </div>

                  {/* Items list */}
                  <ul className="mt-3.5 space-y-2 rounded-[16px] bg-white/80 p-3">
                    {(ord.items || []).map((it) => (
                      <li key={it.id} className="flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-extrabold text-[var(--lg-ink)]">
                            {it.cantidad}× {it.productoNombre}
                          </span>
                          {it.observaciones && (
                            <p className="mt-0.5 text-[11px] font-semibold text-[var(--lg-gold-dark)]">
                              Obs: {it.observaciones}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 rounded-full bg-[var(--lg-cream)] px-2 py-0.5 text-[10px] font-bold text-[var(--lg-muted)]">
                          {it.estado === 'entregado'
                            ? 'Despachado'
                            : it.estado === 'listo'
                              ? 'Listo'
                              : it.estado === 'en_preparacion'
                                ? 'Preparando'
                                : 'Pendiente'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {canConfirmDelivery && (
                    <button
                      type="button"
                      disabled={busyId === ord.id}
                      onClick={() => handleMarkWaiterDelivered(ord)}
                      className="lg-btn-sage flex min-h-[48px] flex-1 touch-manipulation items-center justify-center gap-2 rounded-[16px] px-4 py-2.5 text-xs font-extrabold disabled:opacity-50"
                    >
                      <Truck className="h-4 w-4" />
                      {busyId === ord.id ? 'Marcando...' : 'Marcar entregado'}
                    </button>
                  )}

                  {ord.accountId && (
                    <button
                      type="button"
                      onClick={() => onOpenAccount(ord.accountId)}
                      className={`flex min-h-[48px] touch-manipulation items-center justify-center gap-1.5 rounded-[16px] px-4 py-2.5 text-xs font-extrabold ${
                        canConfirmDelivery
                          ? 'border border-[var(--lg-border)] bg-white text-[var(--lg-petrol)] hover:bg-[var(--lg-cream)]'
                          : 'lg-btn-petrol flex-1'
                      }`}
                    >
                      <span>{canConfirmDelivery ? 'Mesa' : 'Ir al pedido de la mesa'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
