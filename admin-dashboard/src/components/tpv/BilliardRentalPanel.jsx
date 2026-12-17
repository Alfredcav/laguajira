import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Timer,
  Play,
  Pause,
  RotateCcw,
  Banknote,
  Clock,
  PlusCircle,
  AlertCircle,
  FileText,
  CheckCircle2
} from 'lucide-react';
import Modal from '../ui/Modal';
import { formatMoney, roundCurrency } from '../../utils/format';

function BilliardBallIcon({ className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <circle
        cx="12"
        cy="12"
        r="9.5"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="11.5" r="4.6" fill="white" />
      <circle cx="12" cy="10.25" r="1.05" stroke="#1B3B5A" strokeWidth="1.2" />
      <circle cx="12" cy="12.8" r="1.25" stroke="#1B3B5A" strokeWidth="1.2" />
    </svg>
  );
}

function createClientRequestId() {
  if (typeof window !== 'undefined' && window.crypto) {
    if (typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    if (typeof window.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  }
  return `billiard-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const STORAGE_KEY = 'tpv_billiard_countdown_v2';
const QUICK_HOURS = [
  { value: '0.5', label: '30 min' },
  { value: '1', label: '1 h' },
  { value: '1.5', label: '1.5 h' },
  { value: '2', label: '2 h' },
  { value: '3', label: '3 h' },
  { value: '4', label: '4 h' }
];
const QUICK_AMOUNTS = [100, 200, 300, 500, 1000];

const INITIAL_TIMER_STATE = {
  status: 'idle', // 'idle' | 'running' | 'paused' | 'finished'
  durationMs: 0,
  remainingAtPauseMs: 0,
  startedAtMs: null,
  firstStartedAtIso: null,
  alertedFinish: false
};

function loadTimerState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_TIMER_STATE;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return INITIAL_TIMER_STATE;

    const status = ['idle', 'running', 'paused', 'finished'].includes(parsed.status)
      ? parsed.status
      : 'idle';
    const durationMs = Math.max(0, Number(parsed.durationMs) || 0);
    let remainingAtPauseMs = Math.max(0, Number(parsed.remainingAtPauseMs) || 0);
    const startedAtMs =
      status === 'running' && Number.isFinite(Number(parsed.startedAtMs))
        ? Number(parsed.startedAtMs)
        : null;
    const firstStartedAtIso =
      typeof parsed.firstStartedAtIso === 'string' ? parsed.firstStartedAtIso : null;
    const alertedFinish = Boolean(parsed.alertedFinish);

    if (status === 'running') {
      if (!startedAtMs) {
        return {
          ...INITIAL_TIMER_STATE,
          status: remainingAtPauseMs > 0 ? 'paused' : 'idle',
          durationMs,
          remainingAtPauseMs,
          firstStartedAtIso
        };
      }
      const left = remainingAtPauseMs - Math.max(0, Date.now() - startedAtMs);
      if (left <= 0) {
        return {
          status: 'finished',
          durationMs,
          remainingAtPauseMs: 0,
          startedAtMs: null,
          firstStartedAtIso,
          alertedFinish: true
        };
      }
    }

    if (status === 'paused' && remainingAtPauseMs <= 0) {
      return INITIAL_TIMER_STATE;
    }

    return {
      status,
      durationMs,
      remainingAtPauseMs,
      startedAtMs,
      firstStartedAtIso,
      alertedFinish
    };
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

function playBilliardFinishSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [880, 660, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.18);
      gain.gain.setValueAtTime(0.001, now + idx * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.2, now + idx * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.18 + 0.17);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.18);
      osc.stop(now + idx * 0.18 + 0.18);
    });
    window.setTimeout(() => ctx.close?.().catch?.(() => {}), 800);
  } catch {
    // Ignorar si el navegador bloquea reproducción automática de audio
  }
}

function formatStopwatch(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

function formatHoursHuman(hoursNumeric) {
  if (!Number.isFinite(hoursNumeric) || hoursNumeric <= 0) return '0 h';
  const totalMins = Math.round(hoursNumeric * 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

function formatDurationHuman(ms) {
  const totalMinutes = Math.ceil(Math.max(0, ms) / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (ms <= 0) return '00:00';
  if (ms < 60000) {
    const secs = Math.max(1, Math.ceil(ms / 1000));
    return `${secs} seg`;
  }
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

function formatShortTime(msOrIso) {
  if (!msOrIso) return '';
  const d = new Date(msOrIso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

export default function BilliardRentalPanel({
  config,
  onCompleteSale,
  onAddToCart,
  variant = 'default',
  theme = 'default',
  collapsed = false,
  onExpandSidebar = null,
  onActionComplete
}) {
  const isSage = theme === 'sage';
  const [timer, setTimer] = useState(loadTimerState);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [panelModalOpen, setPanelModalOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [hoursInput, setHoursInput] = useState('1');
  const [amountInput, setAmountInput] = useState('');
  const [cashReceived, setCashReceived] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saleResult, setSaleResult] = useState(null);
  const [error, setError] = useState('');
  const savingRef = useRef(false);
  const saleRequestIdRef = useRef(null);

  useEffect(() => {
    saveTimerState(timer);
  }, [timer]);

  useEffect(() => {
    if (timer.status !== 'running') return undefined;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, [timer.status]);

  const remainingMs = useMemo(() => {
    if (timer.status === 'running' && timer.startedAtMs) {
      return Math.max(0, timer.remainingAtPauseMs - Math.max(0, nowMs - timer.startedAtMs));
    }
    if (timer.status === 'paused') {
      return Math.max(0, timer.remainingAtPauseMs);
    }
    return 0;
  }, [timer, nowMs]);

  useEffect(() => {
    if (timer.status === 'running' && remainingMs <= 0) {
      if (!timer.alertedFinish) {
        playBilliardFinishSound();
      }
      setTimer((prev) => ({
        ...prev,
        status: 'finished',
        remainingAtPauseMs: 0,
        startedAtMs: null,
        alertedFinish: true
      }));
    }
  }, [timer.status, timer.alertedFinish, remainingMs]);

  const pauseTimer = () => {
    const now = Date.now();
    setNowMs(now);
    setTimer((prev) => {
      if (prev.status !== 'running') return prev;
      const left = prev.startedAtMs
        ? Math.max(0, prev.remainingAtPauseMs - Math.max(0, now - prev.startedAtMs))
        : prev.remainingAtPauseMs;
      return {
        ...prev,
        status: left <= 0 ? 'finished' : 'paused',
        remainingAtPauseMs: left,
        startedAtMs: null
      };
    });
  };

  const resumeTimer = () => {
    const now = Date.now();
    setNowMs(now);
    setTimer((prev) => {
      if (prev.remainingAtPauseMs <= 0) return prev;
      return {
        ...prev,
        status: 'running',
        startedAtMs: now,
        alertedFinish: false
      };
    });
  };

  const resetTimer = () => {
    setTimer(INITIAL_TIMER_STATE);
  };

  const currencySymbol = config?.currencySymbol || 'CUP';
  const hourlyRate = useMemo(() => {
    const raw = Number(config?.billiardHourlyRate || 0);
    return Number.isFinite(raw) && raw > 0 ? roundCurrency(raw) : 0;
  }, [config?.billiardHourlyRate]);
  const rateLocked = hourlyRate > 0;

  const openStartOrExtendModal = () => {
    setPanelModalOpen(false);
    setError('');
    setHoursInput('1');
    setAmountInput(rateLocked ? String(roundCurrency(hourlyRate)) : '');
    setCashReceived('');
    setNoteInput('');
    saleRequestIdRef.current = null;
    setModalOpen(true);
  };

  const handleHoursChange = (nextHours) => {
    setHoursInput(nextHours);
    if (error) setError('');
  };

  useEffect(() => {
    if (!savingRef.current) {
      saleRequestIdRef.current = null;
    }
  }, [hoursInput, amountInput, cashReceived, noteInput]);

  const parsedHours = useMemo(() => {
    const trimmed = String(hoursInput || '').trim();
    if (trimmed === '') return NaN;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : NaN;
  }, [hoursInput]);

  const hoursValid = Number.isFinite(parsedHours) && parsedHours > 0 && parsedHours <= 24;

  const parsedAmount = useMemo(() => {
    if (rateLocked) {
      return hoursValid ? roundCurrency(parsedHours * hourlyRate) : NaN;
    }
    const trimmed = String(amountInput || '').trim();
    if (trimmed === '') return NaN;
    const n = Number(trimmed);
    return Number.isFinite(n) ? roundCurrency(n) : NaN;
  }, [rateLocked, hoursValid, parsedHours, hourlyRate, amountInput]);

  const parsedCashReceived = useMemo(() => {
    const trimmed = String(cashReceived || '').trim();
    if (trimmed === '') return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? roundCurrency(n) : NaN;
  }, [cashReceived]);

  const amountValid = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const customerNameValid = noteInput.trim().length > 0;
  const cashOk =
    parsedCashReceived !== null &&
    Number.isFinite(parsedCashReceived) &&
    amountValid &&
    parsedCashReceived >= parsedAmount;
  const changeAmount =
    parsedCashReceived !== null && amountValid
      ? Math.max(0, roundCurrency(parsedCashReceived - parsedAmount))
      : 0;
  const isAddingExtraTime = timer.status === 'running' || timer.status === 'paused';

  const previewDescription = useMemo(() => {
    const parts = [];
    if (hoursValid) {
      const addMs = Math.round(parsedHours * 3600 * 1000);
      const startMs = Date.now();
      const baseRemaining =
        timer.status === 'running' || timer.status === 'paused' ? remainingMs : 0;
      const estimatedEndMs = startMs + baseRemaining + addMs;
      const range = ` (${formatShortTime(startMs)} - ${formatShortTime(estimatedEndMs)})`;
      parts.push(
        `${isAddingExtraTime ? 'Tiempo extra' : 'Tiempo contratado'}: ${formatHoursHuman(parsedHours)}${range}`
      );
    } else {
      parts.push('Renta de mesa de billar');
    }
    if (noteInput.trim()) {
      parts.push(noteInput.trim());
    }
    return parts.join(' · ');
  }, [hoursValid, parsedHours, timer.status, remainingMs, isAddingExtraTime, noteInput]);

  const handleConfirmStartAndCharge = async (e) => {
    e.preventDefault();
    if (savingRef.current) return;
    if (!hoursValid) {
      setError('Indica una cantidad de horas válida mayor a 0 (ej: 0.5, 1, 2).');
      return;
    }
    if (!amountValid) {
      setError('Escribe un monto válido mayor a 0 para cobrar la mesa de billar.');
      return;
    }
    if (!customerNameValid) {
      setError('Escribe el nombre y apellido del cliente para continuar.');
      return;
    }
    if (!cashOk) {
      setError('Indica el dinero recibido igual o mayor al monto a cobrar.');
      return;
    }

    const addedMs = Math.max(60000, Math.round(parsedHours * 3600 * 1000));

    if (typeof onCompleteSale === 'function') {
      savingRef.current = true;
      setSubmitting(true);
      setError('');
      try {
        if (!saleRequestIdRef.current) {
          saleRequestIdRef.current = createClientRequestId();
        }
        const result = await onCompleteSale({
          items: [
            {
              id: null,
              itemType: 'service',
              elaboratedProductId: null,
              producto: 'Renta Mesa de Billar',
              descripcion: previewDescription,
              precio: parsedAmount,
              cantidad: 1
            }
          ],
          metodoPago: 'efectivo',
          efectivoRecibido: parsedCashReceived,
          notas: noteInput.trim() ? `Billar · ${noteInput.trim()}` : 'Renta Mesa de Billar',
          clientRequestId: saleRequestIdRef.current
        });
        saleRequestIdRef.current = null;
        setSaleResult(result);
      } catch (err) {
        setError(err?.message || 'No se pudo registrar el cobro de la renta de billar.');
        return;
      } finally {
        savingRef.current = false;
        setSubmitting(false);
      }
    } else {
      onAddToCart?.({
        producto: 'Renta Mesa de Billar',
        descripcion: previewDescription,
        precio: parsedAmount
      });
    }

    const now = Date.now();
    setNowMs(now);

    setTimer((prev) => {
      const currentLeft =
        prev.status === 'running' && prev.startedAtMs
          ? Math.max(0, prev.remainingAtPauseMs - Math.max(0, now - prev.startedAtMs))
          : prev.status === 'paused'
            ? Math.max(0, prev.remainingAtPauseMs)
            : 0;
      const isFresh = prev.status === 'idle' || prev.status === 'finished';

      return {
        status: 'running',
        durationMs: isFresh ? addedMs : prev.durationMs + addedMs,
        remainingAtPauseMs: currentLeft + addedMs,
        startedAtMs: now,
        firstStartedAtIso: isFresh
          ? new Date(now).toISOString()
          : prev.firstStartedAtIso || new Date(now).toISOString(),
        alertedFinish: false
      };
    });

    setModalOpen(false);
    setHoursInput('1');
    setAmountInput('');
    setCashReceived('');
    setNoteInput('');
    setError('');
    onActionComplete?.();
  };
  const isRunning = timer.status === 'running';
  const isPaused = timer.status === 'paused' && remainingMs > 0;
  const isFinished = timer.status === 'finished';
  const isSidebar = variant === 'sidebar';

  const progressPct =
    timer.durationMs > 0 ? Math.min(100, Math.max(0, Math.round((remainingMs / timer.durationMs) * 100))) : 0;

  const estimatedEndTime =
    isRunning && remainingMs > 0 ? formatShortTime(nowMs + remainingMs) : '';

  return (
    <>
      {isSidebar ? (
        <button
          type="button"
          onClick={() => {
            onActionComplete?.();
            setPanelModalOpen(true);
          }}
          aria-label="Abrir alerta de Mesa de billar"
          title="Mesa de billar"
          className={`flex min-h-[52px] w-full touch-manipulation items-center justify-center gap-3 rounded-[18px] px-3.5 py-2.5 text-sm font-bold transition active:scale-[0.98] ${
            collapsed ? 'lg:px-0' : ''
          } ${
            isFinished
              ? 'bg-[var(--lg-coral)]/30 text-white animate-pulse hover:bg-[var(--lg-coral)]/40'
              : isRunning
                ? 'bg-[var(--lg-sage)]/30 text-white hover:bg-[var(--lg-sage)]/40'
                : isPaused
                  ? 'bg-[var(--lg-gold)]/25 text-white hover:bg-[var(--lg-gold)]/35'
                  : 'text-white/82 hover:bg-white/10 hover:text-white'
          }`}
        >
          <BilliardBallIcon className="h-6 w-6 shrink-0" />
          {!collapsed && <span className="flex-1 text-left">Mesa de billar</span>}
        </button>
      ) : (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-sm transition ${
            isFinished
              ? 'border-rose-400 bg-rose-50/90'
              : isRunning
                ? 'border-emerald-300 bg-emerald-50/75'
                : isPaused
                  ? 'border-amber-300 bg-amber-50/75'
                  : 'border-slate-200/80 bg-white'
          }`}
        >
          <div className="flex flex-wrap items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                isFinished
                  ? 'bg-rose-600 text-white shadow-xs'
                  : isRunning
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
                  Regresivo
                </span>
                {hourlyRate > 0 && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                    {formatMoney(hourlyRate, config)} / h
                  </span>
                )}
                {isFinished ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white animate-pulse">
                    ¡Tiempo terminado!
                  </span>
                ) : isRunning ? (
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
                <span
                  className={`font-mono text-sm font-extrabold tracking-tight ${
                    isFinished ? 'text-rose-700' : 'text-slate-900'
                  }`}
                >
                  {formatStopwatch(remainingMs)}
                </span>
                {remainingMs > 0 && (
                  <span className="font-semibold text-slate-500">
                    (restante: {formatDurationHuman(remainingMs)})
                  </span>
                )}
                {estimatedEndTime && (
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <Clock className="h-3.5 w-3.5" />
                    Fin aprox: {estimatedEndTime}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {timer.status === 'idle' && (
              <button
                type="button"
                onClick={openStartOrExtendModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
              >
                <Play className="h-3.5 w-3.5" />
                Inicio
              </button>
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
                  onClick={openStartOrExtendModal}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:opacity-95"
                >
                  <PlusCircle className="h-4 w-4" />
                  Agregar horas y cobrar
                </button>
                <button
                  type="button"
                  onClick={resetTimer}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Liberar
                </button>
              </>
            )}

            {isPaused && (
              <>
                <button
                  type="button"
                  onClick={resumeTimer}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  Reanudar
                </button>
                <button
                  type="button"
                  onClick={openStartOrExtendModal}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:opacity-95"
                >
                  <PlusCircle className="h-4 w-4" />
                  + Horas
                </button>
                <button
                  type="button"
                  onClick={resetTimer}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Liberar
                </button>
              </>
            )}

            {isFinished && (
              <>
                <button
                  type="button"
                  onClick={openStartOrExtendModal}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  Nuevo inicio
                </button>
                <button
                  type="button"
                  onClick={resetTimer}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Liberar mesa
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <Modal
        open={panelModalOpen}
        onClose={() => setPanelModalOpen(false)}
        theme={theme}
        title="Mesa de billar"
        subtitle={
          hourlyRate > 0
            ? `Cronómetro regresivo · ${formatMoney(hourlyRate, config)} / h`
            : 'Cronómetro regresivo'
        }
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div
            className={`rounded-[18px] border p-4 text-center ${
              isFinished
                ? 'border-[var(--lg-coral)]/70 bg-[var(--lg-coral-soft)]'
                : isRunning
                  ? 'border-[var(--lg-sage)]/40 bg-[var(--lg-sage-soft)]'
                  : isPaused
                    ? 'border-[var(--lg-gold)]/70 bg-[var(--lg-gold-soft)]'
                    : 'border-[var(--lg-border)] bg-[var(--lg-cream)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl text-white ${
                    isFinished
                      ? 'bg-[var(--lg-coral)]'
                      : isRunning
                        ? 'bg-[var(--lg-sage)]'
                        : isPaused
                          ? 'bg-[var(--lg-gold)] text-[var(--lg-ink)]'
                          : 'bg-[var(--lg-petrol)]'
                  }`}
                >
                  <BilliardBallIcon className="h-5 w-5" />
                </div>
                <span className="text-sm font-extrabold text-[var(--lg-ink)]">Estado actual</span>
              </div>

              {isFinished ? (
                <span className="rounded-full bg-[var(--lg-coral)] px-3 py-1 text-xs font-extrabold text-white animate-pulse">
                  ¡Tiempo terminado!
                </span>
              ) : isRunning ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--lg-sage)] px-3 py-1 text-xs font-extrabold text-white">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                  En uso
                </span>
              ) : isPaused ? (
                <span className="rounded-full bg-[var(--lg-gold)] px-3 py-1 text-xs font-extrabold text-[var(--lg-ink)]">
                  Pausada
                </span>
              ) : (
                <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-[var(--lg-muted)]">
                  Libre
                </span>
              )}
            </div>

            <p
              className={`mt-4 font-mono text-4xl font-extrabold tracking-wider ${
                isFinished ? 'text-[var(--lg-coral-dark)]' : 'text-[var(--lg-petrol)]'
              }`}
            >
              {formatStopwatch(remainingMs)}
            </p>

            {(isRunning || isPaused) && (
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/80">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    progressPct <= 15
                      ? 'bg-[var(--lg-coral)]'
                      : isPaused
                        ? 'bg-[var(--lg-gold)]'
                        : 'bg-[var(--lg-sage)]'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}

            <p className="mt-2 text-xs font-semibold text-[var(--lg-muted)]">
              {isFinished
                ? 'El tiempo contratado ha finalizado.'
                : isRunning || isPaused
                  ? `Restante: ${formatDurationHuman(remainingMs)}${
                      estimatedEndTime ? ` · Fin aprox: ${estimatedEndTime}` : ''
                    }`
                  : 'Pulsa Inicio para cobrar horas y arrancar el cronómetro.'}
            </p>
          </div>

          {timer.status === 'idle' && (
            <button
              type="button"
              onClick={openStartOrExtendModal}
              className="lg-btn-sage flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[16px] px-4 py-2.5 text-sm font-extrabold"
            >
              <Play className="h-4 w-4" />
              Inicio
            </button>
          )}

          {isRunning && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={pauseTimer}
                  className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[16px] bg-[var(--lg-gold)] px-3 py-2 text-xs font-extrabold text-[var(--lg-ink)] hover:opacity-90"
                >
                  <Pause className="h-4 w-4" />
                  Pausar
                </button>
                <button
                  type="button"
                  onClick={openStartOrExtendModal}
                  className="lg-btn-sage inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[16px] px-3 py-2 text-xs font-extrabold"
                >
                  <PlusCircle className="h-4 w-4" />
                  + Horas
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetTimer();
                  setPanelModalOpen(false);
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[14px] border border-[var(--lg-border)] bg-[var(--lg-cream)] py-2 text-xs font-bold text-[var(--lg-ink)] hover:bg-[var(--lg-coral-soft)] hover:text-[var(--lg-coral-dark)]"
              >
                <RotateCcw className="h-4 w-4" />
                Liberar mesa
              </button>
            </div>
          )}

          {isPaused && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={resumeTimer}
                  className="lg-btn-sage inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[16px] px-3 py-2 text-xs font-extrabold"
                >
                  <Play className="h-4 w-4" />
                  Seguir
                </button>
                <button
                  type="button"
                  onClick={openStartOrExtendModal}
                  className="lg-btn-petrol inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[16px] px-3 py-2 text-xs font-extrabold"
                >
                  <PlusCircle className="h-4 w-4" />
                  + Horas
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetTimer();
                  setPanelModalOpen(false);
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[14px] border border-[var(--lg-border)] bg-[var(--lg-cream)] py-2 text-xs font-bold text-[var(--lg-ink)] hover:bg-[var(--lg-coral-soft)] hover:text-[var(--lg-coral-dark)]"
              >
                <RotateCcw className="h-4 w-4" />
                Liberar mesa
              </button>
            </div>
          )}

          {isFinished && (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={openStartOrExtendModal}
                className="lg-btn-sage inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[16px] px-3 py-2 text-xs font-extrabold"
              >
                <Play className="h-4 w-4" />
                Nuevo inicio
              </button>
              <button
                type="button"
                onClick={() => {
                  resetTimer();
                  setPanelModalOpen(false);
                }}
                className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[16px] border border-[var(--lg-border)] bg-[var(--lg-cream)] px-3 py-2 text-xs font-bold text-[var(--lg-ink)] hover:bg-[var(--lg-coral-soft)]"
              >
                <RotateCcw className="h-4 w-4" />
                Liberar
              </button>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        theme={theme}
        title={isAddingExtraTime ? 'Agregar tiempo de billar y cobrar' : 'Iniciar y cobrar mesa de billar'}
        subtitle="Indica las horas a jugar y el monto a cobrar. El cronómetro regresivo arrancará al confirmar."
      >
        <form onSubmit={handleConfirmStartAndCharge} className="space-y-4">
          {/* Selección de horas */}
          <div>
            <label
              htmlFor="billiard-hours-input"
              className="block text-xs font-bold text-slate-700"
            >
              Horas contratadas *
            </label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {QUICK_HOURS.map((qh) => (
                <button
                  key={qh.value}
                  type="button"
                  onClick={() => handleHoursChange(qh.value)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                    String(hoursInput) === qh.value
                      ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50'
                  }`}
                >
                  {qh.label}
                </button>
              ))}
            </div>
            <div className="relative mt-2">
              <input
                id="billiard-hours-input"
                type="number"
                min="0.1"
                max="24"
                step="any"
                required
                value={hoursInput}
                onChange={(e) => handleHoursChange(e.target.value)}
                placeholder="Ej: 1, 1.5, 2"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-4 pr-16 text-base font-extrabold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                horas
              </span>
            </div>
          </div>

          {/* Monto a cobrar */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="billiard-direct-amount"
                className="block text-xs font-bold text-slate-700"
              >
                Monto a cobrar ({currencySymbol}) *
              </label>
              {rateLocked && (
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Tarifa fija: {formatMoney(hourlyRate, config)} / h
                </span>
              )}
            </div>
            <div className="relative mt-1.5">
              <input
                id="billiard-direct-amount"
                type="number"
                min="0.01"
                step="0.01"
                autoFocus={!rateLocked}
                disabled={rateLocked}
                readOnly={rateLocked}
                required
                value={rateLocked ? (hoursValid ? String(parsedAmount) : '') : amountInput}
                onChange={(e) => {
                  if (rateLocked) return;
                  setAmountInput(e.target.value);
                  if (error) setError('');
                }}
                placeholder="0.00"
                className={`w-full rounded-xl border py-2.5 pl-4 pr-16 text-lg font-extrabold focus:outline-none ${
                  rateLocked
                    ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-700'
                    : 'border-slate-300 bg-white text-slate-900 focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20'
                }`}
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                {currencySymbol}
              </span>
            </div>

            {rateLocked ? (
              <p className="mt-1.5 text-[11px] font-medium text-slate-500">
                {hoursValid
                  ? `Cálculo automático: ${parsedHours} h × ${formatMoney(hourlyRate, config)} = ${formatMoney(parsedAmount, config)}`
                  : 'Indica las horas contratadas para calcular el importe automáticamente.'}
              </p>
            ) : (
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
            )}
          </div>

          {/* Dinero entregado */}
          <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="billiard-cash-received"
                className="text-xs font-semibold text-slate-700"
              >
                Dinero entregado
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!amountValid}
                  onClick={() => {
                    if (!amountValid) return;
                    setCashReceived(parsedAmount.toFixed(2));
                    if (error) setError('');
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Exacto
                </button>
                <input
                  id="billiard-cash-received"
                  type="number"
                  min="0"
                  step="0.01"
                  value={cashReceived}
                  onChange={(e) => {
                    setCashReceived(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="0.00"
                  className="w-28 rounded-lg border border-slate-200 px-2.5 py-1.5 text-right text-sm font-bold text-slate-900 focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Cambio a devolver:</span>
              <strong className="text-sm text-emerald-700">
                {formatMoney(changeAmount, config)}
              </strong>
            </div>

            {amountValid && !cashOk && (
              <p
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                  cashReceived.trim() === ''
                    ? 'bg-amber-50 text-amber-800'
                    : 'bg-rose-50 text-rose-700'
                }`}
              >
                {cashReceived.trim() === ''
                  ? 'Selecciona o escribe el dinero entregado para activar la venta.'
                  : `Faltan ${formatMoney(roundCurrency(parsedAmount - (parsedCashReceived || 0)), config)} para cubrir el total.`}
              </p>
            )}
          </div>

          {/* Nombre y apellido obligatorio */}
          <div>
            <label
              htmlFor="billiard-note-input"
              className="block text-xs font-bold text-slate-700"
            >
              Nombre y apellido *
            </label>
            <input
              id="billiard-note-input"
              type="text"
              required
              maxLength={80}
              value={noteInput}
              onChange={(e) => {
                setNoteInput(e.target.value);
                if (error) setError('');
              }}
              placeholder="Ej: Carlos Pérez"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/15"
            />
          </div>

          {/* Vista previa */}
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-3.5 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900">
                Renta Mesa de Billar ·{' '}
                {hoursValid ? formatHoursHuman(parsedHours) : '0 h'}
              </span>
              <span className="text-sm font-extrabold text-emerald-700">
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
              disabled={submitting}
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !amountValid || !hoursValid || !cashOk || !customerNameValid}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45 ${
                isSage ? 'min-h-[44px] rounded-[14px] lg-btn-sage' : 'rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600'
              }`}
            >
              <Banknote className="h-3.5 w-3.5" />
              {submitting
                ? 'Registrando venta...'
                : isAddingExtraTime
                  ? 'Cobrar y sumar horas'
                  : 'Cobrar e iniciar'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal de ticket confirmado */}
      <Modal
        open={Boolean(saleResult)}
        onClose={() => setSaleResult(null)}
        theme={theme}
        title={saleResult ? `Ticket ${saleResult.sale.numeroTicket} registrado` : ''}
        subtitle={
          saleResult
            ? `Cobro sumado al turno actual: ${formatMoney(saleResult.sale.total, config)}`
            : ''
        }
      >
        {saleResult && (
          <div className="space-y-5 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-8 w-8" />
            </div>

            <div className="flex flex-wrap justify-center gap-3">
              <a
                href={saleResult.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md"
              >
                <FileText className="h-4 w-4" />
                Ver / Imprimir PDF
              </a>
              <button
                type="button"
                onClick={() => setSaleResult(null)}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-emerald-700"
              >
                Listo
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
