import { BellRing, ChefHat, Wine, CheckCircle2, ExternalLink } from 'lucide-react';
import Modal from '../ui/Modal';

export default function ReadyOrderAlertModal({
  alerts = [],
  onDismiss,
  onOpenKds,
  theme = 'default'
}) {
  if (!Array.isArray(alerts) || alerts.length === 0) return null;

  const isSage = theme === 'sage';
  const isSingle = alerts.length === 1;
  const first = alerts[0];
  const isFirstBar = first?.destinoKds === 'bar';
  const allDirectCounter = alerts.every((o) => o?.origen === 'tpv' || !o?.accountId);

  return (
    <Modal
      open={alerts.length > 0}
      onClose={onDismiss}
      title={isSingle ? '¡Orden lista para entregar!' : `¡${alerts.length} órdenes listas para entregar!`}
      subtitle={
        isSingle
          ? `${first.mesaNombre}${first.areaNombre ? ` · ${first.areaNombre}` : ''} · ${first.numeroComanda}`
          : allDirectCounter
            ? 'Tus pedidos solicitados en Caja ya están listos para entregar.'
            : 'Tus pedidos ya están listos para recoger y llevar a la mesa.'
      }
      maxWidth="max-w-lg"
      theme={theme}
    >
      <div className="space-y-4">
        <div
          className={`flex items-center gap-3 rounded-2xl border p-3.5 ${
            isSage
              ? 'border-[var(--lg-sage)]/35 bg-[var(--lg-sage-soft)]'
              : 'border-emerald-200 bg-emerald-50'
          }`}
        >
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm animate-bounce ${
              isSage ? 'bg-[var(--lg-sage)]' : 'bg-emerald-600'
            }`}
          >
            <BellRing className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className={`text-sm font-extrabold ${isSage ? 'text-[var(--lg-ink)]' : 'text-emerald-950'}`}>
              {isSingle
                ? `${isFirstBar ? 'Bar (KDS)' : 'Cocina (KDS)'} marcó la orden como Lista`
                : 'Cocina / Bar marcaron tus órdenes como Listas'}
            </p>
            <p className={`text-xs ${isSage ? 'text-[var(--lg-muted)]' : 'text-emerald-800'}`}>
              {allDirectCounter
                ? 'La elaboración ha terminado. Ya puedes entregar el pedido al cliente en Caja / Barra.'
                : 'Ya puedes pasar a recoger y servir en la mesa correspondiente.'}
            </p>
          </div>
        </div>

        <div className="max-h-80 space-y-2.5 overflow-y-auto pr-0.5">
          {alerts.map((ord) => {
            const isBar = ord.destinoKds === 'bar';
            return (
              <div
                key={ord.id}
                className={`rounded-2xl border-2 p-3.5 shadow-xs ${
                  isBar ? 'border-fuchsia-200 bg-fuchsia-50/40' : 'border-amber-200 bg-amber-50/40'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-white ${
                        isBar ? 'bg-fuchsia-600' : 'bg-amber-500'
                      }`}
                    >
                      {isBar ? <Wine className="h-3.5 w-3.5" /> : <ChefHat className="h-3.5 w-3.5" />}
                      {isBar ? 'Bar (KDS)' : 'Cocina (KDS)'}
                    </span>
                    <span className="text-base font-extrabold text-slate-900">
                      {ord.mesaNombre}
                    </span>
                    {ord.areaNombre && (
                      <span className="text-xs font-medium text-slate-500">({ord.areaNombre})</span>
                    )}
                  </div>
                  <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700 border border-slate-200">
                    {ord.numeroComanda}
                  </span>
                </div>

                <ul className="mt-2.5 space-y-1.5">
                  {(ord.items || []).map((it) => (
                    <li key={it.id} className="flex items-start justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <span className="font-bold text-slate-900">
                          {it.cantidad}× {it.productoNombre}
                        </span>
                        {it.observaciones && (
                          <p className="mt-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
                            OBS: {it.observaciones}
                          </p>
                        )}
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isSage
                            ? 'bg-[var(--lg-sage-soft)] text-[var(--lg-petrol)]'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Listo
                      </span>
                    </li>
                  ))}
                </ul>

                {onOpenKds && (
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => onOpenKds(isBar ? 'bar' : 'cocina')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Ver en {isBar ? 'Bar (KDS)' : 'Cocina (KDS)'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            autoFocus
            onClick={onDismiss}
            className={`w-full rounded-xl px-5 py-2.5 text-sm font-extrabold text-white shadow-md hover:opacity-95 sm:w-auto ${
              isSage
                ? 'lg-btn-sage min-h-[48px] rounded-[16px]'
                : 'bg-gradient-to-r from-emerald-600 to-teal-600'
            }`}
          >
            Entendido
          </button>
        </div>
      </div>
    </Modal>
  );
}
