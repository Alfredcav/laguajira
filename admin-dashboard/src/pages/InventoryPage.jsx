import { useState, useMemo } from 'react';
import { Boxes, DollarSign, AlertTriangle, PackageX, Search, FileText, RefreshCw } from 'lucide-react';
import KpiCard from '../components/ui/KpiCard';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';
import { formatDateEs, formatMoney, initialsOf, roundCurrency } from '../utils/format';

function statusOf(p) {
  if (!p.controlarStock) return 'Sin control';
  if (p.stock <= 0) return 'Agotado';
  if (p.stock <= (p.stockMinimo ?? 5)) return 'Stock bajo';
  return 'Disponible';
}

export default function InventoryPage({ products, movements, config, onAdjustStock, onRefresh }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [modalTarget, setModalTarget] = useState(null);
  const [modalMode, setModalMode] = useState('entrada');
  const [modalQty, setModalQty] = useState('');
  const [modalReason, setModalReason] = useState('');

  const tracked = products.filter((p) => p.controlarStock);
  const totalUnits = tracked.reduce((s, p) => s + Number(p.stock || 0), 0);
  const totalValue = tracked.reduce(
    (s, p) => roundCurrency(s + Number(p.precio || 0) * Math.max(0, Number(p.stock || 0))),
    0
  );
  const lowCount = tracked.filter((p) => p.stock > 0 && p.stock <= (p.stockMinimo ?? 5)).length;
  const outCount = tracked.filter((p) => p.stock <= 0).length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const st = statusOf(p);
      const matchFilter =
        filter === 'all' ||
        (filter === 'low' && st === 'Stock bajo') ||
        (filter === 'out' && st === 'Agotado') ||
        (filter === 'untracked' && st === 'Sin control');
      const matchText =
        !q || p.producto.toLowerCase().includes(q) || (p.categoria || '').toLowerCase().includes(q);
      return matchFilter && matchText;
    });
  }, [products, search, filter]);

  const openModal = (p, mode) => {
    setModalTarget(p);
    setModalMode(mode);
    setModalQty(mode === 'ajuste' ? String(p.controlarStock ? p.stock : 0) : '');
    setModalReason('');
  };

  const handleApply = async (e) => {
    e.preventDefault();
    if (!modalTarget) return;
    const ok = await onAdjustStock(modalTarget.id, {
      mode: modalMode,
      cantidad: Number(modalQty),
      motivo: modalReason.trim()
    });
    if (ok) setModalTarget(null);
  };

  const tipoLabel = {
    entrada: 'Entrada',
    salida: 'Salida',
    ajuste: 'Ajuste',
    venta: 'Venta'
  };

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Artículos con Stock"
          value={tracked.length}
          growth={`${Math.round((totalUnits + Number.EPSILON) * 1000) / 1000} uds`}
          positive
          subtitle="en existencia"
          icon={Boxes}
          accent="blue"
        />
        <KpiCard
          title="Valor del Inventario"
          value={formatMoney(totalValue, config)}
          growth="precio venta"
          positive
          subtitle="stock valorado"
          icon={DollarSign}
          accent="purple"
        />
        <KpiCard
          title="Stock Bajo"
          value={lowCount}
          growth={lowCount > 0 ? 'Reponer' : 'Saludable'}
          positive={lowCount === 0}
          subtitle="por debajo del mínimo"
          icon={AlertTriangle}
          accent="indigo"
        />
        <KpiCard
          title="Agotados"
          value={outCount}
          growth={outCount > 0 ? 'Sin stock' : 'Todo disponible'}
          positive={outCount === 0}
          subtitle="requieren reposición"
          icon={PackageX}
          accent="emerald"
        />
      </div>

      {/* Stock Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Existencias de productos</h2>
            <p className="text-xs text-slate-500">
              Las ventas descuentan stock automáticamente al emitirse el ticket.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar producto..."
                className="rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'low', label: 'Stock bajo' },
                { id: 'out', label: 'Agotados' },
                { id: 'untracked', label: 'Sin control' }
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    filter === f.id
                      ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-3">Producto</th>
                <th className="px-3 py-3 text-right">Precio</th>
                <th className="px-3 py-3">Estado</th>
                <th className="px-3 py-3 text-right">Stock actual</th>
                <th className="px-3 py-3 text-right">Mínimo</th>
                <th className="px-3 py-3 text-right">Valor</th>
                <th className="py-3 pl-3 text-right">Movimientos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
                    No hay artículos con este filtro.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const st = statusOf(p);
                  const unit = p.unidad || 'ud.';
                  const val = p.controlarStock
                    ? formatMoney(roundCurrency(Number(p.precio) * Math.max(0, Number(p.stock))), config)
                    : '—';
                  return (
                    <tr key={p.id} className="transition hover:bg-slate-50/80">
                      <td className="py-3.5 pr-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-xs font-bold text-slate-400">
                            {p.imagen ? (
                              <img src={p.imagen} alt={p.producto} className="h-full w-full object-cover" />
                            ) : (
                              initialsOf(p.producto)
                            )}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900">{p.producto}</p>
                            {p.categoria && <p className="text-xs text-slate-400">{p.categoria}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-right">
                        <p className="font-medium text-slate-700">{formatMoney(p.precio, config)}</p>
                        <p className="text-[11px] text-slate-400">
                          Costo: {formatMoney(p.precioCosto ?? 0, config)}
                        </p>
                      </td>
                      <td className="px-3 py-3.5"><Badge>{st}</Badge></td>
                      <td className="px-3 py-3.5 text-right font-bold text-slate-900">
                        {p.controlarStock ? `${p.stock} ${unit}` : '—'}
                      </td>
                      <td className="px-3 py-3.5 text-right text-xs text-slate-500">
                        {p.controlarStock ? `${p.stockMinimo ?? 5} ${unit}` : '—'}
                      </td>
                      <td className="px-3 py-3.5 text-right font-medium text-slate-700">{val}</td>
                      <td className="py-3.5 pl-3">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openModal(p, 'entrada')}
                            className="rounded-lg bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-100"
                          >
                            + Entrada
                          </button>
                          <button
                            type="button"
                            disabled={!p.controlarStock || p.stock <= 0}
                            onClick={() => openModal(p, 'salida')}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          >
                            - Salida
                          </button>
                          <button
                            type="button"
                            onClick={() => openModal(p, 'ajuste')}
                            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100"
                          >
                            Ajustar
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Movements Log (PDF export) */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Historial de movimientos</h2>
            <p className="text-xs text-slate-500">
              Registro de entradas, salidas, ajustes y descuentos por venta
            </p>
          </div>
          <div className="flex gap-2">
            <a
              href="/api/export/inventario.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileText className="h-3.5 w-3.5 text-violet-600" />
              Descargar PDF
            </a>
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Actualizar
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-3">Fecha y hora</th>
                <th className="px-3 py-3">Producto</th>
                <th className="px-3 py-3">Tipo</th>
                <th className="px-3 py-3 text-right">Movimiento</th>
                <th className="px-3 py-3 text-right">Anterior</th>
                <th className="px-3 py-3 text-right">Nuevo</th>
                <th className="py-3 pl-3">Motivo / Ref.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {movements.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm text-slate-400">
                    Aún no hay movimientos registrados.
                  </td>
                </tr>
              ) : (
                movements.slice(0, 150).map((m) => {
                  const pos = Number(m.cantidad) >= 0;
                  const lbl = tipoLabel[m.tipo] || m.tipo;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-3 text-xs text-slate-500">{formatDateEs(m.fecha)}</td>
                      <td className="px-3 py-3 font-semibold text-slate-900">{m.producto}</td>
                      <td className="px-3 py-3"><Badge>{lbl}</Badge></td>
                      <td className={`px-3 py-3 text-right font-bold ${pos ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {pos && Number(m.cantidad) > 0 ? `+${m.cantidad}` : m.cantidad}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-500">{m.stockAnterior}</td>
                      <td className="px-3 py-3 text-right font-semibold text-slate-800">{m.stockNuevo}</td>
                      <td className="py-3 pl-3 text-xs text-slate-500">{m.motivo || m.referencia || '—'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Adjust Stock Modal */}
      <Modal
        open={Boolean(modalTarget)}
        onClose={() => setModalTarget(null)}
        title={
          modalMode === 'entrada'
            ? 'Registrar entrada de stock'
            : modalMode === 'salida'
              ? 'Registrar salida / merma'
              : 'Ajustar stock exacto'
        }
        subtitle={
          modalTarget
            ? `${modalTarget.producto} — Stock actual: ${modalTarget.controlarStock ? modalTarget.stock : 0} ${modalTarget.unidad || 'ud.'}`
            : ''
        }
        maxWidth="max-w-md"
      >
        <form onSubmit={handleApply} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {modalMode === 'entrada'
                ? 'Cantidad que entra'
                : modalMode === 'salida'
                  ? 'Cantidad que sale'
                  : 'Nuevo stock total'}
            </label>
            <input
              type="number"
              min="0"
              step="any"
              required
              autoFocus
              value={modalQty}
              onChange={(e) => setModalQty(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Motivo (opcional)</label>
            <input
              type="text"
              maxLength={120}
              value={modalReason}
              onChange={(e) => setModalReason(e.target.value)}
              placeholder="Ej: Compra a proveedor, merma, conteo físico..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalTarget(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Aplicar movimiento
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
