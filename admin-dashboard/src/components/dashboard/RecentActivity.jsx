import { useState, useMemo } from 'react';
import { Receipt, ArrowDownToLine, ArrowUpFromLine, AlertTriangle } from 'lucide-react';
import { formatDateEs, formatMoney } from '../../utils/format';

export default function RecentActivity({ sales, movements, products, config, onNavigate }) {
  const [filter, setFilter] = useState('all');

  const items = useMemo(() => {
    const saleItems = sales.slice(0, 8).map((s) => ({
      id: `sale-${s.id}`,
      type: 'sale',
      fecha: s.fecha,
      title: `Venta ${s.numeroTicket}`,
      detail: `${formatMoney(s.total, config)} · ${s.items.length} ${s.items.length === 1 ? 'línea' : 'líneas'}`,
      tab: 'orders'
    }));

    const movItems = movements
      .filter((m) => m.tipo !== 'venta')
      .slice(0, 8)
      .map((m) => ({
        id: `mov-${m.id}`,
        type: 'inventory',
        fecha: m.fecha,
        title: `${m.tipo === 'entrada' ? 'Entrada' : m.tipo === 'salida' ? 'Salida' : 'Ajuste'}: ${m.producto}`,
        detail: `${Number(m.cantidad) > 0 ? '+' : ''}${m.cantidad} (${m.motivo || 'Inventario'})`,
        tab: 'inventory'
      }));

    const alertItems = products
      .filter((p) => p.controlarStock && p.stock <= (p.stockMinimo ?? 5))
      .slice(0, 6)
      .map((p) => ({
        id: `alert-${p.id}`,
        type: 'alert',
        fecha: p.actualizadoEn || new Date().toISOString(),
        title: p.stock <= 0 ? `Agotado: ${p.producto}` : `Stock bajo: ${p.producto}`,
        detail: `Disponible: ${p.stock} ${p.unidad || 'ud.'}`,
        tab: 'inventory'
      }));

    const combined = [...alertItems, ...saleItems, ...movItems].sort(
      (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
    );
    return filter === 'all' ? combined : combined.filter((i) => i.type === filter);
  }, [sales, movements, products, config, filter]);

  const iconFor = (type) => {
    if (type === 'alert') return { Icon: AlertTriangle, cls: 'bg-amber-50 text-amber-600' };
    if (type === 'inventory') return { Icon: ArrowDownToLine, cls: 'bg-emerald-50 text-emerald-600' };
    return { Icon: Receipt, cls: 'bg-violet-50 text-violet-600' };
  };

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Actividad Reciente</h2>
          <p className="text-xs text-slate-500">Ventas, inventario y alertas</p>
        </div>

        <div className="flex flex-wrap gap-1">
          {[
            { id: 'all', label: 'Todo' },
            { id: 'sale', label: 'Ventas' },
            { id: 'inventory', label: 'Stock' },
            { id: 'alert', label: 'Alertas' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                filter === tab.id
                  ? 'bg-violet-100 text-violet-700'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 space-y-2.5">
        {items.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">Sin actividad registrada aún.</p>
        ) : (
          items.slice(0, 6).map((act) => {
            const { Icon, cls } = iconFor(act.type);
            return (
              <button
                key={act.id}
                type="button"
                onClick={() => onNavigate?.(act.tab)}
                className="flex w-full items-start gap-3 rounded-xl p-2 text-left transition hover:bg-slate-50"
              >
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${cls}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-800">{act.title}</p>
                  <p className="truncate text-xs text-slate-500">{act.detail}</p>
                </div>
                <span className="shrink-0 text-[11px] font-medium text-slate-400">
                  {formatDateEs(act.fecha).split(',')[1] || formatDateEs(act.fecha)}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
