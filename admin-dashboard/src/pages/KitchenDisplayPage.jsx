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
  onNotify
}) {
  const isBar = station === 'bar';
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-[#0B1221] p-4 text-white shadow-md">
        <div className="flex flex-wrap items-center gap-3">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-xl text-white ${
              isBar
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
            <p className="text-xs text-slate-400">
              {isBar
                ? 'Zona del Bar · Encargado: Bartender · Toca cada comanda o bebida para avanzar estado'
                : 'Sincronización en vivo · Toca cada comanda o plato para avanzar estado'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                filter === tab.id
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
            className="inline-flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFullscreen}
            title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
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
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            {isBar ? 'No hay comandas de Bar en esta vista' : 'No hay comandas en esta vista'}
          </h3>
          <p className="mt-1 text-sm text-slate-500">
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

            return (
              <div
                key={ord.id}
                className={`flex flex-col overflow-hidden rounded-2xl border-2 bg-white shadow-sm ${
                  isDelayed ? 'border-rose-500 ring-2 ring-rose-500/20' : meta.borderClass
                }`}
              >
                {/* Cabecera Comanda */}
                <div className={`px-4 py-3 ${meta.headerClass}`}>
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
                <div className="flex-1 divide-y divide-slate-100 p-4">
                  {(ord.items || []).map((it) => {
                    const itemDone = it.estado === 'listo' || it.estado === 'entregado';
                    return (
                      <button
                        key={it.id}
                        type="button"
                        disabled={!canUpdate || busyId === it.id}
                        onClick={() => handleItemToggle(it)}
                        className={`flex w-full items-start justify-between gap-2 py-2.5 text-left transition ${
                          canUpdate ? 'hover:bg-slate-50 rounded-lg px-1.5 -mx-1.5' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <p
                            className={`text-base font-extrabold ${
                              itemDone ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {it.cantidad}× {it.productoNombre}
                          </p>
                          {it.observaciones && (
                            <p className="mt-1 inline-block rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-900">
                              OBS: {it.observaciones}
                            </p>
                          )}
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            it.estado === 'listo'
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
                    <p className="pt-2 text-xs font-semibold text-slate-600">
                      Nota comanda: {ord.notas}
                    </p>
                  )}
                </div>

                {/* Acciones táctiles */}
                {canUpdate && (
                  <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3">
                    {meta.prevStatus && (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => handleOrderStatus(ord.id, meta.prevStatus)}
                        title="Volver al estado anterior"
                        className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 hover:bg-slate-100"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}
                    {meta.nextStatus ? (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => handleOrderStatus(ord.id, meta.nextStatus)}
                        className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-extrabold shadow-sm transition disabled:opacity-50 ${meta.nextBtnClass}`}
                      >
                        {meta.nextStatus === 'en_preparacion' && <Flame className="h-4 w-4" />}
                        {meta.nextStatus === 'listo' && <CheckCircle2 className="h-4 w-4" />}
                        {meta.nextStatus === 'entregado' && <Truck className="h-4 w-4" />}
                        {meta.nextLabel}
                      </button>
                    ) : (
                      <span className="flex-1 text-center text-xs font-bold text-slate-400">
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
