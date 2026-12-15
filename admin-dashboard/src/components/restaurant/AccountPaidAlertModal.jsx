import { CheckCircle2, Receipt, UtensilsCrossed } from 'lucide-react';
import Modal from '../ui/Modal';
import { formatMoney } from '../../utils/format';

export default function AccountPaidAlertModal({
  alerts = [],
  config,
  onDismiss,
  onGoToTables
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
          ? '¡Cuenta cobrada en caja!'
          : `¡${alerts.length} cuentas cobradas en caja!`
      }
      subtitle={
        isSingle
          ? `${first.mesaNombre || 'Mesa'}${first.areaNombre ? ` · ${first.areaNombre}` : ''}${first.numeroCuenta ? ` · ${first.numeroCuenta}` : ''}`
          : 'La caja finalizó el cobro y liberó estas cuentas.'
      }
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-emerald-950">
              {isSingle
                ? `${first.mesaNombre || 'La mesa'} ya fue cobrada por ${first.cobradoPor || 'Caja'}`
                : 'Las siguientes cuentas ya fueron cobradas por Caja'}
            </p>
            <p className="text-xs text-emerald-800">
              La cuenta quedó cerrada y la mesa está lista en el inicio de mesas.
            </p>
          </div>
        </div>

        <div className="max-h-72 space-y-2.5 overflow-y-auto pr-0.5">
          {alerts.map((acc) => (
            <div
              key={acc.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-emerald-200 bg-white p-3.5 shadow-xs"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                    <UtensilsCrossed className="h-3 w-3" />
                    {acc.mesaNombre || 'Mesa'}
                  </span>
                  {acc.numeroCuenta && (
                    <span className="font-mono text-xs font-bold text-violet-700">
                      {acc.numeroCuenta}
                      {acc.etiqueta ? ` · ${acc.etiqueta}` : ''}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {acc.areaNombre ? `${acc.areaNombre} · ` : ''}
                  {acc.numeroTicket ? `Ticket ${acc.numeroTicket}` : 'Pago registrado'}
                  {acc.cobradoPor ? ` · ${acc.cobradoPor}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-sm font-extrabold text-emerald-800">
                <Receipt className="h-4 w-4 text-emerald-600" />
                {formatMoney(acc.total || 0, config)}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onGoToTables || onDismiss}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95"
          >
            <UtensilsCrossed className="h-3.5 w-3.5" />
            Ir al inicio de mesas
          </button>
        </div>
      </div>
    </Modal>
  );
}
