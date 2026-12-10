import { useState, useMemo, useEffect } from 'react';
import {
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  FileText,
  Sparkles,
  CheckCircle2,
  PackagePlus,
  PlayCircle,
  StopCircle,
  AlertCircle,
  RefreshCw,
  Clock,
  ClipboardCheck,
  ArrowLeft
} from 'lucide-react';
import Modal from '../components/ui/Modal';
import ShiftElapsedClock from '../components/ui/ShiftElapsedClock';
import { formatDateEs, formatMoney, initialsOf, roundCurrency } from '../utils/format';

export default function TpvPage({
  products,
  config,
  cart,
  onAddToCart,
  onUpdateQty,
  onClearCart,
  onCompleteSale,
  onLoadSamples,
  onNavigate,
  canConfigure = true,
  currentUser,
  activeShift,
  onStartShift,
  onRecountShift,
  onEndShift,
  onRefreshShift
}) {
  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('Todas');
  const [paymentMethod, setPaymentMethod] = useState('efectivo');
  const [cashReceived, setCashReceived] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [saleResult, setSaleResult] = useState(null);

  const [shiftError, setShiftError] = useState('');
  const [startingShift, setStartingShift] = useState(false);
  const [shiftStep, setShiftStep] = useState('intro'); // 'intro' | 'check'
  const [countedMap, setCountedMap] = useState({});
  const [fondoInicial, setFondoInicial] = useState('0');
  const [checkSearch, setCheckSearch] = useState('');
  const [checkNotes, setCheckNotes] = useState('');

  const [recountModalOpen, setRecountModalOpen] = useState(false);
  const [recountMap, setRecountMap] = useState({});
  const [recountPaymentMethod, setRecountPaymentMethod] = useState('efectivo');
  const [recountNotes, setRecountNotes] = useState('');
  const [recountError, setRecountError] = useState('');
  const [savingRecount, setSavingRecount] = useState(false);
  const [recountResult, setRecountResult] = useState(null);

  const [endShiftModalOpen, setEndShiftModalOpen] = useState(false);
  const [endShiftCash, setEndShiftCash] = useState('');
  const [endShiftNotes, setEndShiftNotes] = useState('');
  const [endShiftError, setEndShiftError] = useState('');
  const [endingShift, setEndingShift] = useState(false);
  const [endShiftResult, setEndShiftResult] = useState(null);

  const isCashier = currentUser?.rol === 'Cajera';
  const hasOwnShift = Boolean(activeShift && activeShift.userId === currentUser?.id);
  const requiresShiftAcceptance = isCashier && !hasOwnShift;

  useEffect(() => {
    if (hasOwnShift) {
      setShiftStep('intro');
      setShiftError('');
    }
  }, [hasOwnShift]);

  const visibleProducts = useMemo(
    () => products.filter((p) => p.activo !== false),
    [products]
  );

  const categories = useMemo(() => {
    return Array.from(new Set(visibleProducts.map((p) => p.categoria).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, 'es')
    );
  }, [visibleProducts]);

  const activeCat = selectedCat === 'Todas' || categories.includes(selectedCat) ? selectedCat : 'Todas';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleProducts.filter((p) => {
      const matchCat = activeCat === 'Todas' || p.categoria === activeCat;
      const matchText =
        !q ||
        p.producto.toLowerCase().includes(q) ||
        (p.descripcion || '').toLowerCase().includes(q) ||
        (p.categoria || '').toLowerCase().includes(q);
      return matchCat && matchText;
    });
  }, [visibleProducts, activeCat, search]);

  const qtyById = useMemo(() => new Map(cart.map((i) => [i.id, i.cantidad])), [cart]);
  const total = useMemo(
    () => cart.reduce((sum, item) => roundCurrency(sum + item.precio * item.cantidad), 0),
    [cart]
  );
  const totalUnits = useMemo(() => cart.reduce((sum, item) => sum + item.cantidad, 0), [cart]);

  const parsedReceived = cashReceived.trim() === '' ? null : Number(cashReceived);
  const cashValid =
    paymentMethod !== 'efectivo' ||
    (parsedReceived !== null && Number.isFinite(parsedReceived) && parsedReceived >= total);

  const canSell = cart.length > 0 && cashValid && !saving;
  const change =
    parsedReceived !== null && Number.isFinite(parsedReceived)
      ? Math.max(0, roundCurrency(parsedReceived - total))
      : 0;

  const stockCheckItems = useMemo(
    () => products.filter((p) => p.controlarStock && Number(p.stock) > 0),
    [products]
  );

  const filteredCheckItems = useMemo(() => {
    const q = checkSearch.trim().toLowerCase();
    if (!q) return stockCheckItems;
    return stockCheckItems.filter(
      (p) =>
        p.producto.toLowerCase().includes(q) ||
        (p.categoria || '').toLowerCase().includes(q)
    );
  }, [stockCheckItems, checkSearch]);

  const isValidCountValue = (raw) => {
    if (raw === undefined || raw === null) return false;
    const trimmed = String(raw).trim();
    if (trimmed === '') return false;
    const num = Number(trimmed);
    return Number.isFinite(num) && num >= 0;
  };

  const allStockMatches =
    stockCheckItems.length === 0 ||
    stockCheckItems.every((p) => {
      if (!isValidCountValue(countedMap[p.id])) return false;
      const diff = Math.round((Number(countedMap[p.id]) - Number(p.stock) + Number.EPSILON) * 1000) / 1000;
      return diff === 0;
    });

  const hasMismatch = stockCheckItems.some((p) => {
    if (!isValidCountValue(countedMap[p.id])) return false;
    const diff = Math.round((Number(countedMap[p.id]) - Number(p.stock) + Number.EPSILON) * 1000) / 1000;
    return diff !== 0;
  });

  const trimmedInitialCash = String(fondoInicial ?? '').trim();
  const parsedInitialCash = trimmedInitialCash === '' ? 0 : Number(trimmedInitialCash);
  const cashStartValid = Number.isFinite(parsedInitialCash) && parsedInitialCash >= 0;
  const allStockChecked = allStockMatches && cashStartValid;

  const missingCount = stockCheckItems.filter((p) => !isValidCountValue(countedMap[p.id])).length;

  const updateCountedQty = (id, value) => {
    if (shiftError) setShiftError('');
    setCountedMap((prev) => ({ ...prev, [id]: value }));
  };

  const handleAcceptStartShift = async (e) => {
    e.preventDefault();
    setShiftError('');
    setStartingShift(true);
    try {
      const freshShiftState = await onRefreshShift?.();
      const latestActive = freshShiftState?.activeShift ?? activeShift;
      if (latestActive && latestActive.userId === currentUser?.id) {
        setShiftStep('intro');
        setShiftError('');
        return;
      }
      if (latestActive && latestActive.userId !== currentUser?.id) {
        setShiftError(
          `No puedes iniciar turno. ${latestActive.nombreCompleto} está en turno y debe darle al botón Finalizar turno.`
        );
        return;
      }

      setCountedMap({});
      setFondoInicial('0');
      setCheckSearch('');
      setCheckNotes('');
      setShiftStep('check');
    } catch (err) {
      await onRefreshShift?.();
      setShiftError(err.message || 'No se pudo iniciar el turno.');
    } finally {
      setStartingShift(false);
    }
  };

  const handleConfirmInventoryCheck = async (e) => {
    e.preventDefault();
    if (!allStockChecked) return;
    setShiftError('');
    setStartingShift(true);
    try {
      const countedItems = stockCheckItems.map((p) => ({
        id: p.id,
        cantidadContada: Number(countedMap[p.id])
      }));
      await onStartShift({
        countedItems,
        fondoInicial: parsedInitialCash,
        chequeoNotas: checkNotes.trim()
      });
      setShiftStep('intro');
      setCountedMap({});
      setFondoInicial('0');
      setCheckNotes('');
    } catch (err) {
      await onRefreshShift?.();
      setShiftError(err.message || 'No se pudo iniciar el turno.');
    } finally {
      setStartingShift(false);
    }
  };

  const openRecountModal = async () => {
    setRecountError('');
    setRecountNotes('');
    setRecountPaymentMethod('efectivo');
    await onRefreshShift?.();
    setRecountMap({});
    setRecountModalOpen(true);
  };

  const openEndShiftModal = async () => {
    setEndShiftError('');
    setEndShiftCash('');
    setEndShiftNotes('');
    await onRefreshShift?.();
    setEndShiftModalOpen(true);
  };

  const endCashCheck = useMemo(() => {
    const expectedTotal = roundCurrency(Number(activeShift?.totalVendido || 0));
    const trimmed = String(endShiftCash ?? '').trim();
    if (trimmed === '') {
      return {
        expectedTotal,
        entered: null,
        diff: null,
        matches: false
      };
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) {
      return {
        expectedTotal,
        entered: null,
        diff: null,
        matches: false
      };
    }
    const entered = roundCurrency(num);
    const diff = roundCurrency(entered - expectedTotal);
    const rawDiff = Math.round((entered - expectedTotal + Number.EPSILON) * 100) / 100;
    return {
      expectedTotal,
      entered,
      diff: rawDiff,
      matches: rawDiff === 0
    };
  }, [activeShift, endShiftCash]);

  const recountStats = useMemo(() => {
    let allFilled = true;
    let hasInvalid = false;
    let totalSoldUnits = 0;
    let totalSoldAmount = 0;
    const diffItems = [];

    for (const p of stockCheckItems) {
      const raw = recountMap[p.id];
      if (!isValidCountValue(raw)) {
        allFilled = false;
        continue;
      }
      const finalQty = Number(raw);
      const sysQty = Number(p.stock);
      if (finalQty > sysQty) {
        hasInvalid = true;
        continue;
      }
      const sold = Math.round((sysQty - finalQty + Number.EPSILON) * 1000) / 1000;
      if (sold > 0) {
        const sub = roundCurrency(sold * Number(p.precio));
        totalSoldUnits = Math.round((totalSoldUnits + sold + Number.EPSILON) * 1000) / 1000;
        totalSoldAmount = roundCurrency(totalSoldAmount + sub);
        diffItems.push({ id: p.id, producto: p.producto, sold, sub, unidad: p.unidad || 'ud.' });
      }
    }

    return {
      allValid: (stockCheckItems.length === 0 || allFilled) && !hasInvalid,
      hasInvalid,
      totalSoldUnits,
      totalSoldAmount,
      diffItems
    };
  }, [stockCheckItems, recountMap]);

  const handleConfirmRecount = async (e) => {
    e.preventDefault();
    if (!recountStats.allValid) return;
    setRecountError('');
    setSavingRecount(true);
    try {
      const reconteoItems = stockCheckItems.map((p) => ({
        id: p.id,
        cantidadFinal: Number(recountMap[p.id])
      }));
      const res = await onRecountShift({
        notas: recountNotes.trim(),
        reconteoItems,
        metodoPago: recountPaymentMethod
      });
      setRecountModalOpen(false);
      setRecountNotes('');
      setRecountMap({});
      setRecountResult(res);
    } catch (err) {
      setRecountError(err.message || 'No se pudo registrar el reconteo de inventario.');
    } finally {
      setSavingRecount(false);
    }
  };

  const handleConfirmEndShift = async (e) => {
    e.preventDefault();
    if (!endCashCheck.matches) return;
    setEndShiftError('');
    setEndingShift(true);
    try {
      const res = await onEndShift({
        dineroActual: endCashCheck.entered,
        notas: endShiftNotes.trim()
      });
      setEndShiftModalOpen(false);
      setEndShiftCash('');
      setEndShiftNotes('');
      setShiftError('');
      setEndShiftResult(res);
    } catch (err) {
      setEndShiftError(err.message || 'No se pudo finalizar el turno.');
    } finally {
      setEndingShift(false);
    }
  };

  const handleSave = async () => {
    if (!canSell) return;
    setSaving(true);
    try {
      const result = await onCompleteSale({
        items: cart,
        metodoPago: paymentMethod,
        efectivoRecibido: paymentMethod === 'efectivo' ? parsedReceived : null,
        notas: notes.trim()
      });
      setCashReceived('');
      setNotes('');
      setSaleResult(result);
    } finally {
      setSaving(false);
    }
  };

  // Modal resultado tras finalizar turno (visible incluso al volver al inicio de turno)
  const endShiftResultModal = (
    <Modal
      open={Boolean(endShiftResult)}
      onClose={() => setEndShiftResult(null)}
      title={
        endShiftResult?.recountSale
          ? `Turno finalizado · Ticket ${endShiftResult.recountSale.numeroTicket} generado`
          : 'Turno finalizado correctamente'
      }
      subtitle={
        endShiftResult?.recountSale
          ? `Ventas por reconteo: ${formatMoney(endShiftResult.recountSale.total, config)}`
          : 'No hubo diferencias adicionales por reconteo.'
      }
    >
      {endShiftResult && (
        <div className="space-y-4 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>

          <div className="rounded-xl bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1">
            <p>
              Total vendido en el turno:{' '}
              <strong className="text-slate-900">
                {formatMoney(endShiftResult.closedShift?.totalVendido || 0, config)}
              </strong>{' '}
              ({endShiftResult.closedShift?.ventasCount || 0} ventas)
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-3">
            {endShiftResult.pdfUrl && (
              <a
                href={endShiftResult.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md"
              >
                <FileText className="h-4 w-4" />
                Ver / Imprimir PDF de reconteo
              </a>
            )}
            <button
              type="button"
              onClick={() => setEndShiftResult(null)}
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-emerald-700"
            >
              Continuar
            </button>
          </div>
        </div>
      )}
    </Modal>
  );

  // Pantalla de inicio de turno obligatoria para la Cajera
  if (requiresShiftAcceptance) {
    if (shiftStep === 'check') {
      const checkedCount = stockCheckItems.filter((p) => isValidCountValue(countedMap[p.id])).length;
      const pct = stockCheckItems.length > 0 ? Math.round((checkedCount / stockCheckItems.length) * 100) : 100;

      return (
        <>
          {endShiftResultModal}
          <div className="mx-auto max-w-3xl py-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-md space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-blue-600 text-white shadow-md">
                  <ClipboardCheck className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Chequeo de Inventario Inicial
                  </h2>
                  <p className="text-xs text-slate-500">
                    Ingresa manualmente la cantidad de unidades reales que hay por cada artículo con stock actual.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700">
                  Contados: {checkedCount} de {stockCheckItems.length}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    setShiftError('');
                    await onRefreshShift?.();
                  }}
                  title="Actualizar stock actual del sistema sin borrar tus cantidades"
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Actualizar
                </button>
              </div>
            </div>

            {/* Progress bar */}
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                style={{ width: `${pct}%` }}
                className="h-full rounded-full bg-gradient-to-r from-violet-600 to-emerald-500 transition-all duration-200"
              />
            </div>

            {shiftError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-semibold text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <span>{shiftError}</span>
              </div>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={checkSearch}
                onChange={(e) => setCheckSearch(e.target.value)}
                placeholder="Buscar artículo en el chequeo..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-4 text-sm text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none"
              />
            </div>

            <form onSubmit={handleConfirmInventoryCheck} className="space-y-4">
              {stockCheckItems.length > 0 ? (
                <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                  {filteredCheckItems.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      No hay artículos que coincidan con la búsqueda.
                    </p>
                  ) : (
                    filteredCheckItems.map((p) => {
                      const rawVal = countedMap[p.id] ?? '';
                      const valid = isValidCountValue(rawVal);
                      const countedNum = valid ? Number(rawVal) : null;
                      const diff = valid ? Math.round((countedNum - Number(p.stock) + Number.EPSILON) * 1000) / 1000 : null;

                      return (
                        <div
                          key={p.id}
                          className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition ${
                            valid
                              ? diff === 0
                                ? 'bg-emerald-50/40'
                                : 'bg-amber-50/50'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-xs font-bold text-slate-400">
                              {p.imagen ? (
                                <img src={p.imagen} alt={p.producto} className="h-full w-full object-cover" />
                              ) : (
                                initialsOf(p.producto)
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">{p.producto}</p>
                              <p className="text-xs text-slate-500">
                                {p.categoria ? `${p.categoria} · ` : ''}
                                Sistema: <strong>{p.stock} {p.unidad || 'ud.'}</strong>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            {valid && (
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                  diff === 0
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {diff === 0 ? 'Coincide' : `Dif: ${diff > 0 ? `+${diff}` : diff}`}
                              </span>
                            )}

                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                required
                                value={rawVal}
                                onChange={(e) => updateCountedQty(p.id, e.target.value)}
                                placeholder="Cantidad"
                                aria-label={`Cantidad contada de ${p.producto}`}
                                className="w-28 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-right text-sm font-bold text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                              />
                              <span className="w-8 text-xs font-medium text-slate-500">
                                {p.unidad || 'ud.'}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-xs text-slate-600">
                  No hay artículos con stock actual para contar. Ingresa el monto de dinero de inicio de caja para abrir el turno.
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="shift-initial-cash" className="block text-xs font-semibold text-slate-700">
                    Monto de dinero de inicio de caja ({config?.currencySymbol || 'CUP'}) — desde 0
                  </label>
                  <input
                    id="shift-initial-cash"
                    type="number"
                    min="0"
                    step="0.01"
                    value={fondoInicial}
                    onChange={(e) => {
                      if (shiftError) setShiftError('');
                      setFondoInicial(e.target.value);
                    }}
                    placeholder="0"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                  />
                  {!cashStartValid && (
                    <p className="mt-1 text-xs font-semibold text-amber-700">
                      Para iniciar el turno debe haber al menos 0 {config?.currencySymbol || 'CUP'} en el inicio de caja.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Observaciones del chequeo (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={checkNotes}
                    onChange={(e) => setCheckNotes(e.target.value)}
                    placeholder="Ej: Todo completo y verificado..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
                  />
                </div>
              </div>

              {missingCount > 0 && (
                <p className="text-xs font-medium text-slate-500">
                  Falta ingresar la cantidad en {missingCount} {missingCount === 1 ? 'artículo' : 'artículos'}.
                </p>
              )}

              {hasMismatch && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    El conteo físico debe coincidir exactamente con el inventario del sistema en todos los artículos para poder iniciar el turno.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShiftStep('intro');
                    setShiftError('');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Volver
                </button>

                <button
                  type="submit"
                  disabled={!allStockChecked || startingShift}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-emerald-600/20 transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <PlayCircle className="h-5 w-5" />
                  {startingShift ? 'Iniciando turno...' : 'Confirmar chequeo e Iniciar Turno'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </>
      );
    }

    return (
      <>
        {endShiftResultModal}
        <div className="mx-auto max-w-lg py-8">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-7 shadow-md">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-blue-600 text-white shadow-lg shadow-violet-600/25">
              <Clock className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">
              Inicio de Turno en Caja
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Hola, <strong className="text-slate-800">{currentUser.nombre} {currentUser.apellido}</strong>. Para poder operar la caja y realizar ventas, primero debes aceptar el inicio de tu turno.
            </p>
          </div>

          {shiftError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-semibold text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <span>{shiftError}</span>
            </div>
          )}

          <form onSubmit={handleAcceptStartShift} className="mt-6 space-y-3">
            <button
              type="submit"
              disabled={startingShift}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-3 text-sm font-bold text-white shadow-md shadow-violet-600/25 transition hover:opacity-95 disabled:opacity-50"
            >
              <PlayCircle className="h-5 w-5" />
              {startingShift ? 'Iniciando turno...' : 'Aceptar e Iniciar Turno'}
            </button>

            <button
              type="button"
              onClick={async () => {
                setShiftError('');
                await onRefreshShift?.();
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Comprobar estado del turno
            </button>
          </form>
        </div>
      </div>
      </>
    );
  }

  return (
    <div className="space-y-4">
      {endShiftResultModal}
      {/* Barra de turno activo */}
      {activeShift && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-1 font-bold text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-white" />
              Turno activo
            </span>
            <span className="font-bold text-slate-900">{activeShift.nombreCompleto}</span>
            <span className="text-slate-500">Inicio: {formatDateEs(activeShift.fechaInicio)}</span>
            <ShiftElapsedClock startedAt={activeShift.fechaInicio} />
            <span className="font-semibold text-slate-700">
              Inicio caja: {formatMoney(activeShift.fondoInicial || 0, config)}
            </span>
            <span className="font-semibold text-slate-700">
              Ventas del turno: {activeShift.ventasCount || 0} ({formatMoney(activeShift.totalVendido || 0, config)})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openRecountModal}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-300 bg-violet-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-violet-700"
            >
              <ClipboardCheck className="h-4 w-4" />
              Reconteo de inventario
            </button>

            <button
              type="button"
              onClick={openEndShiftModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700"
            >
              <StopCircle className="h-4 w-4" />
              Finalizar turno
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        {/* Left: Visual Catalog */}
        <div className="xl:col-span-8 space-y-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar artículo por nombre, descripción o categoría..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              />
            </div>

            {categories.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {['Todas', ...categories].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCat(cat)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      activeCat === cat
                        ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white shadow-sm'
                        : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {products.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
              <PackagePlus className="mx-auto h-10 w-10 text-violet-600" />
              <h3 className="mt-3 text-base font-bold text-slate-900">
                Todavía no hay artículos configurados
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {canConfigure
                  ? `Crea tus productos con su precio en ${config?.currencySymbol || 'CUP'}, descripción e imagen, o carga ejemplos para probar.`
                  : 'Pide a un Administrador que configure los artículos en el catálogo.'}
              </p>
              {canConfigure && (
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('products')}
                    className="rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-md"
                  >
                    Configurar artículos
                  </button>
                  <button
                    type="button"
                    onClick={onLoadSamples}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Sparkles className="h-4 w-4 text-violet-600" />
                    Cargar 4 artículos de ejemplo
                  </button>
                </div>
              )}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              No hay artículos que coincidan con la búsqueda.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4">
              {filtered.map((p) => {
                const inCartQty = qtyById.get(p.id) || 0;
                const isTracked = Boolean(p.controlarStock);
                const isOut = isTracked && p.stock <= 0;
                const isLow = isTracked && p.stock > 0 && p.stock <= (p.stockMinimo ?? 5);
                const disabledOut = isOut && !config?.allowNegativeStock;

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onAddToCart(p)}
                    title={p.descripcion || p.producto}
                    className={`group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-violet-400 hover:shadow-md active:scale-[0.98] ${
                      disabledOut ? 'opacity-60' : ''
                    }`}
                  >
                    {isTracked && (
                      <span
                        className={`absolute left-2.5 top-2.5 z-10 rounded-full px-2 py-0.5 text-[11px] font-bold text-white shadow-xs ${
                          isOut ? 'bg-rose-600' : isLow ? 'bg-amber-600' : 'bg-slate-900/75'
                        }`}
                      >
                        {isOut ? 'Agotado' : `${p.stock} ${p.unidad || 'ud.'}`}
                      </span>
                    )}

                    {inCartQty > 0 && (
                      <span className="absolute right-2.5 top-2.5 z-10 rounded-full bg-gradient-to-r from-violet-600 to-blue-600 px-2.5 py-0.5 text-xs font-bold text-white shadow-md">
                        x{inCartQty}
                      </span>
                    )}

                    <div className="aspect-[4/3] w-full overflow-hidden border-b border-slate-100 bg-slate-100 flex items-center justify-center">
                      {p.imagen ? (
                        <img
                          src={p.imagen}
                          alt={p.producto}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <span className="text-xl font-bold text-slate-400">{initialsOf(p.producto)}</span>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col p-3">
                      <h3 className="line-clamp-2 text-sm font-bold text-slate-900">{p.producto}</h3>
                      <p className="mt-1 line-clamp-2 min-h-[2.2em] text-xs text-slate-500">
                        {p.descripcion || 'Sin descripción'}
                      </p>
                      <div className="mt-auto flex items-center justify-between gap-2 pt-2.5">
                        <span className="text-sm font-extrabold text-violet-700">
                          {formatMoney(p.precio, config)}
                        </span>
                        <span className="rounded-lg bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700">
                          {disabledOut ? 'Agotado' : '+ Añadir'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Shopping Cart */}
        <aside className="xl:col-span-4 xl:sticky xl:top-20 rounded-2xl border border-slate-200/80 bg-white shadow-md flex flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                <ShoppingCart className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Cesta de la compra</h2>
                <p className="text-xs text-slate-500">
                  {totalUnits} {totalUnits === 1 ? 'artículo' : 'artículos'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={() => {
                onClearCart();
                setCashReceived('');
                setNotes('');
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-rose-600 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Vaciar
            </button>
          </div>

          <div className="max-h-72 overflow-y-auto px-5 py-3 divide-y divide-slate-100">
            {cart.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-400">
                Haz clic en cualquier artículo de la izquierda para añadirlo a la cesta.
              </p>
            ) : (
              cart.map((item) => (
                <div key={item.id} className="py-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{item.producto}</p>
                      <p className="text-xs text-slate-400">{formatMoney(item.precio, config)} / ud.</p>
                    </div>
                    <span className="text-sm font-bold text-slate-900">
                      {formatMoney(roundCurrency(item.precio * item.cantidad), config)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateQty(item.id, item.cantidad - 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={item.cantidad}
                      onChange={(e) => onUpdateQty(item.id, e.target.value)}
                      className="h-7 w-12 rounded-lg border border-slate-200 text-center text-xs font-bold text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => onUpdateQty(item.id, item.cantidad + 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateQty(item.id, 0)}
                      className="ml-auto text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Quitar
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-slate-100 bg-slate-50/80 p-5 space-y-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Método de pago
              </label>
              <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {[
                  { id: 'efectivo', label: 'Efectivo' },
                  { id: 'tarjeta', label: 'Tarjeta' },
                  { id: 'transferencia', label: 'Transf.' },
                  { id: 'otro', label: 'Otro' }
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`rounded-xl px-2 py-2 text-xs font-semibold transition ${
                      paymentMethod === m.id
                        ? 'bg-[#0B1221] text-white shadow-xs'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {paymentMethod === 'efectivo' && (
              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="tpv-cash-received" className="text-xs font-semibold text-slate-700">
                    Dinero entregado
                  </label>
                  <input
                    id="tpv-cash-received"
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    placeholder="0.00"
                    className="w-28 rounded-lg border border-slate-200 px-2.5 py-1.5 text-right text-sm font-bold text-slate-900 focus:border-violet-500 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCashReceived(total.toFixed(2))}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Exacto
                  </button>
                  {[100, 200, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCashReceived(amt.toFixed(2))}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {amt}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Cambio a devolver:</span>
                  <strong className="text-sm text-emerald-700">{formatMoney(change, config)}</strong>
                </div>

                {cart.length > 0 && !cashValid && (
                  <p
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                      cashReceived.trim() === ''
                        ? 'bg-amber-50 text-amber-800'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {cashReceived.trim() === ''
                      ? 'Selecciona o escribe el dinero entregado para activar la venta.'
                      : `Faltan ${formatMoney(roundCurrency(total - (parsedReceived || 0)), config)} para cubrir el total.`}
                  </p>
                )}
              </div>
            )}

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={180}
              placeholder="Nota o referencia del ticket (opcional)..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-violet-500 focus:outline-none"
            />

            <div className="flex items-baseline justify-between border-t border-dashed border-slate-300 pt-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Total</span>
              <span className="text-2xl font-extrabold text-slate-900">{formatMoney(total, config)}</span>
            </div>

            <button
              type="button"
              disabled={!canSell}
              onClick={handleSave}
              className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-3 text-sm font-bold text-white shadow-md shadow-emerald-600/20 transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {saving ? 'Guardando venta y generando PDF...' : 'Guardar venta y generar PDF'}
            </button>
          </div>
        </aside>
      </div>

      {/* Modal separado: Reconteo de inventario */}
      <Modal
        open={recountModalOpen}
        onClose={() => setRecountModalOpen(false)}
        title="Reconteo de inventario"
        subtitle={activeShift ? `Cajera / Responsable: ${activeShift.nombreCompleto}` : ''}
        maxWidth="max-w-2xl"
      >
        {activeShift && (
          <form onSubmit={handleConfirmRecount} className="space-y-4">
            <p className="text-xs text-slate-500">
              Ingresa cuántas unidades quedan físicamente de cada artículo. La diferencia respecto al sistema se registrará automáticamente como venta del turno y el turno seguirá activo.
            </p>

            {recountError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{recountError}</span>
              </div>
            )}

            {stockCheckItems.length > 0 ? (
              <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                {stockCheckItems.map((p) => {
                  const rawVal = recountMap[p.id] ?? '';
                  const valid = isValidCountValue(rawVal);
                  const finalNum = valid ? Number(rawVal) : null;
                  const sysNum = Number(p.stock);
                  const invalidOver = valid && finalNum > sysNum;
                  const sold = valid && !invalidOver
                    ? Math.round((sysNum - finalNum + Number.EPSILON) * 1000) / 1000
                    : 0;
                  const soldAmt = roundCurrency(sold * Number(p.precio));

                  return (
                    <div
                      key={p.id}
                      className={`flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 ${
                        invalidOver
                          ? 'bg-rose-50/70'
                          : valid && sold > 0
                            ? 'bg-violet-50/50'
                            : 'bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-xs font-bold text-slate-400">
                          {p.imagen ? (
                            <img src={p.imagen} alt={p.producto} className="h-full w-full object-cover" />
                          ) : (
                            initialsOf(p.producto)
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">{p.producto}</p>
                          <p className="text-xs text-slate-500">
                            En sistema: <strong>{p.stock} {p.unidad || 'ud.'}</strong> · {formatMoney(p.precio, config)}/ud.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        {invalidOver ? (
                          <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                            Supera stock
                          </span>
                        ) : valid && sold > 0 ? (
                          <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-800">
                            Vendidas: {sold} ({formatMoney(soldAmt, config)})
                          </span>
                        ) : valid ? (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            Sin diferencia
                          </span>
                        ) : null}

                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            max={p.stock}
                            step="any"
                            required
                            value={rawVal}
                            onChange={(e) => {
                              if (recountError) setRecountError('');
                              setRecountMap((prev) => ({ ...prev, [p.id]: e.target.value }));
                            }}
                            placeholder="Quedan"
                            aria-label={`Stock actual de ${p.producto}`}
                            className="w-24 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-right text-sm font-bold text-slate-900 focus:border-violet-500 focus:outline-none"
                          />
                          <span className="w-8 text-xs text-slate-500">{p.unidad || 'ud.'}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                No hay artículos con stock pendiente de reconteo.
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs sm:grid-cols-3">
              <div>
                <p className="text-slate-500">Inicio de caja</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {formatMoney(activeShift.fondoInicial || 0, config)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Ventas en caja</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {activeShift.ventasCount || 0} ({formatMoney(activeShift.totalVendido || 0, config)})
                </p>
              </div>
              <div>
                <p className="text-slate-500">Ventas por reconteo</p>
                <p className="mt-0.5 text-sm font-bold text-violet-700">
                  {recountStats.totalSoldUnits} ud. (+{formatMoney(recountStats.totalSoldAmount, config)})
                </p>
              </div>
            </div>

            {recountStats.totalSoldAmount > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Método de pago para las ventas de reconteo
                </label>
                <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                  {[
                    { id: 'efectivo', label: 'Efectivo' },
                    { id: 'tarjeta', label: 'Tarjeta' },
                    { id: 'transferencia', label: 'Transf.' },
                    { id: 'otro', label: 'Otro' }
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setRecountPaymentMethod(m.id)}
                      className={`rounded-xl px-2 py-1.5 text-xs font-semibold transition ${
                        recountPaymentMethod === m.id
                          ? 'bg-[#0B1221] text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Observaciones del reconteo (opcional)
              </label>
              <input
                type="text"
                maxLength={140}
                value={recountNotes}
                onChange={(e) => setRecountNotes(e.target.value)}
                placeholder="Ej: Reconteo de inventario de medio turno..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRecountModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!recountStats.allValid || savingRecount}
                className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {savingRecount
                  ? 'Guardando reconteo...'
                  : recountStats.totalSoldAmount > 0
                    ? `Generar venta (${formatMoney(recountStats.totalSoldAmount, config)}) y Guardar`
                    : 'Confirmar reconteo'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal resultado de reconteo */}
      <Modal
        open={Boolean(recountResult)}
        onClose={() => setRecountResult(null)}
        title={
          recountResult?.recountSale
            ? `Reconteo guardado · Ticket ${recountResult.recountSale.numeroTicket} generado`
            : 'Reconteo de inventario completado'
        }
        subtitle={
          recountResult?.recountSale
            ? `Venta por diferencia: ${formatMoney(recountResult.recountSale.total, config)}`
            : 'El inventario físico coincide con el sistema.'
        }
      >
        {recountResult && (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-8 w-8" />
            </div>

            <div className="flex flex-wrap justify-center gap-3">
              {recountResult.pdfUrl && (
                <a
                  href={recountResult.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md"
                >
                  <FileText className="h-4 w-4" />
                  Ver / Imprimir PDF de reconteo
                </a>
              )}
              <button
                type="button"
                onClick={() => setRecountResult(null)}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-emerald-700"
              >
                Continuar turno
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal separado: Finalizar turno */}
      <Modal
        open={endShiftModalOpen}
        onClose={() => setEndShiftModalOpen(false)}
        title="Finalizar turno"
        subtitle={activeShift ? `Cajera / Responsable: ${activeShift.nombreCompleto}` : ''}
        maxWidth="max-w-md"
      >
        {activeShift && (
          <form onSubmit={handleConfirmEndShift} className="space-y-4">
            <p className="text-xs text-slate-500">
              Inserta el dinero actual en caja. Debe coincidir exactamente con el total de ventas registradas en el sistema durante el turno para poder finalizarlo.
            </p>

            {endShiftError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{endShiftError}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs">
              <div>
                <p className="text-slate-500">Inicio de caja</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {formatMoney(activeShift.fondoInicial || 0, config)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Total ventas en sistema ({activeShift.ventasCount || 0})</p>
                <p className="mt-0.5 text-sm font-bold text-violet-700">
                  {formatMoney(endCashCheck.expectedTotal, config)}
                </p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="end-shift-cash" className="block text-xs font-semibold text-slate-700">
                  Dinero actual en caja ({config?.currencySymbol || 'CUP'}) <span className="text-rose-500">*</span>
                </label>
                {endCashCheck.entered !== null && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      endCashCheck.matches
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {endCashCheck.matches
                      ? 'Coincide'
                      : `Dif: ${endCashCheck.diff > 0 ? `+${endCashCheck.diff}` : endCashCheck.diff} ${config?.currencySymbol || 'CUP'}`}
                  </span>
                )}
              </div>
              <input
                id="end-shift-cash"
                type="number"
                min="0"
                step="0.01"
                required
                value={endShiftCash}
                onChange={(e) => {
                  if (endShiftError) setEndShiftError('');
                  setEndShiftCash(e.target.value);
                }}
                placeholder={`Ej: ${endCashCheck.expectedTotal.toFixed(2)}`}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              />
              {endCashCheck.entered !== null && !endCashCheck.matches && (
                <p className="mt-1 text-xs font-semibold text-rose-700">
                  El dinero actual en caja debe coincidir exactamente con el total de ventas ({formatMoney(endCashCheck.expectedTotal, config)}).
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Observaciones de cierre (opcional)
              </label>
              <input
                type="text"
                maxLength={140}
                value={endShiftNotes}
                onChange={(e) => setEndShiftNotes(e.target.value)}
                placeholder="Ej: Cuadre sin novedades..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEndShiftModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!endCashCheck.matches || endingShift}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {endingShift ? 'Cerrando turno...' : 'Confirmar Finalizar turno'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Sale confirmation modal: ONLY Ver / Imprimir PDF & Nueva venta */}
      <Modal
        open={Boolean(saleResult)}
        onClose={() => setSaleResult(null)}
        title={saleResult ? `Ticket ${saleResult.sale.numeroTicket} guardado` : ''}
        subtitle={
          saleResult ? `Total de la venta: ${formatMoney(saleResult.sale.total, config)}` : ''
        }
      >
        {saleResult && (
          <div className="space-y-5 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-8 w-8" />
            </div>

            <div className="flex flex-wrap justify-center gap-3">
              <a
                href={saleResult.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md"
              >
                <FileText className="h-4 w-4" />
                Ver / Imprimir PDF
              </a>
              <button
                type="button"
                onClick={() => setSaleResult(null)}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-emerald-700"
              >
                Nueva venta
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
