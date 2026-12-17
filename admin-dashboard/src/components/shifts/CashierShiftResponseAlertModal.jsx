import { BellRing, CheckCircle2, XCircle, ClipboardCheck, ArrowRight } from 'lucide-react';
import Modal from '../ui/Modal';
import { formatMoney } from '../../utils/format';

export default function CashierShiftResponseAlertModal({
  alerts = [],
  config,
  onDismiss,
  onOpenTpv,
  theme = 'default'
}) {
  if (!Array.isArray(alerts) || alerts.length === 0) return null;

  const isSage = theme === 'sage';
  const current = alerts[0];
  const isApprovedStart = current.type === 'start_approved';
  const isRejectedStart = current.type === 'start_rejected';
  const isApprovedClose = current.type === 'close_approved';
  const isRejectedClose = current.type === 'close_rejected';

  const title = isApprovedStart
    ? '¡Inventario asignado para tu turno!'
    : isRejectedStart
      ? 'Solicitud de inicio de turno rechazada'
      : isApprovedClose
        ? '¡Cierre de turno aprobado!'
        : 'Solicitud de cierre de turno rechazada';

  const isPositive = isApprovedStart || isApprovedClose;

  return (
    <Modal
      open={alerts.length > 0}
      onClose={onDismiss}
      title={title}
      subtitle="Respuesta del Administrador a tu solicitud de turno"
      maxWidth="max-w-md"
      theme={theme}
    >
      <div className="space-y-4">
        <div
          className={`flex items-start gap-3 rounded-2xl border p-3.5 ${
            isSage
              ? isPositive
                ? 'border-[var(--lg-sage)]/35 bg-[var(--lg-sage-soft)]'
                : 'border-[var(--lg-coral)]/50 bg-[var(--lg-coral-soft)]'
              : isPositive
                ? 'border-emerald-200 bg-emerald-50'
                : 'border-rose-200 bg-rose-50'
          }`}
        >
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm animate-bounce ${
              isSage
                ? isPositive
                  ? 'bg-[var(--lg-sage)]'
                  : 'bg-[var(--lg-coral)]'
                : isPositive
                  ? 'bg-emerald-600'
                  : 'bg-rose-600'
            }`}
          >
            {isApprovedStart ? (
              <ClipboardCheck className="h-6 w-6" />
            ) : isApprovedClose ? (
              <CheckCircle2 className="h-6 w-6" />
            ) : isRejectedStart || isRejectedClose ? (
              <XCircle className="h-6 w-6" />
            ) : (
              <BellRing className="h-6 w-6" />
            )}
          </div>
          <div className="min-w-0">
            <p
              className={`text-sm font-extrabold ${
                isPositive ? 'text-emerald-950' : 'text-rose-950'
              }`}
            >
              {isApprovedStart &&
                'El Administrador asignó el inventario y habilitó tu inicio de turno.'}
              {isRejectedStart &&
                'El Administrador rechazó tu solicitud de inicio de turno.'}
              {isApprovedClose &&
                'El Administrador aprobó tu cuadre de caja y cerró tu turno correctamente.'}
              {isRejectedClose &&
                'El Administrador rechazó tu solicitud de cierre de turno.'}
            </p>
            <p
              className={`mt-1 text-xs ${
                isPositive ? 'text-emerald-800' : 'text-rose-800'
              }`}
            >
              {isApprovedStart &&
                'Revisa el inventario asignado en Caja (TPV) y pulsa "Aceptar inventario" para comenzar.'}
              {isRejectedStart &&
                'Puedes consultar con el Administrador y volver a enviar una solicitud.'}
              {isApprovedClose && 'Ya finalizó tu turno activo en caja.'}
              {isRejectedClose &&
                'Revisa las observaciones del Administrador y vuelve a enviar el cierre de caja.'}
            </p>
          </div>
        </div>

        {isApprovedStart && (
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
            <div>
              <p className="text-[11px] text-slate-500">Fondo inicial</p>
              <p className="font-bold text-slate-900">
                {formatMoney(current.fondoInicial || 0, config)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Artículos asignados</p>
              <p className="font-bold text-slate-900">
                {current.inventarioAsignado?.totalArticulos ?? 0} artículos
              </p>
            </div>
          </div>
        )}

        {current.notasAdmin && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
            <strong>Nota del Administrador:</strong> {current.notasAdmin}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onDismiss}
            className={`min-h-[42px] rounded-[14px] border px-4 py-2 text-xs font-semibold ${
              isSage
                ? 'border-[var(--lg-border)] bg-[var(--lg-cream)] text-[var(--lg-ink)] hover:bg-[var(--lg-petrol-soft)]'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Entendido
          </button>
          {(isApprovedStart || isRejectedClose) && onOpenTpv && (
            <button
              type="button"
              autoFocus
              onClick={onOpenTpv}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-[14px] px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 ${
                isSage ? 'lg-btn-sage' : 'bg-gradient-to-r from-violet-600 to-blue-600'
              }`}
            >
              Ir a Caja (TPV)
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
