import { BellRing, Receipt, UtensilsCrossed } from 'lucide-react';
import Modal from '../ui/Modal';
import { formatMoney } from '../../utils/format';

export default function BillRequestAlertModal({
  alerts = [],
  config,
  onDismiss,
  onOpenAccount,
  theme = 'default'
}) {
  if (!Array.isArray(alerts) || alerts.length === 0) return null;

  const isSage = theme === 'sage';
  const isSingle = alerts.length === 1;
  const first = alerts[0];

  return (
    <Modal
      open={alerts.length > 0}
      onClose={onDismiss}
      theme={theme}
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
        <div
          className={`flex items-center gap-3 rounded-2xl border p-3.5 ${
            isSage
              ? 'border-[var(--lg-gold)]/70 bg-[var(--lg-gold-soft)]'
              : 'border-amber-200 bg-amber-50'
          }`}
        >
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm animate-bounce ${
              isSage ? 'bg-[var(--lg-petrol)]' : 'bg-amber-500'
            }`}
          >
            <BellRing className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className={`text-sm font-extrabold ${isSage ? 'text-[var(--lg-ink)]' : 'text-amber-950'}`}>
              {isSingle
                ? `${first.camareroNombre || 'El camarero'} solicitó el cobro de ${first.mesaNombre}`
                : 'Se recibieron nuevas solicitudes de cobro desde el salón'}
            </p>
            <p className={`text-xs ${isSage ? 'text-[var(--lg-muted)]' : 'text-amber-800'}`}>
              Pulsa &ldquo;Ir a cobrar&rdquo; para revisar lo consumido y procesar el pago.
            </p>
          </div>
        </div>

        <div className="max-h-72 space-y-2.5 overflow-y-auto pr-0.5">
          {alerts.map((acc) => (
            <div
              key={acc.id}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-3.5 shadow-xs ${
                isSage ? 'border-[var(--lg-border)]' : 'border-2 border-amber-200'
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                      isSage
                        ? 'bg-[var(--lg-gold-soft)] text-[var(--lg-gold-dark)]'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    <UtensilsCrossed className="h-3 w-3" />
                    {acc.mesaNombre}
                  </span>
                  <span
                    className={`font-mono text-xs font-bold ${
                      isSage ? 'text-[var(--lg-petrol)]' : 'text-violet-700'
                    }`}
                  >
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
                    className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-[14px] px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 ${
                      isSage ? 'lg-btn-sage' : 'bg-gradient-to-r from-emerald-600 to-teal-600'
                    }`}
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
            className={`min-h-[42px] rounded-[14px] border px-4 py-2 text-xs font-semibold ${
              isSage
                ? 'border-[var(--lg-border)] bg-[var(--lg-cream)] text-[var(--lg-ink)] hover:bg-[var(--lg-petrol-soft)]'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Entendido
          </button>
        </div>
      </div>
    </Modal>
  );
}
