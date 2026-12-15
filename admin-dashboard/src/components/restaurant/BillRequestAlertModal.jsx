import { BellRing, Receipt, UtensilsCrossed } from 'lucide-react';
import Modal from '../ui/Modal';
import { formatMoney } from '../../utils/format';

export default function BillRequestAlertModal({
  alerts = [],
  config,
  onDismiss,
  onOpenAccount
}) {
  if (!Array.isArray(alerts) || alerts.length === 0) return null;

  const isSingle = alerts.length === 1;
  const first = alerts[0];

  return (
    <Modal
      open={alerts.length > 0}
      onClose={onDismiss}
      title={
        isSingle
          ? '¡Solicitud de cobro de mesa!'
          : `¡${alerts.length} solicitudes de cobro pendientes!`
      }
      subtitle={
        isSingle
          ? `${first.mesaNombre}${first.areaNombre ? ` · ${first.areaNombre}` : ''} · ${first.numeroCuenta}`
          : 'Hay mesas esperando para pagar su cuenta.'
      }
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-sm animate-bounce">
            <BellRing className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-amber-950">
              {isSingle
                ? `${first.camareroNombre || 'El camarero'} solicitó el cobro de ${first.mesaNombre}`
                : 'Se recibieron nuevas solicitudes de cobro desde el salón'}
            </p>
            <p className="text-xs text-amber-800">
              Pulsa &ldquo;Ir a cobrar&rdquo; para revisar lo consumido y procesar el pago.
            </p>
          </div>
        </div>

        <div className="max-h-72 space-y-2.5 overflow-y-auto pr-0.5">
          {alerts.map((acc) => (
            <div
              key={acc.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber-200 bg-white p-3.5 shadow-xs"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                    <UtensilsCrossed className="h-3 w-3" />
                    {acc.mesaNombre}
                  </span>
                  <span className="font-mono text-xs font-bold text-violet-700">
                    {acc.numeroCuenta} · {acc.etiqueta || 'Principal'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {acc.areaNombre ? `${acc.areaNombre} · ` : ''}
                  {acc.activeItemsCount || 0}{' '}
                  {acc.activeItemsCount === 1 ? 'ítem' : 'ítems'}
                  {acc.camareroNombre ? ` · ${acc.camareroNombre}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="text-base font-extrabold text-slate-900">
                  {formatMoney(acc.total, config)}
                </span>
                {onOpenAccount && (
                  <button
                    type="button"
                    onClick={() => onOpenAccount(acc.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    Ir a cobrar
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Entendido
          </button>
        </div>
      </div>
    </Modal>
  );
}
