import { BellRing, PlayCircle, StopCircle, AlertTriangle, ArrowRight } from 'lucide-react';
import Modal from '../ui/Modal';
import { formatDateEs, formatMoney } from '../../utils/format';

export default function ShiftRequestAlertModal({
  alerts = [],
  config,
  onDismiss,
  onOpenRequests
}) {
  if (!Array.isArray(alerts) || alerts.length === 0) return null;

  const isSingle = alerts.length === 1;
  const first = alerts[0];
  const singleTitle =
    first.kind === 'close'
      ? '¡Solicitud de cierre de turno!'
      : first.rechazoCajera
        ? '¡Inventario asignado rechazado!'
        : '¡Solicitud de inicio de turno!';

  return (
    <Modal
      open={alerts.length > 0}
      onClose={onDismiss}
      title={isSingle ? singleTitle : `¡${alerts.length} nuevas solicitudes de turno!`}
      subtitle={
        isSingle
          ? `${first.nombreCompleto || first.usuario} · ${formatDateEs(first.creadoEn)}`
          : 'Revisa y atiende las solicitudes pendientes desde la sección Solicitudes.'
      }
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div
          className={`flex items-center gap-3 rounded-2xl border p-3.5 ${
            isSingle && first.kind === 'close'
              ? 'border-rose-200 bg-rose-50'
              : isSingle && first.rechazoCajera
                ? 'border-amber-200 bg-amber-50'
                : 'border-violet-200 bg-violet-50'
          }`}
        >
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm animate-bounce ${
              isSingle && first.kind === 'close'
                ? 'bg-rose-600'
                : isSingle && first.rechazoCajera
                  ? 'bg-amber-500'
                  : 'bg-violet-600'
            }`}
          >
            <BellRing className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-slate-900">
              {isSingle
                ? first.kind === 'close'
                  ? `${first.nombreCompleto} solicitó finalizar su turno y envió el cuadre de caja`
                  : first.rechazoCajera
                    ? `${first.nombreCompleto} rechazó el inventario asignado`
                    : `${first.nombreCompleto} solicitó iniciar turno en caja`
                : 'Hay nuevas solicitudes de inicio/cierre de turno esperando tu revisión'}
            </p>
            <p className="text-xs text-slate-600">
              Pulsa &ldquo;Ir a Solicitudes&rdquo; para gestionar la solicitud ahora.
            </p>
          </div>
        </div>

        <div className="max-h-72 space-y-2.5 overflow-y-auto pr-0.5">
          {alerts.map((req) => {
            const isClose = req.kind === 'close';
            const isRejectedInv = !isClose && Boolean(req.rechazoCajera);
            return (
              <div
                key={`${req.kind}-${req.id}`}
                className={`rounded-2xl border-2 bg-white p-3.5 shadow-xs space-y-2 ${
                  isClose
                    ? 'border-rose-200'
                    : isRejectedInv
                      ? 'border-amber-200'
                      : 'border-violet-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold text-white ${
                        isClose
                          ? 'bg-rose-600'
                          : isRejectedInv
                            ? 'bg-amber-500'
                            : 'bg-violet-600'
                      }`}
                    >
                      {isClose ? (
                        <StopCircle className="h-3.5 w-3.5" />
                      ) : isRejectedInv ? (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      ) : (
                        <PlayCircle className="h-3.5 w-3.5" />
                      )}
                      {isClose
                        ? 'Cierre de turno'
                        : isRejectedInv
                          ? 'Inventario rechazado'
                          : 'Inicio de turno'}
                    </span>
                    <span className="text-sm font-extrabold text-slate-900">
                      {req.nombreCompleto}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">{formatDateEs(req.creadoEn)}</span>
                </div>

                {isClose && (
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs">
                    <div>
                      <p className="text-[10px] text-slate-500">Contado</p>
                      <p className="font-bold text-slate-900">
                        {formatMoney(req.dineroContado || 0, config)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Esperado</p>
                      <p className="font-bold text-slate-700">
                        {formatMoney(req.totalEsperado || 0, config)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Diferencia</p>
                      <p
                        className={`font-bold ${
                          Number(req.diferencia || 0) === 0
                            ? 'text-emerald-700'
                            : 'text-rose-600'
                        }`}
                      >
                        {formatMoney(req.diferencia || 0, config)}
                      </p>
                    </div>
                  </div>
                )}

                {isRejectedInv && req.rechazoCajera?.motivo && (
                  <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900">
                    Motivo: {req.rechazoCajera.motivo}
                  </p>
                )}

                {req.notasCajero && (
                  <p className="text-xs text-slate-600">
                    <strong>Nota:</strong> {req.notasCajero}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Entendido
          </button>
          {onOpenRequests && (
            <button
              type="button"
              autoFocus
              onClick={onOpenRequests}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95"
            >
              Ir a Solicitudes
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
