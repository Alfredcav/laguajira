import { useMemo, useState } from 'react';
import {
  Layers,
  DollarSign,
  AlertTriangle,
  PackageX,
  Search,
  FileText,
  RefreshCw,
  Plus,
  Pencil,
  Trash2
} from 'lucide-react';
import KpiCard from '../components/ui/KpiCard';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';
import { formatDateEs, formatMoney, roundCurrency } from '../utils/format';

function statusOf(item) {
  if (item.stock <= 0) return 'Agotado';
  if (item.stock <= (item.stockMinimo ?? 0)) return 'Stock bajo';
  return 'Disponible';
}

const MOV_LABELS = {
  entrada: 'Entrada',
  salida: 'Salida',
  merma: 'Merma',
  desperdicio: 'Desperdicio',
  ajuste: 'Ajuste',
  consumo_venta: 'Venta',
  devolucion: 'Devolución'
};

const UNIT_OPTIONS = [
  { value: 'kg', label: 'Kilogramos (kg)' },
  { value: 'g', label: 'Gramos (g)' },
  { value: 'libra', label: 'Libras (libra)' },
  { value: 'ml', label: 'Mililitros (ml)' },
  { value: 'ud.', label: 'Unidades (ud.)' }
];

function normalizeUnitValue(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'u' || v === 'ud' || v === 'uds' || v === 'unidad' || v === 'unidades') return 'ud.';
  return UNIT_OPTIONS.some((o) => o.value === v) ? v : 'kg';
}

const EMPTY_FORM = {
  codigo: '',
  nombre: '',
  categoria: '',
  unidadMedida: 'kg',
  precioCosto: '',
  stock: '',
  stockMinimo: '0',
  activo: true
};

export default function ElaborationInventoryPage({
  ingredients = [],
  movements = [],
  config,
  canManageCatalog = true,
  onSaveIngredient,
  onDeleteIngredient,
  onAdjustIngredient,
  onRefresh
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  // Modal crear/editar insumo
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [savingForm, setSavingForm] = useState(false);

  // Modal movimiento stock
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustMode, setAdjustMode] = useState('entrada');
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [savingAdjust, setSavingAdjust] = useState(false);

  const totalCostValue = ingredients.reduce(
    (s, item) =>
      roundCurrency(s + Number(item.precioCosto || 0) * Math.max(0, Number(item.stock || 0))),
    0
  );
  const lowCount = ingredients.filter(
    (item) => item.stock > 0 && item.stock <= (item.stockMinimo ?? 0)
  ).length;
  const outCount = ingredients.filter((item) => item.stock <= 0).length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredients.filter((item) => {
      const st = statusOf(item);
      const matchFilter =
        filter === 'all' ||
        (filter === 'low' && st === 'Stock bajo') ||
        (filter === 'out' && st === 'Agotado');
      const matchText =
        !q ||
        item.nombre.toLowerCase().includes(q) ||
        item.codigo.toLowerCase().includes(q) ||
        (item.categoria || '').toLowerCase().includes(q);
      return matchFilter && matchText;
    });
  }, [ingredients, search, filter]);

  const openNewForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (item) => {
    setEditingId(item.id);
    setFormError('');
    setForm({
      codigo: item.codigo || '',
      nombre: item.nombre || '',
      categoria: item.categoria || '',
      unidadMedida: normalizeUnitValue(item.unidadMedida),
      precioCosto: String(item.precioCosto ?? 0),
      stock: String(item.stock ?? 0),
      stockMinimo: String(item.stockMinimo ?? 0),
      activo: item.activo !== false
    });
    setFormOpen(true);
  };

  const handleSubmitForm = async (e) => {
    e.preventDefault();
    if (savingForm) return;
    const trimmedName = form.nombre.trim();
    if (!trimmedName) {
      setFormError('El nombre del insumo es obligatorio.');
      return;
    }
    const duplicateName = ingredients.find(
      (item) =>
        item.id !== editingId &&
        String(item.nombre || '').trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicateName) {
      setFormError(
        `Ya existe un insumo llamado "${duplicateName.nombre}". No se puede repetir el mismo nombre.`
      );
      return;
    }
    setFormError('');
    setSavingForm(true);
    try {
      const payload = {
        codigo: form.codigo.trim(),
        nombre: trimmedName,
        categoria: form.categoria.trim(),
        unidadMedida: normalizeUnitValue(form.unidadMedida),
        precioCosto: Number(form.precioCosto) || 0,
        stockMinimo: Number(form.stockMinimo) || 0,
        activo: form.activo,
        ...(!editingId ? { stock: Number(form.stock) || 0 } : {})
      };
      const ok = await onSaveIngredient(editingId, payload);
      if (ok) {
        setFormOpen(false);
        setEditingId(null);
        setForm(EMPTY_FORM);
        setFormError('');
      }
    } finally {
      setSavingForm(false);
    }
  };

  const openAdjustModal = (item, mode) => {
    setAdjustTarget(item);
    setAdjustMode(mode);
    setAdjustQty(mode === 'ajuste' ? String(item.stock ?? 0) : '');
    setAdjustReason('');
  };

  const handleSubmitAdjust = async (e) => {
    e.preventDefault();
    if (!adjustTarget || savingAdjust) return;
    setSavingAdjust(true);
    try {
      const ok = await onAdjustIngredient(adjustTarget.id, {
        mode: adjustMode,
        cantidad: Number(adjustQty),
        motivo: adjustReason.trim()
      });
      if (ok) setAdjustTarget(null);
    } finally {
      setSavingAdjust(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Insumos de Elaboración"
          value={ingredients.length}
          growth="independiente"
          positive
          subtitle="separado del inventario físico"
          icon={Layers}
          accent="blue"
        />
        <KpiCard
          title="Valor del Inventario"
          value={formatMoney(totalCostValue, config)}
          growth="a precio coste"
          positive
          subtitle="materias primas en cocina"
          icon={DollarSign}
          accent="purple"
        />
        <KpiCard
          title="Stock Bajo"
          value={lowCount}
          growth={lowCount > 0 ? 'Reponer' : 'Saludable'}
          positive={lowCount === 0}
          subtitle="en o bajo el mínimo"
          icon={AlertTriangle}
          accent="indigo"
        />
        <KpiCard
          title="Agotados"
          value={outCount}
          growth={outCount > 0 ? 'Sin stock' : 'Disponible'}
          positive={outCount === 0}
          subtitle="requieren entrada"
          icon={PackageX}
          accent="emerald"
        />
      </div>

      {/* Tabla de insumos del Inventario de Elaboración */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Inventario de Elaboración (Insumos y Materias Primas)
            </h2>
            <p className="text-xs text-slate-500">
              Inventario independiente del inventario físico · Se descuenta automáticamente al preparar recetas en TPV o Restaurante.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar insumo o código..."
                className="rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs focus:border-violet-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex gap-1">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'low', label: 'Stock bajo' },
                { id: 'out', label: 'Agotados' }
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

            {canManageCatalog && (
              <button
                type="button"
                onClick={openNewForm}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95"
              >
                <Plus className="h-3.5 w-3.5" />
                Nuevo insumo
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-3">Insumo</th>
                <th className="px-3 py-3 text-right">Coste ud.</th>
                <th className="px-3 py-3">Estado</th>
                <th className="px-3 py-3 text-right">Existencias</th>
                <th className="px-3 py-3 text-right">Mínimo</th>
                <th className="px-3 py-3 text-right">Valor</th>
                <th className="py-3 pl-3 text-right">Movimientos / Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
                    {ingredients.length === 0
                      ? 'Aún no has creado insumos en el Inventario de Elaboración. Pulsa "+ Nuevo insumo" para comenzar.'
                      : 'No hay insumos que coincidan con este filtro.'}
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const st = statusOf(item);
                  const val = roundCurrency(
                    Number(item.precioCosto || 0) * Math.max(0, Number(item.stock || 0))
                  );
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="py-3.5 pr-3">
                        <p className="font-semibold text-slate-900">
                          {item.nombre}{' '}
                          <span className="font-mono text-[11px] text-slate-400">({item.codigo})</span>
                        </p>
                        {item.categoria && <p className="text-xs text-slate-400">{item.categoria}</p>}
                      </td>
                      <td className="px-3 py-3.5 text-right font-medium text-slate-700">
                        {formatMoney(item.precioCosto, config)} / {item.unidadMedida || 'kg'}
                      </td>
                      <td className="px-3 py-3.5">
                        <Badge>{st}</Badge>
                      </td>
                      <td className="px-3 py-3.5 text-right font-bold text-slate-900">
                        {item.stock} {item.unidadMedida || 'kg'}
                      </td>
                      <td className="px-3 py-3.5 text-right text-xs text-slate-500">
                        {item.stockMinimo} {item.unidadMedida || 'kg'}
                      </td>
                      <td className="px-3 py-3.5 text-right font-medium text-slate-700">
                        {formatMoney(val, config)}
                      </td>
                      <td className="py-3.5 pl-3">
                        <div className="flex flex-wrap justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openAdjustModal(item, 'entrada')}
                            className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            + Entrada
                          </button>
                          <button
                            type="button"
                            disabled={item.stock <= 0}
                            onClick={() => openAdjustModal(item, 'merma')}
                            className="rounded-lg bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-40"
                          >
                            Merma
                          </button>
                          <button
                            type="button"
                            disabled={item.stock <= 0}
                            onClick={() => openAdjustModal(item, 'desperdicio')}
                            className="rounded-lg bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-40"
                          >
                            Desperd.
                          </button>
                          <button
                            type="button"
                            onClick={() => openAdjustModal(item, 'ajuste')}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                          >
                            Ajustar
                          </button>
                          {canManageCatalog && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditForm(item)}
                                title="Editar insumo"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-violet-700"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteIngredient(item)}
                                title="Eliminar insumo"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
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

      {/* Historial de movimientos */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Historial de movimientos de Elaboración
            </h2>
            <p className="text-xs text-slate-500">
              Entradas, salidas, mermas, desperdicios, ajustes y consumos automáticos por receta
            </p>
          </div>
          <div className="flex gap-2">
            <a
              href="/api/elaboration/movements/pdf"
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
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-3">Fecha y hora</th>
                <th className="px-3 py-3">Insumo</th>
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
                    Aún no hay movimientos registrados en el Inventario de Elaboración.
                  </td>
                </tr>
              ) : (
                movements.slice(0, 150).map((m) => {
                  const pos = Number(m.cantidad) >= 0;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-3 text-xs text-slate-500">{formatDateEs(m.fecha)}</td>
                      <td className="px-3 py-3 font-semibold text-slate-900">
                        {m.ingredienteNombre || m.productoNombre}
                      </td>
                      <td className="px-3 py-3">
                        <Badge>{MOV_LABELS[m.tipo] || m.tipo}</Badge>
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-bold ${
                          pos ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {pos && Number(m.cantidad) > 0 ? `+${m.cantidad}` : m.cantidad}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-500">{m.stockAnterior}</td>
                      <td className="px-3 py-3 text-right font-semibold text-slate-800">
                        {m.stockNuevo}
                      </td>
                      <td className="py-3 pl-3 text-xs text-slate-500">
                        {m.motivo || m.referencia || '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Nuevo / Editar Insumo */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Editar insumo de elaboración' : 'Nuevo insumo de elaboración'}
        subtitle="Pertenece exclusivamente al Inventario de Elaboración (no aparece en el inventario físico de venta)."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmitForm} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">Nombre *</label>
              <input
                type="text"
                required
                autoFocus
                value={form.nombre}
                onChange={(e) => {
                  setForm({ ...form, nombre: e.target.value });
                  if (formError) setFormError('');
                }}
                placeholder="Ej: Harina de trigo, Queso mozzarella, Pollo..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Código</label>
              <input
                type="text"
                value={form.codigo}
                onChange={(e) => setForm({ ...form, codigo: e.target.value })}
                placeholder="Automático (INS-...)"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Categoría (opcional)</label>
              <input
                type="text"
                value={form.categoria}
                onChange={(e) => setForm({ ...form, categoria: e.target.value })}
                placeholder="Ej: Carnes, Lácteos, Secos..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Unidad de medida *
              </label>
              <select
                value={form.unidadMedida}
                onChange={(e) => setForm({ ...form, unidadMedida: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus:border-violet-500 focus:outline-none"
              >
                {UNIT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Coste por {form.unidadMedida} ({config?.currencySymbol || 'CUP'}) *
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.precioCosto}
                onChange={(e) => setForm({ ...form, precioCosto: e.target.value })}
                placeholder="0.00"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold"
              />
            </div>

            {!editingId && (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Existencias iniciales ({form.unidadMedida})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                  placeholder="0"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Stock mínimo ({form.unidadMedida})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={form.stockMinimo}
                onChange={(e) => setForm({ ...form, stockMinimo: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingForm}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              {savingForm ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Crear insumo'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Entrada / Salida / Merma / Desperdicio / Ajuste */}
      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={
          adjustMode === 'entrada'
            ? 'Registrar entrada de insumo'
            : adjustMode === 'salida'
              ? 'Registrar salida de insumo'
              : adjustMode === 'merma'
                ? 'Registrar merma'
                : adjustMode === 'desperdicio'
                  ? 'Registrar desperdicio'
                  : 'Ajustar existencias exactas'
        }
        subtitle={
          adjustTarget
            ? `${adjustTarget.nombre} — Actual: ${adjustTarget.stock} ${adjustTarget.unidadMedida || 'kg'}`
            : ''
        }
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmitAdjust} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {adjustMode === 'entrada'
                ? `Cantidad que entra (${adjustTarget?.unidadMedida || 'kg'})`
                : adjustMode === 'ajuste'
                  ? `Nuevo stock exacto (${adjustTarget?.unidadMedida || 'kg'})`
                  : `Cantidad a descontar (${adjustTarget?.unidadMedida || 'kg'})`}
            </label>
            <input
              type="number"
              min={adjustMode === 'ajuste' ? '0' : '0.001'}
              step="any"
              required
              autoFocus
              value={adjustQty}
              onChange={(e) => setAdjustQty(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Motivo (opcional)</label>
            <input
              type="text"
              maxLength={140}
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder="Ej: Compra a proveedor, merma de cocción, conteo..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAdjustTarget(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingAdjust}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              {savingAdjust ? 'Guardando...' : 'Aplicar movimiento'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
