import { useState, useMemo, useRef } from 'react';
import { RefreshCw, Clock, Plus, Trash2, AlertCircle, Filter, X, Calendar } from 'lucide-react';
import SalesTable from '../components/dashboard/SalesTable';
import ShiftElapsedClock from '../components/ui/ShiftElapsedClock';
import Modal from '../components/ui/Modal';
import { formatDateEs, formatMoney, roundCurrency } from '../utils/format';

function toLocalDateKey(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getTodayDateKey() {
  return toLocalDateKey(new Date().toISOString());
}

function formatDateKeyEs(dateKey) {
  if (!dateKey) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(y, m - 1, d).toLocaleDateString('es-ES', {
    weekday: 'short',
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });
}

function formatTimeEs(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

export default function OrdersPage({
  sales,
  products = [],
  config,
  shiftState,
  onEditSale,
  onRefresh
}) {
  const activeShift = shiftState?.activeShift;
  const shiftHistory = shiftState?.history || [];
  const dateInputRef = useRef(null);

  const allShifts = useMemo(
    () => [
      ...(activeShift ? [{ ...activeShift, isCurrentActive: true }] : []),
      ...shiftHistory
    ],
    [activeShift, shiftHistory]
  );

  const [selectedDate, setSelectedDate] = useState('');
  const [selectedShiftId, setSelectedShiftId] = useState('');

  const shiftsForSelectedDate = useMemo(() => {
    if (!selectedDate) return allShifts;
    return allShifts.filter(
      (sh) =>
        toLocalDateKey(sh.fechaInicio) === selectedDate ||
        (sh.fechaFin && toLocalDateKey(sh.fechaFin) === selectedDate)
    );
  }, [allShifts, selectedDate]);

  const visibleHistoryShifts = useMemo(() => {
    if (!selectedDate) return shiftHistory.slice(0, 10);
    return shiftsForSelectedDate;
  }, [selectedDate, shiftHistory, shiftsForSelectedDate]);

  const selectedShift = useMemo(
    () => allShifts.find((sh) => sh.id === selectedShiftId) || null,
    [allShifts, selectedShiftId]
  );

  const isDateFilterActive = Boolean(selectedDate);
  const isShiftFilterActive = Boolean(selectedShiftId);
  const isAnyFilterActive = isDateFilterActive || isShiftFilterActive;

  const visibleSales = useMemo(() => {
    if (isShiftFilterActive) {
      return sales.filter((s) => s.turnoId === selectedShiftId);
    }
    if (isDateFilterActive) {
      const shiftIdsOfDay = new Set(shiftsForSelectedDate.map((sh) => sh.id));
      return sales.filter(
        (s) =>
          (s.turnoId && shiftIdsOfDay.has(s.turnoId)) ||
          toLocalDateKey(s.fecha) === selectedDate
      );
    }
    return sales;
  }, [sales, isShiftFilterActive, selectedShiftId, isDateFilterActive, selectedDate, shiftsForSelectedDate]);

  const totalAmount = visibleSales.reduce(
    (sum, s) => roundCurrency(sum + Number(s.total || 0)),
    0
  );

  const handleDateChange = (nextDate) => {
    setSelectedDate(nextDate);
    setSelectedShiftId('');
  };

  const handleClearFilters = () => {
    setSelectedDate('');
    setSelectedShiftId('');
  };

  const [editingSale, setEditingSale] = useState(null);
  const [editItems, setEditItems] = useState([]);
  const [editPayMethod, setEditPayMethod] = useState('efectivo');
  const [editCashReceived, setEditCashReceived] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [addProdId, setAddProdId] = useState('');
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const openEditSale = (sale) => {
    setEditingSale(sale);
    setEditItems(
      (sale.items || []).map((item, idx) => ({
        key: `${item.id || item.producto}-${idx}`,
        id: item.id || null,
        producto: item.producto,
        descripcion: item.descripcion || '',
        precio: Number(item.precio || 0),
        cantidad: Number(item.cantidad || 1)
      }))
    );
    const pay = ['efectivo', 'tarjeta', 'transferencia', 'otro'].includes(sale.metodoPago)
      ? sale.metodoPago
      : 'efectivo';
    setEditPayMethod(pay);
    setEditCashReceived(
      pay === 'efectivo'
        ? String(sale.efectivoRecibido !== null && sale.efectivoRecibido !== undefined ? sale.efectivoRecibido : sale.total)
        : ''
    );
    setEditNotes(sale.notas || '');
    setAddProdId(products[0]?.id || '');
    setEditError('');
  };

  const editNewTotal = useMemo(
    () =>
      editItems.reduce(
        (sum, item) => roundCurrency(sum + Number(item.precio || 0) * Math.max(0, Number(item.cantidad || 0))),
        0
      ),
    [editItems]
  );

  const handleQtyChange = (key, rawVal) => {
    setEditError('');
    setEditItems((prev) =>
      prev.map((item) => (item.key === key ? { ...item, cantidad: rawVal } : item))
    );
  };

  const handlePriceChange = (key, rawVal) => {
    setEditError('');
    setEditItems((prev) =>
      prev.map((item) => (item.key === key ? { ...item, precio: rawVal } : item))
    );
  };

  const handleRemoveItem = (key) => {
    setEditError('');
    setEditItems((prev) => prev.filter((item) => item.key !== key));
  };

  const handleAddProduct = () => {
    const prod = products.find((p) => p.id === addProdId);
    if (!prod) return;
    setEditError('');
    setEditItems((prev) => {
      const existing = prev.find((i) => i.id && i.id === prod.id);
      if (existing) {
        return prev.map((i) =>
          i.id === prod.id ? { ...i, cantidad: Number(i.cantidad || 0) + 1 } : i
        );
      }
      return [
        ...prev,
        {
          key: `${prod.id}-${Date.now()}`,
          id: prod.id,
          producto: prod.producto,
          descripcion: prod.descripcion || '',
          precio: Number(prod.precio || 0),
          cantidad: 1
        }
      ];
    });
  };

  const parsedEditCash = editCashReceived.trim() === '' ? null : Number(editCashReceived);
  const editItemsValid =
    editItems.length > 0 &&
    editItems.every((i) => {
      const q = Number(i.cantidad);
      const p = Number(i.precio);
      return Number.isFinite(q) && q > 0 && Number.isFinite(p) && p >= 0;
    });
  const editCashValid =
    editPayMethod !== 'efectivo' ||
    (parsedEditCash !== null && Number.isFinite(parsedEditCash) && parsedEditCash >= editNewTotal);
  const editChange =
    editPayMethod === 'efectivo' && parsedEditCash !== null && Number.isFinite(parsedEditCash)
      ? Math.max(0, roundCurrency(parsedEditCash - editNewTotal))
      : 0;

  const handleSubmitEdit = async (e) => {
    e.preventDefault();
    if (!editingSale || !editItemsValid || !editCashValid || !onEditSale) return;
    setEditError('');
    setSavingEdit(true);
    try {
      await onEditSale(editingSale.id, {
        items: editItems.map((i) => ({
          id: i.id,
          producto: i.producto,
          descripcion: i.descripcion,
          precio: Number(i.precio),
          cantidad: Number(i.cantidad)
        })),
        metodoPago: editPayMethod,
        efectivoRecibido: editPayMethod === 'efectivo' ? parsedEditCash : null,
        notas: editNotes.trim()
      });
      setEditingSale(null);
    } catch (err) {
      setEditError(err.message || 'No se pudo actualizar la venta.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {isShiftFilterActive
                ? 'Ventas del turno'
                : isDateFilterActive
                  ? 'Ventas del día'
                  : 'Ventas guardadas'}
            </p>
            <p className="text-2xl font-bold text-slate-900">{visibleSales.length}</p>
          </div>
          <div className="hidden h-8 w-px bg-slate-200 sm:block" />
          <div>
            <p className="text-xs font-medium text-slate-500">
              {isShiftFilterActive
                ? 'Importe del turno'
                : isDateFilterActive
                  ? 'Importe del día'
                  : 'Importe acumulado'}
            </p>
            <p className="text-2xl font-bold text-violet-700">{formatMoney(totalAmount, config)}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            onClick={() => dateInputRef.current?.showPicker?.()}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              isDateFilterActive
                ? 'border-violet-400 bg-violet-50 text-violet-900 shadow-xs'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Calendar className="h-4 w-4 text-violet-600 shrink-0" />
            <input
              ref={dateInputRef}
              type="date"
              value={selectedDate}
              onChange={(e) => handleDateChange(e.target.value)}
              aria-label="Seleccionar día en el almanaque"
              className="cursor-pointer bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => handleDateChange(getTodayDateKey())}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              selectedDate === getTodayDateKey()
                ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Hoy
          </button>

          {isAnyFilterActive && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" />
              Limpiar
            </button>
          )}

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

      {isAnyFilterActive && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-200 bg-violet-50/70 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            {isDateFilterActive && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-2.5 py-1 text-[11px] font-bold text-white">
                <Calendar className="h-3 w-3" />
                {formatDateKeyEs(selectedDate)}
              </span>
            )}
            <span className="font-bold text-violet-900">
              {isDateFilterActive ? 'Turnos del día:' : 'Filtro por turno:'}
            </span>
            {shiftsForSelectedDate.length > 0 ? (
              <select
                value={selectedShiftId}
                onChange={(e) => setSelectedShiftId(e.target.value)}
                className="rounded-xl border border-violet-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-violet-500 focus:outline-none"
              >
                {isDateFilterActive && (
                  <option value="">
                    Todos los turnos del día ({shiftsForSelectedDate.length})
                  </option>
                )}
                {shiftsForSelectedDate.map((sh) => (
                  <option key={sh.id} value={sh.id}>
                    {sh.isCurrentActive ? 'Turno activo — ' : ''}
                    {sh.nombreCompleto} ({formatTimeEs(sh.fechaInicio)}
                    {sh.fechaFin ? ` - ${formatTimeEs(sh.fechaFin)}` : ' - en curso'})
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-medium text-slate-600">
                No hay turnos registrados en esta fecha.
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleClearFilters}
            className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-100"
          >
            <X className="h-3.5 w-3.5" />
            Ver todas las ventas
          </button>
        </div>
      )}

      {/* Turno activo y registro de turnos */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Clock className="h-4 w-4 text-violet-600" />
            <h2 className="text-base font-bold text-slate-900">
              {isDateFilterActive
                ? `Turnos del ${formatDateKeyEs(selectedDate)}`
                : 'Turnos de Caja'}
            </h2>
            {isDateFilterActive && (
              <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-bold text-violet-800">
                {shiftsForSelectedDate.length}{' '}
                {shiftsForSelectedDate.length === 1 ? 'turno' : 'turnos'}
              </span>
            )}
          </div>

          {activeShift && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs">
              <span>
                En turno: <strong>{activeShift.nombreCompleto}</strong> ({activeShift.ventasCount || 0} ventas ·{' '}
                {formatMoney(activeShift.totalVendido || 0, config)})
              </span>
              <ShiftElapsedClock startedAt={activeShift.fechaInicio} />
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(toLocalDateKey(activeShift.fechaInicio));
                  setSelectedShiftId(activeShift.id);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <Filter className="h-3.5 w-3.5" />
                Ver ventas
              </button>
            </div>
          )}
        </div>

        {visibleHistoryShifts.length === 0 ? (
          <p className="text-xs text-slate-400">
            {isDateFilterActive
              ? `No se registraron turnos el ${formatDateKeyEs(selectedDate)}.`
              : activeShift
                ? 'No hay turnos finalizados todavía.'
                : 'Aún no se han registrado turnos de caja.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 font-semibold uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">Cajera / Usuario</th>
                  <th className="px-3 py-2">Inicio</th>
                  <th className="px-3 py-2">Fin</th>
                  <th className="px-3 py-2 text-right">Inicio caja</th>
                  <th className="px-3 py-2">Chequeo inicial</th>
                  <th className="px-3 py-2 text-right">Ventas</th>
                  <th className="py-2 pl-3 text-right">Total vendido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleHistoryShifts.map((sh) => {
                  const chk = sh.chequeoInventario;
                  const chkText = !chk
                    ? '—'
                    : chk.conDiferencias > 0
                      ? `${chk.totalArticulos} art. (${chk.conDiferencias} dif.)`
                      : `${chk.totalArticulos} art. OK`;
                  const isSelected = selectedShiftId === sh.id;
                  return (
                    <tr
                      key={sh.id}
                      onClick={() => setSelectedShiftId(isSelected ? '' : sh.id)}
                      title="Haz clic para filtrar las ventas de este turno"
                      className={`cursor-pointer transition ${
                        isSelected ? 'bg-violet-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 pr-3 font-semibold text-slate-800">
                        {sh.nombreCompleto}
                        {sh.isCurrentActive && (
                          <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            Activo
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500">{formatDateEs(sh.fechaInicio)}</td>
                      <td className="px-3 py-2.5 text-slate-500">
                        {sh.fechaFin ? formatDateEs(sh.fechaFin) : 'En curso'}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-700">{formatMoney(sh.fondoInicial || 0, config)}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            !chk
                              ? 'bg-slate-100 text-slate-500'
                              : chk.conDiferencias > 0
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {chkText}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-700">{sh.ventasCount || 0}</td>
                      <td className="py-2.5 pl-3 text-right font-bold text-slate-900">{formatMoney(sh.totalVendido || 0, config)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <SalesTable
        sales={visibleSales}
        config={config}
        pageSize={10}
        title={
          selectedShift
            ? `Ventas del turno · ${selectedShift.nombreCompleto}`
            : isDateFilterActive
              ? `Ventas del ${formatDateKeyEs(selectedDate)}`
              : 'Historial de Ventas y Tickets PDF'
        }
        onEditSale={onEditSale ? openEditSale : null}
      />

      {/* Modal edición de venta para Administrador */}
      <Modal
        open={Boolean(editingSale)}
        onClose={() => setEditingSale(null)}
        title={editingSale ? `Editar venta ${editingSale.numeroTicket}` : ''}
        subtitle={
          editingSale
            ? `Registrada el ${formatDateEs(editingSale.fecha)} · Total anterior: ${formatMoney(editingSale.total, config)}`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {editingSale && (
          <form onSubmit={handleSubmitEdit} className="space-y-4">
            <p className="text-xs text-slate-500">
              Al guardar, se ajustará automáticamente el inventario, el acumulado del turno y el ticket PDF para que la cajera continúe con el día.
            </p>

            {editError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{editError}</span>
              </div>
            )}

            <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {editItems.length === 0 ? (
                <p className="py-6 text-center text-xs text-rose-600">
                  La venta debe tener al menos un artículo.
                </p>
              ) : (
                editItems.map((item) => {
                  const sub = roundCurrency(Number(item.precio || 0) * Math.max(0, Number(item.cantidad || 0)));
                  return (
                    <div key={item.key} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">{item.producto}</p>
                        <p className="text-xs text-slate-500">Subtotal: {formatMoney(sub, config)}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold uppercase text-slate-400">Cant.</label>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            required
                            value={item.cantidad}
                            onChange={(e) => handleQtyChange(item.key, e.target.value)}
                            className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right text-xs font-bold text-slate-900 focus:border-violet-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold uppercase text-slate-400">Precio</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            required
                            value={item.precio}
                            onChange={(e) => handlePriceChange(item.key, e.target.value)}
                            className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right text-xs font-bold text-slate-900 focus:border-violet-500 focus:outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.key)}
                          title="Quitar artículo"
                          className="mt-4 rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {products.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                <select
                  value={addProdId}
                  onChange={(e) => setAddProdId(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-violet-500 focus:outline-none"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.producto} ({formatMoney(p.precio, config)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddProduct}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Agregar artículo
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Método de pago</label>
                <div className="mt-1 grid grid-cols-4 gap-1.5">
                  {[
                    { id: 'efectivo', label: 'Efectivo' },
                    { id: 'tarjeta', label: 'Tarjeta' },
                    { id: 'transferencia', label: 'Transf.' },
                    { id: 'otro', label: 'Otro' }
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setEditPayMethod(m.id);
                        if (m.id === 'efectivo' && editCashReceived.trim() === '') {
                          setEditCashReceived(editNewTotal.toFixed(2));
                        }
                      }}
                      className={`rounded-xl px-2 py-1.5 text-xs font-semibold transition ${
                        editPayMethod === m.id
                          ? 'bg-[#0B1221] text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {editPayMethod === 'efectivo' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Dinero recibido ({config?.currencySymbol || 'CUP'}) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={editNewTotal}
                    step="0.01"
                    required
                    value={editCashReceived}
                    onChange={(e) => {
                      setEditError('');
                      setEditCashReceived(e.target.value);
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-900 focus:border-violet-500 focus:outline-none"
                  />
                  {!editCashValid && (
                    <p className="mt-1 text-[11px] font-semibold text-rose-600">
                      Debe ser al menos {formatMoney(editNewTotal, config)}.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Notas / motivo de corrección</label>
              <input
                type="text"
                maxLength={140}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Ej: Corrección de cantidad en turno..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs">
              <div>
                <p className="text-slate-500">Total anterior</p>
                <p className="mt-0.5 text-sm font-bold text-slate-700">{formatMoney(editingSale.total, config)}</p>
              </div>
              <div>
                <p className="text-slate-500">Nuevo total</p>
                <p className="mt-0.5 text-sm font-bold text-violet-700">{formatMoney(editNewTotal, config)}</p>
              </div>
              <div>
                <p className="text-slate-500">Cambio</p>
                <p className="mt-0.5 text-sm font-bold text-emerald-700">
                  {editPayMethod === 'efectivo' ? formatMoney(editChange, config) : '—'}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingSale(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!editItemsValid || !editCashValid || savingEdit}
                className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {savingEdit ? 'Guardando cambios...' : 'Guardar cambios y actualizar PDF'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
