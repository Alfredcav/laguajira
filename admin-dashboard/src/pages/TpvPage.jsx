import { useState, useMemo, useEffect, useRef } from 'react';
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
  ArrowLeft,
  Banknote,
  RotateCcw,
  Hourglass,
  XCircle,
  Send,
  AlertTriangle,
  UtensilsCrossed
} from 'lucide-react';
import Modal from '../components/ui/Modal';
import ShiftElapsedClock from '../components/ui/ShiftElapsedClock';
import { formatDateEs, formatMoney, initialsOf, roundCurrency } from '../utils/format';

const CASH_DENOMINATIONS = [
  20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 3, 1
];

function createEmptyBillCounts() {
  return Object.fromEntries(CASH_DENOMINATIONS.map((denom) => [String(denom), '']));
}

function formatDenomination(denom) {
  return String(denom).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function createClientRequestId() {
  if (typeof window !== 'undefined' && window.crypto) {
    if (typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    if (typeof window.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  }
  return `sale-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function TpvPage({
  actionsRef,
  products,
  elaboratedProducts = [],
  restaurantOverview = { areas: [], tables: [] },
  categoryList = [],
  config,
  cart,
  onAddToCart,
  onAddCustomToCart,
  onUpdateQty,
  onClearCart,
  onCompleteSale,
  onLoadSamples,
  onNavigate,
  canConfigure = true,
  currentUser,
  activeShift,
  shiftState,
  onRequestStartShift,
  onCancelShiftRequest,
  onAcceptAssignedInventory,
  onRejectAssignedInventory,
  onRequestEndShift,
  onCancelEndShiftRequest,
  onStartShift,
  onRecountShift,
  onEndShift,
  onRefreshShift,
  theme = 'default'
}) {
  const isSage = theme === 'sage';
  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('Todas');
  const [cashReceived, setCashReceived] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [saleResult, setSaleResult] = useState(null);
  const savingRef = useRef(false);
  const saleRequestIdRef = useRef(null);

  const [shiftError, setShiftError] = useState('');
  const [startingShift, setStartingShift] = useState(false);
  const [cancellingRequest, setCancellingRequest] = useState(false);
  const [requestNotes, setRequestNotes] = useState('');
  const [rejectInvModalOpen, setRejectInvModalOpen] = useState(false);
  const [rejectInvReason, setRejectInvReason] = useState('');
  const [respondingInventory, setRespondingInventory] = useState(false);

  const [recountModalOpen, setRecountModalOpen] = useState(false);
  const [recountMap, setRecountMap] = useState({});
  const [recountPaymentMethod, setRecountPaymentMethod] = useState('efectivo');
  const [recountNotes, setRecountNotes] = useState('');
  const [recountError, setRecountError] = useState('');
  const [savingRecount, setSavingRecount] = useState(false);
  const [recountResult, setRecountResult] = useState(null);

  const [endShiftModalOpen, setEndShiftModalOpen] = useState(false);
  const [endShiftBills, setEndShiftBills] = useState(createEmptyBillCounts);
  const [endShiftNotes, setEndShiftNotes] = useState('');
  const [endShiftError, setEndShiftError] = useState('');
  const [endingShift, setEndingShift] = useState(false);
  const [cancellingCloseRequest, setCancellingCloseRequest] = useState(false);
  const [endShiftResult, setEndShiftResult] = useState(null);
  const [occupiedTablesAlert, setOccupiedTablesAlert] = useState([]);

  const isCashier = currentUser?.rol === 'Cajera';
  const hasOwnShift = Boolean(activeShift && activeShift.userId === currentUser?.id);
  const requiresShiftAcceptance = isCashier && !hasOwnShift;
  const myOpenRequest =
    shiftState?.activeRequest && shiftState.activeRequest.userId === currentUser?.id
      ? shiftState.activeRequest
      : null;
  const myLatestRequest =
    shiftState?.latestRequest && shiftState.latestRequest.userId === currentUser?.id
      ? shiftState.latestRequest
      : null;
  const myPendingCloseRequest =
    hasOwnShift &&
    shiftState?.activeCloseRequest &&
    shiftState.activeCloseRequest.turnoId === activeShift.id &&
    shiftState.activeCloseRequest.estado === 'pending'
      ? shiftState.activeCloseRequest
      : null;
  const myRejectedCloseRequest =
    hasOwnShift &&
    !myPendingCloseRequest &&
    shiftState?.latestCloseRequest &&
    shiftState.latestCloseRequest.turnoId === activeShift.id &&
    shiftState.latestCloseRequest.estado === 'rejected'
      ? shiftState.latestCloseRequest
      : null;
  const approvedRequestId = myOpenRequest?.estado === 'approved' ? myOpenRequest.id : null;

  useEffect(() => {
    if (hasOwnShift) {
      setShiftError('');
      setRequestNotes('');
    }
  }, [hasOwnShift]);

  useEffect(() => {
    if (approvedRequestId) {
      setShiftError('');
      setRejectInvModalOpen(false);
      setRejectInvReason('');
    }
  }, [approvedRequestId]);

  const visibleProducts = useMemo(() => {
    const physical = products
      .filter((p) => p.activo !== false)
      .map((p) => ({ ...p, itemType: 'physical' }));
    const elaborated = (Array.isArray(elaboratedProducts) ? elaboratedProducts : [])
      .filter((e) => e.activo !== false && e.disponibleTpv !== false)
      .map((e) => ({
        id: `elab:${e.id}`,
        elaboratedProductId: e.id,
        itemType: 'elaborated',
        requiereCocina: e.requiereCocina !== false,
        destinoKds: e.destinoKds === 'bar' ? 'bar' : 'cocina',
        producto: e.nombre,
        precio: e.precioVenta,
        precioCosto: e.costeProduccion,
        descripcion: e.descripcion || '',
        categoria: e.categoria || 'Elaboración',
        imagen: e.imagen || '',
        activo: true,
        controlarStock: false,
        stock: 0,
        stockMinimo: 0,
        unidad: e.unidadMedida || 'ud.'
      }));
    return [...physical, ...elaborated];
  }, [products, elaboratedProducts]);

  const imageByItemId = useMemo(
    () => new Map(visibleProducts.map((p) => [p.id, p.imagen || ''])),
    [visibleProducts]
  );

  const cartElaboratedSummary = useMemo(() => {
    const byDest = { cocina: 0, bar: 0 };
    let count = 0;
    for (const item of cart) {
      const isElab = Boolean(
        item.itemType === 'elaborated' ||
          item.elaboratedProductId ||
          String(item.id || '').startsWith('elab:')
      );
      if (!isElab) continue;
      const qty = Number(item.cantidad || 1);
      count += qty;
      const elabId = item.elaboratedProductId || String(item.id || '').replace(/^elab:/, '');
      const matched = (Array.isArray(elaboratedProducts) ? elaboratedProducts : []).find(
        (e) => e.id === elabId
      );
      const dest = (item.destinoKds || matched?.destinoKds) === 'bar' ? 'bar' : 'cocina';
      byDest[dest] += qty;
    }
    return {
      hasElaborated: count > 0,
      totalUnits: count,
      cocinaUnits: byDest.cocina,
      barUnits: byDest.bar
    };
  }, [cart, elaboratedProducts]);

  const categories = useMemo(() => {
    return Array.from(new Set(visibleProducts.map((p) => p.categoria).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, 'es')
    );
  }, [visibleProducts]);

  const categoryImageByName = useMemo(() => {
    const map = new Map();
    for (const c of Array.isArray(categoryList) ? categoryList : []) {
      if (c?.nombre && c?.imagen) {
        map.set(String(c.nombre).trim().toLowerCase(), c.imagen);
      }
    }
    return map;
  }, [categoryList]);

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
    parsedReceived !== null && Number.isFinite(parsedReceived) && parsedReceived >= total;

  const canSell = cart.length > 0 && cashValid && !saving;
  const change =
    parsedReceived !== null && Number.isFinite(parsedReceived)
      ? Math.max(0, roundCurrency(parsedReceived - total))
      : 0;

  const stockCheckItems = useMemo(
    () => products.filter((p) => p.controlarStock && Number(p.stock) > 0),
    [products]
  );

  const isValidCountValue = (raw) => {
    if (raw === undefined || raw === null) return false;
    const trimmed = String(raw).trim();
    if (trimmed === '') return false;
    const num = Number(trimmed);
    return Number.isFinite(num) && num >= 0;
  };

  const handleRequestStartShift = async (e) => {
    e.preventDefault();
    setShiftError('');
    setStartingShift(true);
    try {
      const freshShiftState = await onRefreshShift?.();
      const latestActive = freshShiftState?.activeShift ?? activeShift;
      if (latestActive && latestActive.userId === currentUser?.id) {
        setShiftError('');
        return;
      }
      if (latestActive && latestActive.userId !== currentUser?.id) {
        setShiftError(
          `No puedes iniciar turno. ${latestActive.nombreCompleto} está en turno y debe darle al botón Finalizar turno.`
        );
        return;
      }

      await onRequestStartShift?.({ notas: requestNotes.trim() });
      setRequestNotes('');
    } catch (err) {
      await onRefreshShift?.();
      setShiftError(err.message || 'No se pudo enviar la solicitud de inicio de turno.');
    } finally {
      setStartingShift(false);
    }
  };

  const handleCancelMyRequest = async () => {
    if (!myOpenRequest?.id) return;
    setShiftError('');
    setCancellingRequest(true);
    try {
      await onCancelShiftRequest?.(myOpenRequest.id);
    } catch (err) {
      await onRefreshShift?.();
      setShiftError(err.message || 'No se pudo cancelar la solicitud.');
    } finally {
      setCancellingRequest(false);
    }
  };

  const handleAcceptInventory = async () => {
    if (!myOpenRequest?.id) return;
    setShiftError('');
    setRespondingInventory(true);
    try {
      await onAcceptAssignedInventory?.(myOpenRequest.id);
    } catch (err) {
      await onRefreshShift?.();
      setShiftError(err.message || 'No se pudo aceptar el inventario e iniciar el turno.');
    } finally {
      setRespondingInventory(false);
    }
  };

  const handleConfirmRejectInventory = async (e) => {
    e.preventDefault();
    if (!myOpenRequest?.id) return;
    setShiftError('');
    setRespondingInventory(true);
    try {
      await onRejectAssignedInventory?.(myOpenRequest.id, {
        motivo: rejectInvReason.trim()
      });
      setRejectInvModalOpen(false);
      setRejectInvReason('');
    } catch (err) {
      await onRefreshShift?.();
      setShiftError(err.message || 'No se pudo rechazar el inventario.');
    } finally {
      setRespondingInventory(false);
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
    setEndShiftBills(createEmptyBillCounts());
    setEndShiftNotes('');
    const refreshed = await onRefreshShift?.();
    const latestOverview = refreshed?.restaurantOverview || restaurantOverview;
    const occupiedList = (latestOverview?.tables || []).filter(
      (t) => t.activo !== false && ((t.openAccounts || []).length > 0 || t.estado !== 'libre')
    );
    if (occupiedList.length > 0) {
      setOccupiedTablesAlert(occupiedList);
      return;
    }
    setOccupiedTablesAlert([]);
    setEndShiftModalOpen(true);
  };

  if (actionsRef) {
    actionsRef.current = {
      openRecountModal,
      openEndShiftModal
    };
  }

  const endCashCheck = useMemo(() => {
    const expectedTotal = roundCurrency(Number(activeShift?.totalVendido || 0));
    let total = 0;
    let totalBills = 0;
    let hasInvalid = false;
    let hasAnyInput = false;
    const counts = {};

    for (const denom of CASH_DENOMINATIONS) {
      const key = String(denom);
      const raw = String(endShiftBills[key] ?? '').trim();
      if (raw === '') {
        counts[key] = 0;
        continue;
      }
      hasAnyInput = true;
      if (!/^\d+$/.test(raw)) {
        hasInvalid = true;
        counts[key] = null;
        continue;
      }
      const qty = Number(raw);
      if (!Number.isSafeInteger(qty) || qty < 0) {
        hasInvalid = true;
        counts[key] = null;
        continue;
      }
      counts[key] = qty;
      totalBills += qty;
      total = roundCurrency(total + denom * qty);
    }

    if (hasInvalid) {
      return {
        expectedTotal,
        entered: null,
        totalBills,
        diff: null,
        matches: false,
        hasInvalid: true,
        hasAnyInput,
        counts
      };
    }

    const rawDiff = Math.round((total - expectedTotal + Number.EPSILON) * 100) / 100;
    return {
      expectedTotal,
      entered: total,
      totalBills,
      diff: rawDiff,
      matches: rawDiff === 0,
      hasInvalid: false,
      hasAnyInput,
      counts
    };
  }, [activeShift, endShiftBills]);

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
    if (!endCashCheck.matches || endCashCheck.hasInvalid) return;
    setEndShiftError('');
    setEndingShift(true);
    try {
      if (onRequestEndShift) {
        await onRequestEndShift({
          dineroActual: endCashCheck.entered,
          desgloseBilletes: endCashCheck.counts,
          notas: endShiftNotes.trim()
        });
        setEndShiftModalOpen(false);
        setEndShiftBills(createEmptyBillCounts());
        setEndShiftNotes('');
        setShiftError('');
      } else {
        const res = await onEndShift({
          dineroActual: endCashCheck.entered,
          desgloseBilletes: endCashCheck.counts,
          notas: endShiftNotes.trim()
        });
        setEndShiftModalOpen(false);
        setEndShiftBills(createEmptyBillCounts());
        setEndShiftNotes('');
        setShiftError('');
        setEndShiftResult(res);
      }
    } catch (err) {
      setEndShiftError(err.message || 'No se pudo enviar la solicitud de cierre de turno.');
    } finally {
      setEndingShift(false);
    }
  };

  const handleCancelMyCloseRequest = async () => {
    if (!myPendingCloseRequest?.id) return;
    setCancellingCloseRequest(true);
    try {
      await onCancelEndShiftRequest?.(myPendingCloseRequest.id);
    } finally {
      setCancellingCloseRequest(false);
    }
  };

  useEffect(() => {
    if (!savingRef.current) {
      saleRequestIdRef.current = null;
    }
  }, [cart, cashReceived, notes]);

  const handleSave = async () => {
    if (savingRef.current || !canSell) return;
    savingRef.current = true;
    setSaving(true);
    try {
      if (!saleRequestIdRef.current) {
        saleRequestIdRef.current = createClientRequestId();
      }
      const payloadItems = cart.map((item) => {
        const isElaboratedItem = Boolean(
          item.itemType === 'elaborated' ||
            item.elaboratedProductId ||
            String(item.id || '').startsWith('elab:')
        );
        const isServiceItem =
          !isElaboratedItem &&
          Boolean(item.isService || String(item.id || '').startsWith('service:'));
        const elabId = isElaboratedItem
          ? item.elaboratedProductId || String(item.id).replace(/^elab:/, '')
          : null;
        const matchedElab = isElaboratedItem
          ? (Array.isArray(elaboratedProducts) ? elaboratedProducts : []).find(
              (e) => e.id === elabId
            )
          : null;
        const destinoKds = isElaboratedItem
          ? (item.destinoKds || matchedElab?.destinoKds) === 'bar'
            ? 'bar'
            : 'cocina'
          : undefined;
        return {
          id: isServiceItem || isElaboratedItem ? null : item.id,
          itemType: isElaboratedItem ? 'elaborated' : isServiceItem ? 'service' : 'physical',
          elaboratedProductId: elabId,
          ...(isElaboratedItem ? { destinoKds } : {}),
          producto: item.producto,
          descripcion: item.descripcion || '',
          precio: item.precio,
          cantidad: item.cantidad
        };
      });
      const result = await onCompleteSale({
        items: payloadItems,
        metodoPago: 'efectivo',
        efectivoRecibido: parsedReceived,
        notas: notes.trim(),
        enviarAElaborar: Boolean(cartElaboratedSummary.hasElaborated),
        clientRequestId: saleRequestIdRef.current
      });
      saleRequestIdRef.current = null;
      setCashReceived('');
      setNotes('');
      setSaleResult(result);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // Modal resultado tras finalizar turno (visible incluso al volver al inicio de turno)
  const endShiftResultModal = (
    <Modal
      open={Boolean(endShiftResult)}
      onClose={() => setEndShiftResult(null)}
      theme={theme}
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

          <div className="rounded-xl bg-slate-50 p-3.5 text-xs text-slate-700 space-y-2">
            <p>
              Total vendido en el turno:{' '}
              <strong className="text-slate-900">
                {formatMoney(endShiftResult.closedShift?.totalVendido || 0, config)}
              </strong>{' '}
              ({endShiftResult.closedShift?.ventasCount || 0} ventas)
            </p>
            {endShiftResult.closedShift?.desgloseBilletes && (
              <div className="border-t border-slate-200/80 pt-2 space-y-1.5">
                <p>
                  Dinero contado en caja:{' '}
                  <strong className="text-emerald-700">
                    {formatMoney(endShiftResult.closedShift.desgloseBilletes.total || 0, config)}
                  </strong>{' '}
                  ({endShiftResult.closedShift.desgloseBilletes.totalBilletes || 0}{' '}
                  {(endShiftResult.closedShift.desgloseBilletes.totalBilletes || 0) === 1
                    ? 'billete'
                    : 'billetes'}
                  )
                </p>
                {Array.isArray(endShiftResult.closedShift.desgloseBilletes.billetes) &&
                  endShiftResult.closedShift.desgloseBilletes.billetes.length > 0 && (
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {endShiftResult.closedShift.desgloseBilletes.billetes.map((item) => (
                        <span
                          key={item.denominacion}
                          className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                        >
                          {item.cantidad} × {formatDenomination(item.denominacion)}
                        </span>
                      ))}
                    </div>
                  )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-3">
            {endShiftResult.pdfUrl && (
              <a
                href={endShiftResult.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white shadow-md ${
                  isSage ? 'rounded-[16px] lg-btn-petrol' : 'rounded-xl bg-gradient-to-r from-violet-600 to-blue-600'
                }`}
              >
                <FileText className="h-4 w-4" />
                Ver / Imprimir PDF de reconteo
              </a>
            )}
            <button
              type="button"
              onClick={() => setEndShiftResult(null)}
              className={`px-5 py-2.5 text-sm font-semibold text-white shadow-md ${
                isSage ? 'rounded-[16px] lg-btn-sage' : 'rounded-xl bg-emerald-600 hover:bg-emerald-700'
              }`}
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
    if (myOpenRequest?.estado === 'approved') {
      const assignedInventory = myOpenRequest.inventarioAsignado || null;
      const assignedItems = Array.isArray(assignedInventory?.items) ? assignedInventory.items : [];

      return (
        <>
          {endShiftResultModal}
          <div className="mx-auto max-w-3xl py-4">
            <div
              className={`p-6 space-y-5 ${
                isSage ? 'lg-soft-card' : 'rounded-2xl border border-slate-200/80 bg-white shadow-md'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white shadow-md ${
                      isSage ? 'bg-[var(--lg-sage)]' : 'rounded-xl bg-gradient-to-br from-violet-600 to-blue-600'
                    }`}
                  >
                    <ClipboardCheck className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      Inventario asignado para tu turno
                    </h2>
                    <p className="text-xs text-slate-500">
                      Asignado por{' '}
                      <strong className="text-slate-700">
                        {myOpenRequest.revisadoPor || assignedInventory?.asignadoPor || 'Administrador'}
                      </strong>
                      {myOpenRequest.revisadoEn ? ` el ${formatDateEs(myOpenRequest.revisadoEn)}` : ''}. Revisa el reconteo de inventario (solo lectura) y confirma si lo aceptas o lo rechazas.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    setShiftError('');
                    await onRefreshShift?.();
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Actualizar
                </button>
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

              {/* Resumen solo lectura */}
              <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-3">
                <div>
                  <p className="text-slate-500">Artículos en inventario</p>
                  <p className="mt-0.5 text-base font-extrabold text-slate-900">
                    {assignedInventory?.totalArticulos ?? assignedItems.length}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Total de unidades</p>
                  <p className="mt-0.5 text-base font-extrabold text-violet-700">
                    {assignedInventory?.totalUnidades ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Fondo inicial de caja</p>
                  <p className="mt-0.5 text-base font-extrabold text-emerald-700">
                    {formatMoney(myOpenRequest.fondoInicial || 0, config)}
                  </p>
                </div>
              </div>

              {myOpenRequest.notasAdmin && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900">
                  <span className="font-bold">Observaciones del Administrador: </span>
                  {myOpenRequest.notasAdmin}
                </div>
              )}

              {/* Listado completo del reconteo de inventario en modo solo lectura */}
              {assignedItems.length > 0 ? (
                <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                  {assignedItems.map((item) => (
                    <div
                      key={item.id || item.producto}
                      className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-xs font-bold text-slate-400">
                          {item.imagen ? (
                            <img src={item.imagen} alt={item.producto} className="h-full w-full object-cover" />
                          ) : (
                            initialsOf(item.producto)
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">{item.producto}</p>
                          <p className="text-xs text-slate-500">
                            {item.categoria ? `${item.categoria} · ` : ''}
                            {formatMoney(item.precio, config)} / {item.unidad || 'ud.'}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="rounded-xl bg-violet-50 px-3 py-1.5 text-sm font-extrabold text-violet-800">
                          {item.cantidadAsignada} {item.unidad || 'ud.'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-center text-xs text-slate-600">
                  No hay artículos con inventario asignado en este reconteo.
                </div>
              )}

              {/* Solo dos opciones: Rechazar inventario o Aceptar inventario */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={respondingInventory}
                  onClick={() => {
                    setRejectInvReason('');
                    setRejectInvModalOpen(true);
                  }}
                  className={`inline-flex min-h-[46px] items-center gap-2 border px-5 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                    isSage
                      ? 'rounded-[16px] border-[var(--lg-coral)]/50 bg-[var(--lg-coral-soft)] text-[var(--lg-coral-dark)] hover:bg-[var(--lg-coral)] hover:text-white'
                      : 'rounded-xl border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                  }`}
                >
                  <XCircle className="h-5 w-5" />
                  Rechazar inventario
                </button>

                <button
                  type="button"
                  disabled={respondingInventory}
                  onClick={handleAcceptInventory}
                  className={`inline-flex min-h-[46px] items-center gap-2 px-6 py-2.5 text-sm font-bold text-white shadow-md transition disabled:cursor-not-allowed disabled:opacity-45 ${
                    isSage
                      ? 'rounded-[16px] lg-btn-sage'
                      : 'rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 shadow-emerald-600/20 hover:opacity-95'
                  }`}
                >
                  <CheckCircle2 className="h-5 w-5" />
                  {respondingInventory ? 'Abriendo turno...' : 'Aceptar inventario'}
                </button>
              </div>
            </div>
          </div>

          <Modal
            open={rejectInvModalOpen}
            onClose={() => {
              if (!respondingInventory) setRejectInvModalOpen(false);
            }}
            theme={theme}
            title="Rechazar inventario asignado"
            subtitle="Se notificará al Administrador para que revise y vuelva a asignar el inventario."
            maxWidth="max-w-md"
          >
            <form onSubmit={handleConfirmRejectInventory} className="space-y-4">
              <div>
                <label htmlFor="reject-inv-reason" className="block text-xs font-semibold text-slate-700">
                  Motivo del rechazo (opcional)
                </label>
                <input
                  id="reject-inv-reason"
                  type="text"
                  maxLength={180}
                  value={rejectInvReason}
                  onChange={(e) => setRejectInvReason(e.target.value)}
                  placeholder="Ej: Faltan 2 unidades de agua en el estante..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-rose-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={respondingInventory}
                  onClick={() => setRejectInvModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  disabled={respondingInventory}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {respondingInventory ? 'Enviando...' : 'Confirmar rechazo'}
                </button>
              </div>
            </form>
          </Modal>
        </>
      );
    }

    const isPendingApproval = myOpenRequest?.estado === 'pending';
    const wasLastRejected = !myOpenRequest && myLatestRequest?.estado === 'rejected';
    const waitingAfterInventoryRejection = Boolean(isPendingApproval && myOpenRequest?.rechazoCajera);

    return (
      <>
        {endShiftResultModal}
        <div className="mx-auto max-w-lg py-8">
        <div
          className={`p-7 ${
            isSage ? 'lg-soft-card' : 'rounded-2xl border border-slate-200/80 bg-white shadow-md'
          }`}
        >
          <div className="flex flex-col items-center text-center">
            <div
              className={`flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-lg ${
                isSage
                  ? isPendingApproval
                    ? 'bg-[var(--lg-gold)] text-[var(--lg-ink)]'
                    : 'bg-[var(--lg-petrol)]'
                  : isPendingApproval
                    ? 'bg-gradient-to-br from-amber-500 to-orange-500 shadow-amber-500/25'
                    : 'bg-gradient-to-br from-violet-600 to-blue-600 shadow-violet-600/25'
              }`}
            >
              {isPendingApproval ? <Hourglass className="h-7 w-7" /> : <Clock className="h-7 w-7" />}
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">
              {isPendingApproval ? 'Esperando asignación de inventario' : 'Inicio de Turno en Caja'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {waitingAfterInventoryRejection ? (
                <>
                  Rechazaste el inventario anterior. Esperando a que el <strong className="text-slate-800">Administrador</strong> revise el reconteo y te asigne nuevamente el inventario.
                </>
              ) : isPendingApproval ? (
                <>
                  Tu solicitud de inicio de turno fue enviada al <strong className="text-slate-800">Administrador</strong>. Esta pantalla te mostrará el reconteo de inventario en cuanto te sea asignado.
                </>
              ) : (
                <>
                  Hola, <strong className="text-slate-800">{currentUser.nombre} {currentUser.apellido}</strong>. Pulsa <strong className="text-slate-800">Comenzar turno</strong> para enviar una solicitud al Administrador y recibir tu inventario inicial.
                </>
              )}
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

          {wasLastRejected && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 text-xs text-rose-800">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div className="space-y-0.5">
                <p className="font-bold">
                  Tu última solicitud fue rechazada por {myLatestRequest.revisadoPor || 'Administrador'}
                </p>
                {myLatestRequest.revisadoEn && (
                  <p className="text-rose-700/90">{formatDateEs(myLatestRequest.revisadoEn)}</p>
                )}
                {myLatestRequest.notasAdmin && (
                  <p className="font-medium text-rose-900">Motivo: {myLatestRequest.notasAdmin}</p>
                )}
              </div>
            </div>
          )}

          {isPendingApproval ? (
            <div className="mt-6 space-y-3">
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">Estado de la solicitud</span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-200/80 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-600" />
                    Pendiente
                  </span>
                </div>
                <p className="text-amber-800">
                  Enviada el {formatDateEs(myOpenRequest.creadoEn)}
                </p>
                {myOpenRequest.notasCajero && (
                  <p className="text-amber-800">Nota: &ldquo;{myOpenRequest.notasCajero}&rdquo;</p>
                )}
              </div>

              <button
                type="button"
                onClick={async () => {
                  setShiftError('');
                  await onRefreshShift?.();
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Comprobar estado de la solicitud
              </button>

              <button
                type="button"
                disabled={cancellingRequest}
                onClick={handleCancelMyRequest}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                {cancellingRequest ? 'Cancelando...' : 'Cancelar solicitud'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleRequestStartShift} className="mt-6 space-y-3">
              <div>
                <label htmlFor="shift-request-note" className="block text-xs font-semibold text-slate-700">
                  Nota para el Administrador (opcional)
                </label>
                <input
                  id="shift-request-note"
                  type="text"
                  maxLength={180}
                  value={requestNotes}
                  onChange={(e) => setRequestNotes(e.target.value)}
                  placeholder="Ej: Lista para abrir turno de la tarde..."
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={startingShift}
                className={`flex min-h-[48px] w-full items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white shadow-md transition disabled:opacity-50 ${
                  isSage
                    ? 'rounded-[16px] lg-btn-sage'
                    : 'rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 shadow-violet-600/25 hover:opacity-95'
                }`}
              >
                <Send className="h-4 w-4" />
                {startingShift ? 'Enviando solicitud...' : 'Comenzar turno'}
              </button>

              <button
                type="button"
                onClick={async () => {
                  setShiftError('');
                  await onRefreshShift?.();
                }}
                className={`flex min-h-[44px] w-full items-center justify-center gap-1.5 border px-4 py-2 text-xs font-semibold ${
                  isSage
                    ? 'rounded-[14px] border-[var(--lg-border)] bg-[var(--lg-cream)] text-[var(--lg-petrol)] hover:bg-[var(--lg-petrol-soft)]'
                    : 'rounded-xl border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Comprobar estado del turno
              </button>
            </form>
          )}
        </div>
      </div>
      </>
    );
  }

  return (
    <>
      {endShiftResultModal}

      <div className="flex flex-col gap-3.5 md:min-h-0 md:flex-1 md:overflow-hidden">

      {myPendingCloseRequest && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <Hourglass className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">
                Solicitud de cierre enviada al Administrador · Cuadre:{' '}
                {formatMoney(myPendingCloseRequest.dineroContado, config)} (
                {myPendingCloseRequest.desgloseBilletes?.totalBilletes || 0} billetes)
              </p>
              <p className="text-amber-800">
                Enviada el {formatDateEs(myPendingCloseRequest.creadoEn)}. El turno se cerrará automáticamente cuando el Administrador apruebe el cuadre.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onRefreshShift?.()}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Actualizar
            </button>
            <button
              type="button"
              disabled={cancellingCloseRequest}
              onClick={handleCancelMyCloseRequest}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
            >
              <XCircle className="h-3.5 w-3.5" />
              {cancellingCloseRequest ? 'Cancelando...' : 'Cancelar cierre'}
            </button>
          </div>
        </div>
      )}

      {myRejectedCloseRequest && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div>
            <p className="font-bold">
              Tu solicitud de cierre fue rechazada por{' '}
              {myRejectedCloseRequest.revisadoPor || 'Administrador'} (
              {formatDateEs(myRejectedCloseRequest.revisadoEn || myRejectedCloseRequest.actualizadoEn)})
            </p>
            {myRejectedCloseRequest.notasAdmin && (
              <p className="mt-0.5 font-medium text-rose-900">
                Motivo: {myRejectedCloseRequest.notasAdmin}
              </p>
            )}
            <p className="mt-0.5 text-rose-700">
              Verifica el cuadre de caja y vuelve a pulsar <strong>Finalizar turno</strong> cuando esté listo.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 md:min-h-0 md:flex-1 md:grid-cols-[minmax(0,1fr)_390px] lg:grid-cols-[minmax(0,1fr)_440px] xl:grid-cols-[minmax(0,1fr)_490px] md:grid-rows-[minmax(0,1fr)]">
        {/* Left: Visual Catalog */}
        <div className="flex min-w-0 flex-col gap-3.5 md:min-h-0 md:h-full">
          <div
            className={`shrink-0 p-3.5 space-y-2.5 ${
              isSage ? 'lg-soft-card' : 'rounded-2xl border border-slate-200/80 bg-white shadow-sm'
            }`}
          >
            <div className="relative">
              <Search
                className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${
                  isSage ? 'text-[var(--lg-muted)]' : 'text-slate-400'
                }`}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar artículo por nombre, descripción o categoría..."
                className={`w-full rounded-[14px] border py-2.5 pl-10 pr-4 text-sm focus:bg-white focus:outline-none focus:ring-2 ${
                  isSage
                    ? 'min-h-[46px] border-[var(--lg-border)] bg-[var(--lg-cream)] text-[var(--lg-ink)] focus:border-[var(--lg-sage)] focus:ring-[var(--lg-sage)]/20'
                    : 'border-slate-200 bg-slate-50 text-slate-800 focus:border-violet-500 focus:ring-violet-500/20'
                }`}
              />
            </div>

            {categories.length > 0 && (
              <div className="flex flex-wrap gap-2.5">
                {['Todas', ...categories].map((cat) => {
                  const catImg = cat !== 'Todas' ? categoryImageByName.get(cat.trim().toLowerCase()) : null;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCat(cat)}
                      className={`inline-flex min-h-[48px] items-center gap-2.5 text-sm font-bold uppercase tracking-wide transition active:scale-[0.98] ${
                        catImg ? 'pl-2 pr-4 py-1.5' : 'px-4 py-2.5'
                      } ${
                        isSage
                          ? `rounded-[16px] ${
                              activeCat === cat
                                ? 'lg-btn-sage'
                                : 'border border-[var(--lg-border)] bg-[var(--lg-cream)] text-[var(--lg-ink)] hover:bg-[var(--lg-sage-soft)]'
                            }`
                          : `rounded-xl ${
                              activeCat === cat
                                ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white shadow-md'
                                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-violet-300 hover:bg-slate-100'
                            }`
                      }`}
                    >
                      {catImg && (
                        <img
                          src={catImg}
                          alt={cat}
                          className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-white/70"
                        />
                      )}
                      {cat}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-1">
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
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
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
                    className={`group relative flex flex-col overflow-hidden text-left transition-all duration-150 ${
                      isSage
                        ? 'lg-soft-card lg-soft-interactive hover:border-[var(--lg-sage)]'
                        : 'rounded-2xl border border-slate-200/80 bg-white shadow-sm hover:-translate-y-0.5 hover:border-violet-400 hover:shadow-md active:scale-[0.98]'
                    } ${disabledOut ? 'opacity-60' : ''}`}
                  >
                    {p.itemType === 'elaborated' && (
                      <span
                        className={`absolute left-2.5 top-2.5 z-10 rounded-full px-2 py-0.5 text-[10px] font-bold text-white shadow-xs ${
                          isSage ? 'bg-[var(--lg-petrol)]' : 'bg-violet-600/90'
                        }`}
                      >
                        Elaborado
                      </span>
                    )}
                    {isTracked && (
                      <span
                        className={`absolute left-2.5 top-2.5 z-10 rounded-full px-2 py-0.5 text-[11px] font-bold text-white shadow-xs ${
                          isOut
                            ? isSage
                              ? 'bg-[var(--lg-coral)]'
                              : 'bg-rose-600'
                            : isLow
                              ? isSage
                                ? 'bg-[var(--lg-gold)] text-[var(--lg-ink)]'
                                : 'bg-amber-600'
                              : isSage
                                ? 'bg-[var(--lg-petrol)]/90'
                                : 'bg-slate-900/75'
                        }`}
                      >
                        {isOut ? 'Agotado' : `${p.stock} ${p.unidad || 'ud.'}`}
                      </span>
                    )}

                    {inCartQty > 0 && (
                      <span
                        className={`absolute right-2.5 top-2.5 z-10 rounded-full px-2.5 py-0.5 text-xs font-bold text-white shadow-md ${
                          isSage ? 'bg-[var(--lg-sage)]' : 'bg-gradient-to-r from-violet-600 to-blue-600'
                        }`}
                      >
                        x{inCartQty}
                      </span>
                    )}

                    <div
                      className={`aspect-[4/3] w-full overflow-hidden border-b flex items-center justify-center ${
                        isSage
                          ? 'border-[var(--lg-border)] bg-[var(--lg-cream)]'
                          : 'border-slate-100 bg-slate-100'
                      }`}
                    >
                      {p.imagen ? (
                        <img
                          src={p.imagen}
                          alt={p.producto}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <span className={`text-xl font-bold ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-400'}`}>
                          {initialsOf(p.producto)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-1 items-center justify-center px-2.5 py-2.5 text-center">
                      <h3 className={`line-clamp-2 text-xs sm:text-sm font-bold leading-snug ${isSage ? 'text-[var(--lg-ink)]' : 'text-slate-900'}`}>
                        {p.producto}
                      </h3>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
          </div>
        </div>

        {/* Right: Shopping Cart */}
        <aside
          className={`flex flex-col overflow-hidden bg-white md:min-h-0 md:h-full md:max-h-full ${
            isSage ? 'lg-soft-card' : 'rounded-2xl border border-slate-200/80 shadow-md'
          }`}
        >
          <div
            className={`shrink-0 flex items-center justify-between border-b bg-white px-4 py-2.5 ${
              isSage ? 'border-[var(--lg-border)]' : 'border-slate-100'
            }`}
          >
            <div className="flex items-center gap-2">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-xl border bg-white ${
                  isSage
                    ? 'border-[var(--lg-border)] text-[var(--lg-petrol)]'
                    : 'border-slate-200 text-violet-600'
                }`}
              >
                <ShoppingCart className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Cesta de la compra</h2>
                <p className="text-[11px] text-slate-500">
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
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-50 hover:text-rose-600 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Vaciar
            </button>
          </div>

          <div className="bg-white px-4 py-1 divide-y divide-slate-100 md:min-h-0 md:flex-1 md:overflow-y-auto">
            {cart.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                Haz clic en cualquier artículo de la izquierda para añadirlo a la cesta.
              </p>
            ) : (
              cart.map((item) => {
                const isServiceItem = Boolean(
                  item.isService || String(item.id || '').startsWith('service:')
                );
                const itemImage = item.imagen || imageByItemId.get(item.id) || '';
                const lineTotal = roundCurrency(item.precio * item.cantidad);
                return (
                  <div key={item.id} className="flex items-stretch gap-2.5 py-1">
                    {/* Foto a la izquierda cubriendo desde el nombre hasta el - + */}
                    <div
                      className={`flex w-14 min-h-[50px] shrink-0 self-stretch items-center justify-center overflow-hidden rounded-xl border bg-white ${
                        isSage ? 'border-[var(--lg-border)]' : 'border-slate-200'
                      }`}
                    >
                      {itemImage ? (
                        <img
                          src={itemImage}
                          alt={item.producto}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span
                          className={`text-xs font-extrabold ${
                            isSage ? 'text-[var(--lg-muted)]' : 'text-slate-400'
                          }`}
                        >
                          {initialsOf(item.producto)}
                        </span>
                      )}
                    </div>

                    {/* Nombre, precio unitario y debajo - + compacto */}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <p
                            className={`truncate text-[13px] font-bold leading-tight ${
                              isSage ? 'text-[var(--lg-ink)]' : 'text-slate-900'
                            }`}
                            title={item.producto}
                          >
                            {item.producto}
                          </p>
                          {isServiceItem && (
                            <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              Servicio
                            </span>
                          )}
                        </div>
                        <p
                          className={`truncate text-[11px] font-semibold leading-tight tabular-nums ${
                            isSage ? 'text-[var(--lg-muted)]' : 'text-slate-500'
                          }`}
                        >
                          {isServiceItem && item.descripcion
                            ? `${formatMoney(item.precio, config)} · ${item.descripcion}`
                            : formatMoney(item.precio, config)}
                        </p>
                      </div>

                      <div
                        className={`inline-flex items-center rounded-lg border bg-white p-0.5 ${
                          isSage ? 'border-[var(--lg-border)]' : 'border-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.id, item.cantidad - 1)}
                          aria-label={`Restar ${item.producto}`}
                          className="flex h-[22px] w-[22px] items-center justify-center rounded-md text-slate-700 hover:bg-slate-50"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        {isServiceItem ? (
                          <span className="w-6 text-center text-[11px] font-extrabold text-slate-900">
                            {item.cantidad}
                          </span>
                        ) : (
                          <>
                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={item.cantidad}
                              onChange={(e) => onUpdateQty(item.id, e.target.value)}
                              aria-label={`Cantidad de ${item.producto}`}
                              className="h-[22px] w-6 bg-transparent text-center text-[11px] font-extrabold text-slate-900 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.id, item.cantidad + 1)}
                              aria-label={`Sumar ${item.producto}`}
                              className="flex h-[22px] w-[22px] items-center justify-center rounded-md text-slate-700 hover:bg-slate-50"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* A la derecha: precio final */}
                    <span
                      className={`shrink-0 pt-0.5 text-right text-sm font-extrabold tabular-nums whitespace-nowrap ${
                        isSage ? 'text-[var(--lg-petrol)]' : 'text-slate-900'
                      }`}
                    >
                      {formatMoney(lineTotal, config)}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          <div
            className={`shrink-0 border-t bg-white p-3 space-y-2 ${
              isSage ? 'border-[var(--lg-border)]' : 'border-slate-100'
            }`}
          >
            <div className="rounded-xl border border-slate-200 bg-white p-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="tpv-cash-received" className="text-xs font-semibold text-slate-700">
                  Dinero entregado
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={cart.length === 0 || total <= 0}
                    onClick={() => setCashReceived(total.toFixed(2))}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Exacto
                  </button>
                  <input
                    id="tpv-cash-received"
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    placeholder="0.00"
                    className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right text-sm font-bold text-slate-900 focus:border-violet-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Cambio a devolver:</span>
                <strong className="text-sm text-emerald-700">{formatMoney(change, config)}</strong>
              </div>

              {cart.length > 0 && !cashValid && (
                <p
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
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

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={180}
              placeholder="Nota o referencia del ticket (opcional)..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-violet-500 focus:outline-none"
            />

            <div className="flex items-baseline justify-between border-t border-dashed border-slate-300 pt-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Total</span>
              <span className="text-2xl font-extrabold text-slate-900">{formatMoney(total, config)}</span>
            </div>

            <button
              type="button"
              disabled={!canSell}
              onClick={handleSave}
              className={`min-h-[44px] w-full px-4 py-2.5 text-sm font-bold text-white shadow-md transition disabled:cursor-not-allowed disabled:opacity-45 ${
                isSage
                  ? 'rounded-[16px] lg-btn-sage'
                  : 'rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 shadow-emerald-600/20 hover:opacity-95'
              }`}
            >
              {saving
                ? cartElaboratedSummary.hasElaborated
                  ? 'Guardando venta y enviando a elaborar...'
                  : 'Guardando venta y generando PDF...'
                : cartElaboratedSummary.hasElaborated
                  ? 'Cobrar y enviar a elaborar'
                  : 'Guardar venta y generar PDF'}
            </button>
          </div>
        </aside>
      </div>
      </div>

      {/* Modal separado: Reconteo de inventario */}
      <Modal
        open={recountModalOpen}
        onClose={() => setRecountModalOpen(false)}
        theme={theme}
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
        theme={theme}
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
            <div
              className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
                isSage ? 'bg-[var(--lg-sage-soft)] text-[var(--lg-sage)]' : 'bg-emerald-100 text-emerald-600'
              }`}
            >
              <CheckCircle2 className="h-8 w-8" />
            </div>

            {Array.isArray(saleResult?.kitchenOrders) && saleResult.kitchenOrders.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {saleResult.kitchenOrders.map((ko) => (
                  <span
                    key={ko.id}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                      ko.destinoKds === 'bar'
                        ? 'bg-violet-100 text-violet-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    <Send className="h-3.5 w-3.5" />
                    {ko.numeroComanda} · {ko.destinoKds === 'bar' ? 'Bar' : 'Cocina'}
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-3">
              {recountResult.pdfUrl && (
                <a
                  href={recountResult.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white shadow-md ${
                    isSage ? 'rounded-[16px] lg-btn-petrol' : 'rounded-xl bg-gradient-to-r from-violet-600 to-blue-600'
                  }`}
                >
                  <FileText className="h-4 w-4" />
                  Ver / Imprimir PDF de reconteo
                </a>
              )}
              <button
                type="button"
                onClick={() => setRecountResult(null)}
                className={`px-5 py-2.5 text-sm font-semibold text-white shadow-md ${
                  isSage ? 'rounded-[16px] lg-btn-sage' : 'rounded-xl bg-emerald-600 hover:bg-emerald-700'
                }`}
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
        theme={theme}
        title="Finalizar turno"
        subtitle={activeShift ? `Cajera / Responsable: ${activeShift.nombreCompleto}` : ''}
        maxWidth="max-w-3xl"
      >
        {activeShift && (
          <form onSubmit={handleConfirmEndShift} className="space-y-4">
            <p className="text-xs text-slate-500">
              Inserta la cantidad de billetes por denominación que hay en caja. Al confirmar, se enviará una solicitud de cierre al Administrador con el cuadre completo de caja para su aprobación.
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

            {Array.isArray(activeShift.reconteos) && activeShift.reconteos.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  Reconteo de artículos listo ({formatDateEs(activeShift.reconteos[0].fecha)}) · Se incluirá en Artículos entregados.
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                  Aún no has hecho el Reconteo de inventario de este turno.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEndShiftModalOpen(false);
                    openRecountModal();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-violet-700"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  Hacer reconteo ahora
                </button>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Banknote className="h-4 w-4 text-emerald-600" />
                  Desglose de billetes en caja ({config?.currencySymbol || 'CUP'})
                </span>
                {endCashCheck.hasAnyInput && (
                  <button
                    type="button"
                    onClick={() => {
                      if (endShiftError) setEndShiftError('');
                      setEndShiftBills(createEmptyBillCounts());
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Limpiar cantidades
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {CASH_DENOMINATIONS.map((denom) => {
                  const key = String(denom);
                  const rawVal = endShiftBills[key] ?? '';
                  const trimmed = String(rawVal).trim();
                  const isInvalid = trimmed !== '' && !/^\d+$/.test(trimmed);
                  const qty = !isInvalid && trimmed !== '' ? Number(trimmed) : 0;
                  const subtotal = roundCurrency(denom * qty);

                  return (
                    <div
                      key={denom}
                      className={`flex items-center gap-2 overflow-hidden rounded-xl border px-2.5 py-2 transition ${
                        isInvalid
                          ? 'border-rose-300 bg-rose-50/70'
                          : qty > 0
                            ? 'border-violet-200 bg-violet-50/50'
                            : 'border-slate-200 bg-white'
                      }`}
                    >
                      <label
                        htmlFor={`end-shift-bill-${denom}`}
                        className="shrink-0"
                      >
                        <span className="inline-flex w-[4.25rem] justify-end rounded-lg bg-slate-100 px-2 py-1 font-mono text-xs font-extrabold text-slate-900">
                          {formatDenomination(denom)}
                        </span>
                      </label>

                      <div className="flex shrink-0 items-center gap-1">
                        <span className="text-[11px] font-semibold text-slate-400">×</span>
                        <input
                          id={`end-shift-bill-${denom}`}
                          type="number"
                          min="0"
                          step="1"
                          inputMode="numeric"
                          value={rawVal}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => {
                            if (endShiftError) setEndShiftError('');
                            const nextVal = e.target.value;
                            setEndShiftBills((prev) => ({ ...prev, [key]: nextVal }));
                          }}
                          placeholder="0"
                          aria-label={`Cantidad de billetes de ${denom}`}
                          className={`w-[4.25rem] rounded-lg border px-2 py-1 text-right text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 ${
                            isInvalid
                              ? 'border-rose-400 bg-white focus:border-rose-500 focus:ring-rose-500/20'
                              : 'border-slate-300 bg-white focus:border-violet-500 focus:ring-violet-500/20'
                          }`}
                        />
                      </div>

                      <span
                        className={`min-w-0 flex-1 text-right text-xs font-bold tabular-nums whitespace-nowrap ${
                          qty > 0 ? 'text-violet-700' : 'text-slate-400'
                        }`}
                      >
                        {formatMoney(subtotal, config)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div
              className={`rounded-xl border p-3.5 ${
                endCashCheck.hasInvalid
                  ? 'border-rose-200 bg-rose-50/70'
                  : endCashCheck.matches
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-600">
                    Total dinero en caja ({endCashCheck.totalBills}{' '}
                    {endCashCheck.totalBills === 1 ? 'billete' : 'billetes'})
                  </p>
                  <p className="mt-0.5 text-xl font-extrabold text-slate-900">
                    {endCashCheck.entered !== null
                      ? formatMoney(endCashCheck.entered, config)
                      : '—'}
                  </p>
                </div>

                {endCashCheck.hasInvalid ? (
                  <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-700">
                    Cantidad inválida
                  </span>
                ) : (
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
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

              {endCashCheck.hasInvalid ? (
                <p className="mt-1.5 text-xs font-semibold text-rose-700">
                  Las cantidades de billetes deben ser números enteros mayores o iguales a 0.
                </p>
              ) : !endCashCheck.matches ? (
                <p className="mt-1.5 text-xs font-semibold text-rose-700">
                  El total contado en caja debe coincidir exactamente con el total de ventas ({formatMoney(endCashCheck.expectedTotal, config)}).
                </p>
              ) : null}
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
                disabled={!endCashCheck.matches || endCashCheck.hasInvalid || endingShift}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" />
                {endingShift ? 'Enviando solicitud...' : 'Enviar solicitud de cierre'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Alerta: no se puede cerrar turno si hay mesas ocupadas */}
      <Modal
        open={occupiedTablesAlert.length > 0}
        onClose={() => setOccupiedTablesAlert([])}
        theme={theme}
        title="No se puede cerrar el turno"
        subtitle="Hay mesas ocupadas con cuentas abiertas."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-rose-950">
                {occupiedTablesAlert.length === 1
                  ? 'Primero tienes que cobrar el ticket de la mesa que está ocupada.'
                  : 'Primero tienes que cobrar los tickets de las mesas que están ocupadas.'}
              </p>
              <p className="mt-1 text-xs text-rose-800">
                Cierra todas las cuentas pendientes en Restaurante antes de finalizar tu turno.
              </p>
            </div>
          </div>

          <div className="max-h-60 space-y-2 overflow-y-auto">
            {occupiedTablesAlert.map((tbl) => (
              <div
                key={tbl.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 font-bold text-slate-900">
                    <UtensilsCrossed className="h-3.5 w-3.5 text-amber-600" />
                    {tbl.nombre}
                    {tbl.areaNombre && (
                      <span className="font-normal text-slate-500">({tbl.areaNombre})</span>
                    )}
                  </p>
                  {(tbl.openAccounts || []).length > 0 && (
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {(tbl.openAccounts || [])
                        .map((acc) => `${acc.numeroCuenta} (${acc.estado === 'pendiente_cobro' ? 'Solicita cobro' : 'Ocupada'})`)
                        .join(' · ')}
                    </p>
                  )}
                </div>
                <span className="shrink-0 font-extrabold text-violet-700">
                  {formatMoney(tbl.totalAcumulado || 0, config)}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setOccupiedTablesAlert([])}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Entendido
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => {
                  setOccupiedTablesAlert([]);
                  onNavigate('restaurant-tables');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95"
              >
                <UtensilsCrossed className="h-3.5 w-3.5" />
                Ir a Restaurante
              </button>
            )}
          </div>
        </div>
      </Modal>

      {/* Sale confirmation modal: ONLY Ver / Imprimir PDF & Nueva venta */}
      <Modal
        open={Boolean(saleResult)}
        onClose={() => setSaleResult(null)}
        theme={theme}
        title={saleResult ? `Ticket ${saleResult.sale.numeroTicket} guardado` : ''}
        subtitle={
          saleResult ? `Total de la venta: ${formatMoney(saleResult.sale.total, config)}` : ''
        }
      >
        {saleResult && (
          <div className="space-y-5 text-center">
            <div
              className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
                isSage ? 'bg-[var(--lg-sage-soft)] text-[var(--lg-sage)]' : 'bg-emerald-100 text-emerald-600'
              }`}
            >
              <CheckCircle2 className="h-8 w-8" />
            </div>

            {Array.isArray(saleResult.kitchenOrders) && saleResult.kitchenOrders.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {saleResult.kitchenOrders.map((ko) => (
                  <span
                    key={ko.id}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                      ko.destinoKds === 'bar'
                        ? 'bg-violet-100 text-violet-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    <Send className="h-3.5 w-3.5" />
                    {ko.numeroComanda} · {ko.destinoKds === 'bar' ? 'Bar' : 'Cocina'}
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-3">
              <a
                href={saleResult.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white shadow-md ${
                  isSage ? 'rounded-[16px] lg-btn-petrol' : 'rounded-xl bg-gradient-to-r from-violet-600 to-blue-600'
                }`}
              >
                <FileText className="h-4 w-4" />
                Ver / Imprimir PDF
              </a>
              <button
                type="button"
                onClick={() => setSaleResult(null)}
                className={`px-5 py-2.5 text-sm font-semibold text-white shadow-md ${
                  isSage ? 'rounded-[16px] lg-btn-sage' : 'rounded-xl bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                Nueva venta
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
