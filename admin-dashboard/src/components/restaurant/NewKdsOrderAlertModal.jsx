import { BellRing, ChefHat, Wine, ArrowRight } from 'lucide-react';
import Modal from '../ui/Modal';

export default function NewKdsOrderAlertModal({ alerts = [], onDismiss, onOpenKds }) {
  if (!Array.isArray(alerts) || alerts.length === 0) return null;

  const isSingle = alerts.length === 1;
  const first = alerts[0];
  const isBar = first?.destinoKds === 'bar';

  return (
    <Modal
      open={alerts.length > 0}
      onClose={onDismiss}
      title={
        isSingle
          ? isBar
            ? '¡Nueva comanda para Bar!'
            : '¡Nueva comanda para Cocina!'
          : `¡${alerts.length} nuevas comandas recibidas!`
      }
      subtitle={
        isSingle
          ? `${first.mesaNombre}${first.areaNombre ? ` · ${first.areaNombre}` : ''} · ${first.numeroComanda}`
          : 'Tienes pedidos nuevos pendientes de preparación.'
      }
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div
          className={`flex items-center gap-3 rounded-2xl border p-3.5 ${
            isBar ? 'border-fuchsia-200 bg-fuchsia-50' : 'border-amber-200 bg-amber-50'
          }`}
        >
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm animate-bounce ${
              isBar ? 'bg-fuchsia-600' : 'bg-amber-500'
            }`}
          >
            <BellRing className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-slate-900">
              {isSingle
                ? `${first.enviadoPor || 'El camarero'} envió una nueva comanda desde ${first.mesaNombre}`
                : 'Se recibieron nuevas comandas desde el salón'}
            </p>
            <p className="text-xs text-slate-600">
              Revisa los productos y pulsa &ldquo;Iniciar preparación&rdquo; en tu pantalla KDS.
            </p>
          </div>
        </div>

        <div className="max-h-72 space-y-2.5 overflow-y-auto pr-0.5">
          {alerts.map((ord) => {
            const ordBar = ord.destinoKds === 'bar';
            return (
              <div
                key={ord.id}
                className={`rounded-2xl border-2 bg-white p-3.5 shadow-xs ${
                  ordBar ? 'border-fuchsia-200' : 'border-amber-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold text-white ${
                        ordBar ? 'bg-fuchsia-600' : 'bg-amber-500'
                      }`}
                    >
                      {ordBar ? <Wine className="h-3.5 w-3.5" /> : <ChefHat className="h-3.5 w-3.5" />}
                      {ordBar ? 'Bar' : 'Cocina'}
                    </span>
                    <span className="text-sm font-extrabold text-slate-900">
                      {ord.mesaNombre}
                    </span>
                    {ord.areaNombre && (
                      <span className="text-xs text-slate-500">({ord.areaNombre})</span>
                    )}
                  </div>
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                    {ord.numeroComanda}
                  </span>
                </div>

                <ul className="mt-2 space-y-1.5">
                  {(ord.items || []).map((it) => (
                    <li key={it.id} className="text-sm">
                      <span className="font-bold text-slate-900">
                        {it.cantidad}× {it.productoNombre}
                      </span>
                      {it.observaciones && (
                        <p className="mt-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
                          OBS: {it.observaciones}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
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
          {onOpenKds && (
            <button
              type="button"
              autoFocus
              onClick={() => onOpenKds(isBar ? 'bar' : 'cocina')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 ${
                isBar
                  ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600'
                  : 'bg-gradient-to-r from-amber-500 to-orange-500'
              }`}
            >
              Ir a {isBar ? 'Bar (KDS)' : 'Cocina (KDS)'}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
