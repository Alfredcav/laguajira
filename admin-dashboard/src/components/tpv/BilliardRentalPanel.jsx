import { useEffect, useMemo, useState } from 'react';
import {
  Timer,
  Play,
  Pause,
  RotateCcw,
  Banknote,
  ShoppingCart,
  Clock
} from 'lucide-react';
import Modal from '../ui/Modal';
import { formatMoney, roundCurrency } from '../../utils/format';

const STORAGE_KEY = 'tpv_billiard_timer_v1';
const QUICK_AMOUNTS = [100, 200, 300, 500, 1000];

const INITIAL_TIMER_STATE = {
  status: 'idle', // 'idle' | 'running' | 'paused'
  startedAtMs: null,
  firstStartedAtIso: null,
  accumulatedMs: 0
};

function loadTimerState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_TIMER_STATE;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return INITIAL_TIMER_STATE;
    const status = ['idle', 'running', 'paused'].includes(parsed.status) ? parsed.status : 'idle';
    const accumulatedMs = Math.max(0, Number(parsed.accumulatedMs) || 0);
    const startedAtMs =
      status === 'running' && Number.isFinite(Number(parsed.startedAtMs))
        ? Number(parsed.startedAtMs)
        : null;
    const firstStartedAtIso =
      typeof parsed.firstStartedAtIso === 'string' ? parsed.firstStartedAtIso : null;
    if (status === 'running' && !startedAtMs) {
      return { ...INITIAL_TIMER_STATE, status: accumulatedMs > 0 ? 'paused' : 'idle', accumulatedMs };
    }
    return { status, startedAtMs, firstStartedAtIso, accumulatedMs };
  } catch {
    return INITIAL_TIMER_STATE;
  }
}

function saveTimerState(state) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignorar errores de almacenamiento del navegador
  }
}

function formatStopwatch(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

function formatDurationHuman(ms) {
  const totalMinutes = Math.floor(Math.max(0, ms) / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (ms <= 0) return 'Sin cronómetro';
  if (totalMinutes < 1) {
    const secs = Math.max(1, Math.floor(ms / 1000));
    return `${secs} seg`;
  }
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

function formatShortTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

export default function BilliardRentalPanel({
  config,
  onAddToCart,
  variant = 'default',
  onActionComplete
}) {
  const [timer, setTimer] = useState(loadTimerState);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [modalOpen, setModalOpen] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [resetAfterAdd, setResetAfterAdd] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    saveTimerState(timer);
  }, [timer]);

  useEffect(() => {
    if (timer.status !== 'running') return undefined;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [timer.status]);

  const elapsedMs = useMemo(() => {
    if (timer.status === 'running' && timer.startedAtMs) {
      return Math.max(0, timer.accumulatedMs + Math.max(0, nowMs - timer.startedAtMs));
    }
    return Math.max(0, timer.accumulatedMs);
  }, [timer, nowMs]);

  const startOrResumeTimer = () => {
    const now = Date.now();
    setNowMs(now);
    setTimer((prev) => ({
      status: 'running',
      startedAtMs: now,
      firstStartedAtIso: prev.firstStartedAtIso || new Date(now).toISOString(),
      accumulatedMs: prev.accumulatedMs
    }));
  };

  const pauseTimer = () => {
    const now = Date.now();
    setNowMs(now);
    setTimer((prev) => {
      if (prev.status !== 'running') return prev;
      const extra = prev.startedAtMs ? Math.max(0, now - prev.startedAtMs) : 0;
      return {
        status: 'paused',
        startedAtMs: null,
        firstStartedAtIso: prev.firstStartedAtIso,
        accumulatedMs: prev.accumulatedMs + extra
      };
    });
  };

  const resetTimer = () => {
    setTimer(INITIAL_TIMER_STATE);
  };

  const openChargeModal = ({ stopIfRunning = false } = {}) => {
    if (stopIfRunning && timer.status === 'running') {
      pauseTimer();
    }
    setError('');
    setAmountInput('');
    setNoteInput('');
    setResetAfterAdd(true);
    setModalOpen(true);
  };

  const parsedAmount = useMemo(() => {
    const trimmed = String(amountInput || '').trim();
    if (trimmed === '') return NaN;
    const n = Number(trimmed);
    return Number.isFinite(n) ? roundCurrency(n) : NaN;
  }, [amountInput]);

  const amountValid = Number.isFinite(parsedAmount) && parsedAmount > 0;

  const previewDescription = useMemo(() => {
    const parts = [];
    if (elapsedMs > 0) {
      const startLabel = formatShortTime(timer.firstStartedAtIso);
      const endLabel = formatShortTime(new Date().toISOString());
      const range = startLabel && endLabel ? ` (${startLabel} - ${endLabel})` : '';
      parts.push(`Tiempo: ${formatStopwatch(elapsedMs)}${range}`);
    } else {
      parts.push('Cobro directo por renta de mesa');
    }
    if (noteInput.trim()) {
      parts.push(noteInput.trim());
    }
    return parts.join(' · ');
  }, [elapsedMs, timer.firstStartedAtIso, noteInput]);

  const handleConfirmAdd = (e) => {
    e.preventDefault();
    if (!amountValid) {
      setError('Escribe un monto válido mayor a 0 para cobrar la mesa de billar.');
      return;
    }

    onAddToCart?.({
      producto: 'Renta Mesa de Billar',
      descripcion: previewDescription,
      precio: parsedAmount
    });

    if (resetAfterAdd && (timer.status !== 'idle' || elapsedMs > 0)) {
      resetTimer();
    }

    setModalOpen(false);
    setAmountInput('');
    setNoteInput('');
    setError('');
    onActionComplete?.();
  };

  const currencySymbol = config?.currencySymbol || 'CUP';
  const isRunning = timer.status === 'running';
  const isPaused = timer.status === 'paused' && elapsedMs > 0;
  const isSidebar = variant === 'sidebar';

  return (
    <>
      {isSidebar ? (
        <div
          className={`rounded-xl border p-3 space-y-2.5 transition ${
            isRunning
              ? 'border-emerald-500/40 bg-emerald-950/35'
              : isPaused
                ? 'border-amber-500/40 bg-amber-950/30'
                : 'border-slate-800 bg-slate-900/80'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                  isRunning
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : isPaused
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-slate-800 text-emerald-400'
                }`}
              >
                <Timer className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-white">Mesa de billar</p>
                <p className="text-[10px] text-slate-400">Sin inventario</p>
              </div>
            </div>

            {isRunning ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                En uso
              </span>
            ) : isPaused ? (
              <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                Pausada
              </span>
            ) : (
              <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                Libre
              </span>
            )}
          </div>

          <div className="rounded-lg bg-slate-950/70 px-2.5 py-2 text-center">
            <p className="font-mono text-lg font-extrabold tracking-wider text-white">
              {formatStopwatch(elapsedMs)}
            </p>
            <div className="mt-0.5 flex items-center justify-center gap-2 text-[10px] text-slate-400">
              <span>{formatDurationHuman(elapsedMs)}</span>
              {timer.firstStartedAtIso && (isRunning || isPaused) && (
                <span>· Inicio {formatShortTime(timer.firstStartedAtIso)}</span>
              )}
            </div>
          </div>

          {timer.status === 'idle' && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={startOrResumeTimer}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2 py-1.5 text-[11px] font-bold text-white transition hover:bg-emerald-500"
              >
                <Play className="h-3 w-3" />
                Iniciar
              </button>
              <button
                type="button"
                onClick={() => openChargeModal({ stopIfRunning: false })}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-2 py-1.5 text-[11px] font-bold text-white transition hover:opacity-95"
              >
                <Banknote className="h-3.5 w-3.5" />
                Cobrar
              </button>
            </div>
          )}

          {isRunning && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={pauseTimer}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-amber-500/20 px-2 py-1.5 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/30"
              >
                <Pause className="h-3 w-3" />
                Pausar
              </button>
              <button
                type="button"
                onClick={() => openChargeModal({ stopIfRunning: true })}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-2 py-1.5 text-[11px] font-bold text-white transition hover:opacity-95"
              >
                <Banknote className="h-3.5 w-3.5" />
                Cobrar
              </button>
            </div>
          )}

          {isPaused && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={startOrResumeTimer}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2 py-1.5 text-[11px] font-bold text-white transition hover:bg-emerald-500"
                >
                  <Play className="h-3 w-3" />
                  Seguir
                </button>
                <button
                  type="button"
                  onClick={() => openChargeModal({ stopIfRunning: false })}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-2 py-1.5 text-[11px] font-bold text-white transition hover:opacity-95"
                >
                  <Banknote className="h-3.5 w-3.5" />
                  Cobrar
                </button>
              </div>
              <button
                type="button"
                onClick={resetTimer}
                className="flex w-full items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800/70 py-1 text-[11px] font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
                Reiniciar cronómetro
              </button>
            </div>
          )}
        </div>
      ) : (
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-sm transition ${
          isRunning
            ? 'border-emerald-300 bg-emerald-50/75'
            : isPaused
              ? 'border-amber-300 bg-amber-50/75'
              : 'border-slate-200/80 bg-white'
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-xl ${
              isRunning
                ? 'bg-emerald-600 text-white shadow-xs'
                : isPaused
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            <Timer className="h-5 w-5" />
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">Mesa de billar</h3>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                Sin inventario
              </span>
              {isRunning ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                  En uso
                </span>
              ) : isPaused ? (
                <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
                  Pausada
                </span>
              ) : (
                <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  Libre
                </span>
              )}
            </div>

            <div className="mt-0.5 flex flex-wrap items-center gap-2.5 text-xs text-slate-600">
              <span className="font-mono text-sm font-extrabold tracking-tight text-slate-900">
                {formatStopwatch(elapsedMs)}
              </span>
              {elapsedMs > 0 && (
                <span className="font-semibold text-slate-500">
                  ({formatDurationHuman(elapsedMs)})
                </span>
              )}
              {timer.firstStartedAtIso && (isRunning || isPaused) && (
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Clock className="h-3.5 w-3.5" />
                  Inicio: {formatShortTime(timer.firstStartedAtIso)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {timer.status === 'idle' && (
            <>
              <button
                type="button"
                onClick={startOrResumeTimer}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
              >
                <Play className="h-3.5 w-3.5" />
                Iniciar cronómetro
              </button>
              <button
                type="button"
                onClick={() => openChargeModal({ stopIfRunning: false })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:opacity-95"
              >
                <Banknote className="h-4 w-4" />
                Cobrar billar
              </button>
            </>
          )}

          {isRunning && (
            <>
              <button
                type="button"
                onClick={pauseTimer}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-100 px-3 py-2 text-xs font-bold text-amber-900 transition hover:bg-amber-200"
              >
                <Pause className="h-3.5 w-3.5" />
                Pausar
              </button>
              <button
                type="button"
                onClick={() => openChargeModal({ stopIfRunning: true })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:opacity-95"
              >
                <Banknote className="h-4 w-4" />
                Detener y cobrar
              </button>
            </>
          )}

          {isPaused && (
            <>
              <button
                type="button"
                onClick={startOrResumeTimer}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
              >
                <Play className="h-3.5 w-3.5" />
                Reanudar
              </button>
              <button
                type="button"
                onClick={() => openChargeModal({ stopIfRunning: false })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:opacity-95"
              >
                <Banknote className="h-4 w-4" />
                Cobrar
              </button>
              <button
                type="button"
                onClick={resetTimer}
                title="Reiniciar cronómetro"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reiniciar
              </button>
            </>
          )}
        </div>
      </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Cobrar renta de mesa de billar"
        subtitle="Servicio por tiempo · Se suma a la venta y al cuadre sin afectar el inventario."
      >
        <form onSubmit={handleConfirmAdd} className="space-y-4">
          {/* Bloque de cronómetro */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Tiempo registrado
                </p>
                <div className="mt-0.5 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-extrabold text-slate-900">
                    {formatStopwatch(elapsedMs)}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    {formatDurationHuman(elapsedMs)}
                  </span>
                </div>
                {timer.firstStartedAtIso && elapsedMs > 0 && (
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Inicio: {formatShortTime(timer.firstStartedAtIso)}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {isRunning ? (
                  <button
                    type="button"
                    onClick={pauseTimer}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-100 px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-200"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    Pausar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startOrResumeTimer}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {elapsedMs > 0 ? 'Reanudar' : 'Iniciar'}
                  </button>
                )}
                {elapsedMs > 0 && (
                  <button
                    type="button"
                    onClick={resetTimer}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Cero
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Monto directo */}
          <div>
            <label
              htmlFor="billiard-direct-amount"
              className="block text-xs font-bold text-slate-700"
            >
              Monto a cobrar ({currencySymbol}) *
            </label>
            <div className="relative mt-1.5">
              <input
                id="billiard-direct-amount"
                type="number"
                min="0.01"
                step="0.01"
                autoFocus
                required
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  if (error) setError('');
                }}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-4 pr-16 text-lg font-extrabold text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                {currencySymbol}
              </span>
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_AMOUNTS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => {
                    setAmountInput(String(amt));
                    if (error) setError('');
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
                >
                  {amt} {currencySymbol}
                </button>
              ))}
            </div>
          </div>

          {/* Nota opcional */}
          <div>
            <label
              htmlFor="billiard-note-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Nota o referencia (opcional)
            </label>
            <input
              id="billiard-note-input"
              type="text"
              maxLength={80}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Ej: Mesa 1, partida doble..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-violet-500 focus:outline-none"
            />
          </div>

          {elapsedMs > 0 && (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 select-none">
              <input
                type="checkbox"
                checked={resetAfterAdd}
                onChange={(e) => setResetAfterAdd(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
              />
              Reiniciar el cronómetro a 00:00:00 al añadir a la cesta
            </label>
          )}

          {/* Vista previa */}
          <div className="rounded-xl border border-violet-200/80 bg-violet-50/50 px-3.5 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900">Renta Mesa de Billar</span>
              <span className="text-sm font-extrabold text-violet-700">
                {amountValid ? formatMoney(parsedAmount, config) : formatMoney(0, config)}
              </span>
            </div>
            <p className="mt-0.5 text-slate-600">{previewDescription}</p>
          </div>

          {error && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!amountValid}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              Añadir a la cesta
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
