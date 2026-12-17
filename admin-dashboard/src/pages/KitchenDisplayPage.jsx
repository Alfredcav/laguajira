import { useEffect, useMemo, useState } from 'react';
import {
  ChefHat,
  Wine,
  Clock,
  Flame,
  CheckCircle2,
  Truck,
  RefreshCw,
  Maximize2,
  Minimize2,
  RotateCcw
} from 'lucide-react';
import { apiFetch } from '../utils/api';

const STATUS_META = {
  pendiente: {
    label: 'Pendiente',
    headerClass: 'bg-amber-500 text-white',
    borderClass: 'border-amber-300',
    nextStatus: 'en_preparacion',
    nextLabel: 'Iniciar preparación',
    nextBtnClass: 'bg-blue-600 hover:bg-blue-700 text-white',
    prevStatus: null
  },
  en_preparacion: {
    label: 'En preparación',
    headerClass: 'bg-blue-600 text-white',
    borderClass: 'border-blue-300',
    nextStatus: 'listo',
    nextLabel: 'Marcar como Listo',
    nextBtnClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    prevStatus: 'pendiente'
  },
  listo: {
    label: 'Listo',
    headerClass: 'bg-emerald-600 text-white',
    borderClass: 'border-emerald-300',
    nextStatus: 'entregado',
    nextLabel: 'Marcar Entregado',
    nextBtnClass: 'bg-slate-900 hover:bg-slate-800 text-white',
    prevStatus: 'en_preparacion'
  },
  entregado: {
    label: 'Entregado',
    headerClass: 'bg-slate-600 text-white',
    borderClass: 'border-slate-200',
    nextStatus: null,
    nextLabel: null,
    nextBtnClass: '',
    prevStatus: 'listo'
  }
};

function formatElapsed(iso, nowMs) {
  if (!iso) return '00:00';
  const start = new Date(iso).getTime();
  if (!Number.isFinite(start)) return '00:00';
  const sec = Math.max(0, Math.floor((nowMs - start) / 1000));
  const min = Math.floor(sec / 60);
  const remSec = sec % 60;
  return `${String(min).padStart(2, '0')}:${String(remSec).padStart(2, '0')}`;
}

function formatSentHour(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

export default function KitchenDisplayPage({
  station = 'cocina',
  orders = [],
  currentUser,
  onRefresh,
  onNotify,
  onSelectStation = null,
  theme = 'default'
}) {
  const isBar = station === 'bar';
  const isSage = theme === 'sage';
  const canUpdate =
    currentUser?.rol === 'Administrador' ||
    (isBar ? currentUser?.rol === 'Bartender' : currentUser?.rol === 'Cocinero');
  const [filter, setFilter] = useState('active'); // 'active' | 'pendiente' | 'en_preparacion' | 'listo' | 'entregado'
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyId, setBusyId] = useState(null);

  const stationOrders = useMemo(() => {
    return orders.filter((o) => (isBar ? o.destinoKds === 'bar' : o.destinoKds !== 'bar'));
  }, [orders, isBar]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const counts = useMemo(() => {
    return {
      pendiente: stationOrders.filter((o) => o.estado === 'pendiente').length,
      en_preparacion: stationOrders.filter((o) => o.estado === 'en_preparacion').length,
      listo: stationOrders.filter((o) => o.estado === 'listo').length,
      entregado: stationOrders.filter((o) => o.estado === 'entregado').length
    };
  }, [stationOrders]);

  const filteredOrders = useMemo(() => {
    if (filter === 'active') {
      return stationOrders.filter((o) => o.estado !== 'entregado');
    }
    return stationOrders.filter((o) => o.estado === filter);
  }, [stationOrders, filter]);

  const handleOrderStatus = async (orderId, estado) => {
    if (!canUpdate || busyId) return;
    setBusyId(orderId);
    try {
      await apiFetch(`/api/kds/orders/${encodeURIComponent(orderId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado })
      });
      await onRefresh?.();
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyId(null);
    }
  };

  const handleItemToggle = async (item) => {
    if (!canUpdate || busyId) return;
    const order = ['pendiente', 'en_preparacion', 'listo', 'entregado'];
    const idx = order.indexOf(item.estado);
    const next = order[(idx + 1) % order.length];
    setBusyId(item.id);
    try {
      await apiFetch(`/api/kds/order-items/${encodeURIComponent(item.id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado: next })
      });
      await onRefresh?.();
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyId(null);
    }
  };

  const [isFullscreen, setIsFullscreen] = useState(
    () =>
      typeof document !== 'undefined' &&
      Boolean(document.fullscreenElement || document.webkitFullscreenElement)
  );

  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement || document.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  const handleFullscreen = () => {
    const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (!isFs) {
      const req =
        document.documentElement.requestFullscreen ||
        document.documentElement.webkitRequestFullscreen;
      req?.call(document.documentElement)?.catch?.(() => {});
    } else {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      exit?.call(document)?.catch?.(() => {});
    }
  };

  return (
    <div className="space-y-5">
      {/* Barra superior KDS */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 p-4 ${
          isSage
            ? 'lg-soft-card text-[var(--lg-ink)]'
            : 'rounded-2xl border border-slate-200/80 bg-[#0B1221] text-white shadow-md'
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-2xl text-white ${
              isSage
                ? isBar
                  ? 'bg-[var(--lg-petrol)]'
                  : 'bg-[var(--lg-sage)]'
                : isBar
                  ? 'bg-gradient-to-br from-violet-500 to-fuchsia-600'
                  : 'bg-gradient-to-br from-amber-500 to-orange-600'
            }`}
          >
            {isBar ? <Wine className="h-6 w-6" /> : <ChefHat className="h-6 w-6" />}
          </div>
          <div>
            <h2 className="text-base font-extrabold tracking-tight">
              {isBar ? 'Pantalla de Bar (KDS)' : 'Pantalla de Cocina (KDS)'}
            </h2>
            <p className={`text-xs ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-400'}`}>
              {isBar
                ? 'Zona del Bar · Estado en vivo de bebidas y coctelería'
                : 'Sincronización en vivo · Estado de platos en cocina'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSage && onSelectStation && (
            <div className="inline-flex rounded-[16px] border border-[var(--lg-border)] bg-[var(--lg-cream)] p-1">
              <button
                type="button"
                onClick={() => onSelectStation('cocina')}
                className={`min-h-[42px] touch-manipulation rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                  !isBar ? 'lg-btn-sage' : 'text-[var(--lg-muted)] hover:text-[var(--lg-ink)]'
                }`}
              >
                Cocina
              </button>
              <button
                type="button"
                onClick={() => onSelectStation('bar')}
                className={`min-h-[42px] touch-manipulation rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                  isBar ? 'lg-btn-petrol' : 'text-[var(--lg-muted)] hover:text-[var(--lg-ink)]'
                }`}
              >
                Bar
              </button>
            </div>
          )}

          {[
            { id: 'active', label: `Activas (${counts.pendiente + counts.en_preparacion + counts.listo})` },
            { id: 'pendiente', label: `Pendientes (${counts.pendiente})` },
            { id: 'en_preparacion', label: `En preparación (${counts.en_preparacion})` },
            { id: 'listo', label: `Listos (${counts.listo})` },
            { id: 'entregado', label: `Entregados (${counts.entregado})` }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[44px] touch-manipulation rounded-[14px] px-3.5 py-1.5 text-xs font-bold transition ${
                isSage
                  ? filter === tab.id
                    ? 'lg-btn-petrol'
                    : 'bg-[var(--lg-cream)] text-[var(--lg-muted)] hover:text-[var(--lg-ink)]'
                  : filter === tab.id
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}

          <button
            type="button"
            onClick={onRefresh}
            className={`inline-flex min-h-[44px] touch-manipulation items-center gap-1 rounded-[14px] px-3.5 py-1.5 text-xs font-semibold ${
              isSage
                ? 'border border-[var(--lg-border)] bg-[var(--lg-cream)] text-[var(--lg-petrol)]'
                : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFullscreen}
            title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            className={`inline-flex min-h-[44px] touch-manipulation items-center gap-1 rounded-[14px] px-3.5 py-1.5 text-xs font-semibold ${
              isSage
                ? 'border border-[var(--lg-border)] bg-[var(--lg-cream)] text-[var(--lg-petrol)]'
                : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Cuadrícula de Comandas */}
      {filteredOrders.length === 0 ? (
        <div
          className={`py-16 text-center ${
            isSage
              ? 'lg-soft-card'
              : 'rounded-2xl border border-dashed border-slate-300 bg-white'
          }`}
        >
          <CheckCircle2 className={`mx-auto h-12 w-12 ${isSage ? 'text-[var(--lg-sage)]' : 'text-emerald-500'}`} />
          <h3 className={`mt-3 text-base font-bold ${isSage ? 'text-[var(--lg-ink)]' : 'text-slate-900'}`}>
            {isBar ? 'No hay comandas de Bar en esta vista' : 'No hay comandas en esta vista'}
          </h3>
          <p className={`mt-1 text-sm ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-500'}`}>
            {isBar
              ? 'Las comandas enviadas al Bar desde las mesas aparecerán aquí automáticamente.'
              : 'Las nuevas comandas enviadas desde las mesas aparecerán aquí automáticamente.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredOrders.map((ord) => {
            const meta = STATUS_META[ord.estado] || STATUS_META.pendiente;
            const elapsedSec = Math.max(
              0,
              Math.floor((nowMs - new Date(ord.enviadoEn).getTime()) / 1000)
            );
            const isDelayed = ord.estado !== 'entregado' && ord.estado !== 'listo' && elapsedSec >= 900;
            const sageHeader =
              ord.estado === 'listo'
                ? 'bg-[var(--lg-sage)] text-white'
                : ord.estado === 'en_preparacion'
                  ? 'bg-[var(--lg-petrol)] text-white'
                  : ord.estado === 'entregado'
                    ? 'bg-[var(--lg-muted)] text-white'
                    : 'bg-[var(--lg-gold)] text-[var(--lg-ink)]';

            return (
              <div
                key={ord.id}
                className={`flex flex-col overflow-hidden ${
                  isSage
                    ? `lg-soft-card ${
                        isDelayed ? 'border-[var(--lg-coral)] ring-2 ring-[var(--lg-coral)]/30' : ''
                      }`
                    : `rounded-2xl border-2 bg-white shadow-sm ${
                        isDelayed ? 'border-rose-500 ring-2 ring-rose-500/20' : meta.borderClass
                      }`
                }`}
              >
                {/* Cabecera Comanda */}
                <div className={`px-4 py-3 ${isSage ? sageHeader : meta.headerClass}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-lg font-extrabold leading-tight">
                        {ord.mesaNombre}
                      </p>
                      <p className="text-xs opacity-90">
                        {ord.areaNombre ? `${ord.areaNombre} · ` : ''}
                        {ord.numeroComanda} · {ord.enviadoPor}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-black/20 px-2 py-1 font-mono text-sm font-extrabold">
                        <Clock className="h-3.5 w-3.5" />
                        {formatElapsed(ord.enviadoEn, nowMs)}
                      </span>
                      <p className="mt-0.5 text-[11px] opacity-90">
                        Hora: {formatSentHour(ord.enviadoEn)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Lista de productos */}
                <div className={`flex-1 p-4 ${isSage ? 'divide-y divide-[var(--lg-border)]' : 'divide-y divide-slate-100'}`}>
                  {(ord.items || []).map((it) => {
                    const itemDone = it.estado === 'listo' || it.estado === 'entregado';
                    return (
                      <button
                        key={it.id}
                        type="button"
                        disabled={!canUpdate || busyId === it.id}
                        onClick={() => handleItemToggle(it)}
                        className={`flex w-full items-start justify-between gap-2 py-2.5 text-left transition ${
                          canUpdate
                            ? isSage
                              ? 'rounded-xl px-2 -mx-2 hover:bg-[var(--lg-cream)]'
                              : 'hover:bg-slate-50 rounded-lg px-1.5 -mx-1.5'
                            : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <p
                            className={`text-base font-extrabold ${
                              itemDone
                                ? isSage
                                  ? 'line-through text-[var(--lg-muted)]'
                                  : 'line-through text-slate-400'
                                : isSage
                                  ? 'text-[var(--lg-ink)]'
                                  : 'text-slate-900'
                            }`}
                          >
                            {it.cantidad}× {it.productoNombre}
                          </p>
                          {it.observaciones && (
                            <p
                              className={`mt-1 inline-block rounded-lg px-2 py-0.5 text-xs font-bold ${
                                isSage
                                  ? 'border border-[var(--lg-gold)]/70 bg-[var(--lg-gold-soft)] text-[var(--lg-gold-dark)]'
                                  : 'border border-amber-300 bg-amber-50 text-amber-900'
                              }`}
                            >
                              OBS: {it.observaciones}
                            </p>
                          )}
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            isSage
                              ? it.estado === 'listo'
                                ? 'bg-[var(--lg-sage-soft)] text-[var(--lg-sage-dark)]'
                                : it.estado === 'en_preparacion'
                                  ? 'bg-[var(--lg-petrol-soft)] text-[var(--lg-petrol)]'
                                  : it.estado === 'entregado'
                                    ? 'bg-[var(--lg-cream)] text-[var(--lg-muted)]'
                                    : 'bg-[var(--lg-gold-soft)] text-[var(--lg-gold-dark)]'
                              : it.estado === 'listo'
                                ? 'bg-emerald-100 text-emerald-700'
                                : it.estado === 'en_preparacion'
                                  ? 'bg-blue-100 text-blue-700'
                                  : it.estado === 'entregado'
                                    ? 'bg-slate-100 text-slate-600'
                                    : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {STATUS_META[it.estado]?.label || it.estado}
                        </span>
                      </button>
                    );
                  })}

                  {ord.notas && (
                    <p className={`pt-2 text-xs font-semibold ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-600'}`}>
                      Nota comanda: {ord.notas}
                    </p>
                  )}
                </div>

                {/* Acciones táctiles */}
                {canUpdate && (
                  <div
                    className={`flex items-center gap-2 border-t px-4 py-3 ${
                      isSage
                        ? 'border-[var(--lg-border)] bg-[var(--lg-cream)]/60'
                        : 'border-slate-100 bg-slate-50'
                    }`}
                  >
                    {meta.prevStatus && (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => handleOrderStatus(ord.id, meta.prevStatus)}
                        title="Volver al estado anterior"
                        className={`touch-manipulation rounded-[14px] border p-2.5 transition ${
                          isSage
                            ? 'min-h-[46px] min-w-[46px] flex items-center justify-center border-[var(--lg-border)] bg-white text-[var(--lg-petrol)] hover:bg-[var(--lg-petrol-soft)]'
                            : 'rounded-xl border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}
                    {meta.nextStatus ? (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => handleOrderStatus(ord.id, meta.nextStatus)}
                        className={`flex flex-1 touch-manipulation items-center justify-center gap-2 text-sm font-extrabold shadow-sm transition disabled:opacity-50 ${
                          isSage
                            ? `min-h-[46px] rounded-[16px] py-2.5 ${
                                ord.estado === 'pendiente'
                                  ? 'lg-btn-petrol'
                                  : ord.estado === 'en_preparacion'
                                    ? 'lg-btn-sage'
                                    : 'bg-[var(--lg-ink)] text-white hover:opacity-90'
                              }`
                            : `rounded-xl py-2.5 ${meta.nextBtnClass}`
                        }`}
                      >
                        {meta.nextStatus === 'en_preparacion' && <Flame className="h-4 w-4" />}
                        {meta.nextStatus === 'listo' && <CheckCircle2 className="h-4 w-4" />}
                        {meta.nextStatus === 'entregado' && <Truck className="h-4 w-4" />}
                        {meta.nextLabel}
                      </button>
                    ) : (
                      <span className={`flex-1 text-center text-xs font-bold ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-400'}`}>
                        Comanda entregada
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
