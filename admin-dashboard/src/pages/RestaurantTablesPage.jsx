import { useEffect, useMemo, useState } from 'react';
import {
  UtensilsCrossed,
  Plus,
  Minus,
  Trash2,
  Search,
  Send,
  ArrowLeft,
  ArrowRightLeft,
  Split,
  Receipt,
  Settings2,
  Users,
  Clock,
  RefreshCw,
  CheckCircle2,
  FileText,
  ChefHat,
  MessageSquare,
  Bell,
  Lock,
  Pencil,
  Check,
  X,
  RotateCcw
} from 'lucide-react';
import Modal from '../components/ui/Modal';
import Badge from '../components/ui/Badge';
import WaiterTablesView from '../components/restaurant/WaiterTablesView';
import WaiterAccountWorkspace from '../components/restaurant/WaiterAccountWorkspace';
import { apiFetch } from '../utils/api';
import { formatDateEs, formatMoney, initialsOf, roundCurrency } from '../utils/format';

const TABLE_STATUS_STYLE = {
  libre: {
    label: 'Libre',
    card: 'border-emerald-200 bg-emerald-50/50 hover:border-emerald-400',
    badge: 'bg-emerald-600 text-white'
  },
  ocupada: {
    label: 'Ocupada',
    card: 'border-blue-200 bg-blue-50/60 hover:border-blue-400',
    badge: 'bg-blue-600 text-white'
  },
  pendiente: {
    label: 'Pendiente de cobro',
    card: 'border-amber-300 bg-amber-50/80 hover:border-amber-500',
    badge: 'bg-amber-500 text-white'
  }
};

const KDS_LABEL = {
  pendiente: 'Pendiente',
  en_preparacion: 'En preparación',
  listo: 'Listo',
  entregado: 'Entregado'
};

export default function RestaurantTablesPage({
  overview = { areas: [], tables: [] },
  physicalProducts = [],
  elaboratedProducts = [],
  categoryList = [],
  config,
  currentUser,
  focusAccountId = null,
  onClearFocusAccount,
  quickOpenTable = null,
  onClearQuickOpenTable,
  resetViewSignal = 0,
  closedAccountId = null,
  onRefresh,
  onNotify
}) {
  const isAdmin = currentUser?.rol === 'Administrador';
  const isCashier = currentUser?.rol === 'Cajera';
  const isWaiterUi = currentUser?.rol === 'Camarero';
  const isSage = isWaiterUi || isCashier;
  const isInfoModalView = isCashier || isAdmin;
  const canCheckout = isCashier;

  const [selectedAreaId, setSelectedAreaId] = useState('all');
  const [activeAccountId, setActiveAccountId] = useState(null);
  const [accountDetail, setAccountDetail] = useState(null);
  const [loadingAccount, setLoadingAccount] = useState(false);

  // Selector de productos en cuenta (igual que Caja TPV: por categorías y tarjetas visuales)
  const [selectedCat, setSelectedCat] = useState('Todas');
  const [prodSearch, setProdSearch] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  // Modales
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [newAreaName, setNewAreaName] = useState('');
  const [newTableAreaId, setNewTableAreaId] = useState('');
  const [newTableNum, setNewTableNum] = useState('');
  const [newTableName, setNewTableName] = useState('');
  const [newTableCap, setNewTableCap] = useState('4');
  const [editingTableId, setEditingTableId] = useState(null);
  const [editTableAreaId, setEditTableAreaId] = useState('');
  const [editTableNum, setEditTableNum] = useState('');
  const [editTableName, setEditTableName] = useState('');
  const [editTableCap, setEditTableCap] = useState('4');
  const [savingEditTable, setSavingEditTable] = useState(false);

  const [openTableTarget, setOpenTableTarget] = useState(null);
  const [openGuests, setOpenGuests] = useState('2');
  const [openLabel, setOpenLabel] = useState('Principal');

  const [obsTargetItem, setObsTargetItem] = useState(null);
  const [obsInput, setObsInput] = useState('');

  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferTargetTableId, setTransferTargetTableId] = useState('');

  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [splitSelection, setSplitSelection] = useState({});
  const [splitLabel, setSplitLabel] = useState('');

  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [payMethod, setPayMethod] = useState('efectivo');
  const [cashReceived, setCashReceived] = useState('');
  const [checkoutNotes, setCheckoutNotes] = useState('');
  const [saleResult, setSaleResult] = useState(null);

  const areas = overview?.areas || [];
  const tables = overview?.tables || [];
  const hasActiveShift = Boolean(overview?.activeShift);

  const clearActiveAccountView = () => {
    setActiveAccountId(null);
    setAccountDetail(null);
    setCheckoutModalOpen(false);
    setTransferModalOpen(false);
    setSplitModalOpen(false);
    setObsTargetItem(null);
  };

  const loadAccount = async (id) => {
    if (!id) {
      setAccountDetail(null);
      return;
    }
    setLoadingAccount(true);
    try {
      const detail = await apiFetch(`/api/restaurant/accounts/${encodeURIComponent(id)}`);
      if (!detail || !['abierta', 'pendiente_cobro'].includes(detail.estado)) {
        clearActiveAccountView();
        return;
      }
      setAccountDetail(detail);
    } catch (err) {
      onNotify?.(err.message, true);
      clearActiveAccountView();
    } finally {
      setLoadingAccount(false);
    }
  };

  useEffect(() => {
    if (resetViewSignal > 0) {
      clearActiveAccountView();
    }
  }, [resetViewSignal]);

  useEffect(() => {
    if (closedAccountId && activeAccountId === closedAccountId) {
      clearActiveAccountView();
    }
  }, [closedAccountId, activeAccountId]);

  useEffect(() => {
    if (focusAccountId) {
      setCheckoutModalOpen(false);
      setActiveAccountId(focusAccountId);
      onClearFocusAccount?.();
    }
  }, [focusAccountId, onClearFocusAccount]);

  useEffect(() => {
    if (quickOpenTable && !isInfoModalView) {
      setActiveAccountId(null);
      setAccountDetail(null);
      setOpenTableTarget(quickOpenTable);
      setOpenGuests(String(Math.min(2, quickOpenTable.capacidad || 2)));
      setOpenLabel('Principal');
      onClearQuickOpenTable?.();
    }
  }, [quickOpenTable, isInfoModalView, onClearQuickOpenTable]);

  useEffect(() => {
    if (!activeAccountId) {
      setAccountDetail(null);
      return;
    }
    if (tables.length > 0) {
      const stillOpen = tables.some((t) =>
        (t.openAccounts || []).some((acc) => acc.id === activeAccountId)
      );
      if (!stillOpen) {
        clearActiveAccountView();
        return;
      }
    }
    loadAccount(activeAccountId);
  }, [activeAccountId, overview]);

  const filteredTables = useMemo(() => {
    return tables.filter((t) => {
      if (!t.activo) return false;
      if (selectedAreaId === 'all') return true;
      return t.areaId === selectedAreaId;
    });
  }, [tables, selectedAreaId]);

  const summary = useMemo(() => {
    const active = tables.filter((t) => t.activo);
    return {
      total: active.length,
      libres: active.filter((t) => t.estado === 'libre').length,
      ocupadas: active.filter((t) => t.estado === 'ocupada').length,
      pendientes: active.filter((t) => t.estado === 'pendiente').length,
      montoSalon: roundCurrency(active.reduce((s, t) => s + Number(t.totalAcumulado || 0), 0))
    };
  }, [tables]);

  const allCatalogItems = useMemo(() => {
    const physical = (Array.isArray(physicalProducts) ? physicalProducts : [])
      .filter((p) => p.activo !== false)
      .map((p) => {
        const isTracked = Boolean(p.controlarStock);
        const stock = Number(p.stock || 0);
        const isOut = isTracked && stock <= 0;
        const isLow = isTracked && stock > 0 && stock <= (p.stockMinimo ?? 5);
        return {
          key: `phys-${p.id}`,
          itemType: 'physical',
          productId: p.id,
          nombre: p.producto,
          descripcion: p.descripcion || '',
          categoria: p.categoria || '',
          imagen: p.imagen || '',
          precio: p.precio,
          controlarStock: isTracked,
          stock,
          stockMinimo: p.stockMinimo ?? 5,
          unidad: p.unidad || 'ud.',
          isTracked,
          isOut,
          isLow,
          outOfStock: isOut && !config?.allowNegativeStock,
          requiereCocina: false
        };
      });

    const elaborated = (Array.isArray(elaboratedProducts) ? elaboratedProducts : [])
      .filter((e) => e.activo !== false && e.disponibleRestaurante !== false)
      .map((e) => ({
        key: `elab-${e.id}`,
        itemType: 'elaborated',
        elaboratedProductId: e.id,
        nombre: e.nombre,
        descripcion: e.descripcion || '',
        categoria: e.categoria || 'Elaboración',
        imagen: e.imagen || '',
        codigo: e.codigo || '',
        precio: e.precioVenta,
        stockLabel: e.requiereCocina
          ? e.destinoKds === 'bar'
            ? 'KDS Bar'
            : 'KDS Cocina'
          : 'Elaborado',
        destinoKds: e.destinoKds === 'bar' ? 'bar' : 'cocina',
        controlarStock: false,
        stock: 0,
        stockMinimo: 0,
        unidad: e.unidadMedida || 'ud.',
        isTracked: false,
        isOut: false,
        isLow: false,
        outOfStock: false,
        requiereCocina: Boolean(e.requiereCocina)
      }));

    return [...physical, ...elaborated];
  }, [physicalProducts, elaboratedProducts, config?.allowNegativeStock]);

  const catalogCategories = useMemo(() => {
    return Array.from(new Set(allCatalogItems.map((p) => p.categoria).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, 'es')
    );
  }, [allCatalogItems]);

  const categoryImageByName = useMemo(() => {
    const map = new Map();
    for (const c of Array.isArray(categoryList) ? categoryList : []) {
      if (c?.nombre && c?.imagen) {
        map.set(String(c.nombre).trim().toLowerCase(), c.imagen);
      }
    }
    return map;
  }, [categoryList]);

  const activeCat =
    selectedCat === 'Todas' || catalogCategories.includes(selectedCat) ? selectedCat : 'Todas';

  const catalogItems = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return allCatalogItems.filter((item) => {
      const matchCat = activeCat === 'Todas' || item.categoria === activeCat;
      const matchText =
        !q ||
        item.nombre.toLowerCase().includes(q) ||
        (item.descripcion || '').toLowerCase().includes(q) ||
        (item.categoria || '').toLowerCase().includes(q) ||
        (item.codigo || '').toLowerCase().includes(q);
      return matchCat && matchText;
    });
  }, [allCatalogItems, activeCat, prodSearch]);

  const qtyByCatalogKey = useMemo(() => {
    const map = new Map();
    const items = Array.isArray(accountDetail?.items) ? accountDetail.items : [];
    for (const it of items) {
      if (it.estadoEnvio === 'cancelado') continue;
      const key =
        it.itemType === 'elaborated'
          ? `elab-${it.elaboratedProductId}`
          : `phys-${it.productId}`;
      map.set(key, (map.get(key) || 0) + Number(it.cantidad || 0));
    }
    return map;
  }, [accountDetail]);

  const draftItemByCatalogKey = useMemo(() => {
    const map = new Map();
    const items = Array.isArray(accountDetail?.items) ? accountDetail.items : [];
    for (const it of items) {
      if (it.estadoEnvio !== 'borrador') continue;
      const key =
        it.itemType === 'elaborated'
          ? `elab-${it.elaboratedProductId}`
          : `phys-${it.productId}`;
      map.set(key, it);
    }
    return map;
  }, [accountDetail]);

  const categoryCountMap = useMemo(() => {
    const map = new Map();
    for (const item of allCatalogItems) {
      if (!item.categoria) continue;
      map.set(item.categoria, (map.get(item.categoria) || 0) + 1);
    }
    return map;
  }, [allCatalogItems]);

  // --- Handlers Configuración Áreas y Mesas ---
  const handleCreateArea = async (e) => {
    e.preventDefault();
    if (!newAreaName.trim()) return;
    try {
      await apiFetch('/api/restaurant/areas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: newAreaName.trim() })
      });
      setNewAreaName('');
      await onRefresh?.();
      onNotify?.('Área creada');
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const handleDeleteArea = async (area) => {
    try {
      await apiFetch(`/api/restaurant/areas/${encodeURIComponent(area.id)}`, { method: 'DELETE' });
      await onRefresh?.();
      onNotify?.('Área eliminada');
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const handleCreateTable = async (e) => {
    e.preventDefault();
    const areaId = newTableAreaId || areas[0]?.id;
    if (!areaId || !newTableNum.trim()) return;
    try {
      await apiFetch('/api/restaurant/tables', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          areaId,
          numero: newTableNum.trim(),
          nombre: newTableName.trim() || `Mesa ${newTableNum.trim()}`,
          capacidad: Number(newTableCap) || 4
        })
      });
      setNewTableNum('');
      setNewTableName('');
      await onRefresh?.();
      onNotify?.('Mesa creada');
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const handleStartEditTable = (table) => {
    setEditingTableId(table.id);
    setEditTableAreaId(table.areaId || areas[0]?.id || '');
    setEditTableNum(table.numero || '');
    setEditTableName(table.nombre || '');
    setEditTableCap(String(table.capacidad || 4));
  };

  const handleCancelEditTable = () => {
    setEditingTableId(null);
    setEditTableAreaId('');
    setEditTableNum('');
    setEditTableName('');
    setEditTableCap('4');
  };

  const handleSaveEditTable = async (e) => {
    e.preventDefault();
    if (!editingTableId || savingEditTable) return;
    const areaId = editTableAreaId || areas[0]?.id;
    const numClean = editTableNum.trim();
    if (!areaId || !numClean) {
      onNotify?.('Área y número de mesa son obligatorios.', true);
      return;
    }
    setSavingEditTable(true);
    try {
      await apiFetch(`/api/restaurant/tables/${encodeURIComponent(editingTableId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          areaId,
          numero: numClean,
          nombre: editTableName.trim() || `Mesa ${numClean}`,
          capacidad: Math.max(1, Math.floor(Number(editTableCap) || 1))
        })
      });
      handleCancelEditTable();
      await onRefresh?.();
      onNotify?.('Mesa actualizada');
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setSavingEditTable(false);
    }
  };

  const handleDeleteTable = async (table) => {
    try {
      await apiFetch(`/api/restaurant/tables/${encodeURIComponent(table.id)}`, { method: 'DELETE' });
      if (editingTableId === table.id) {
        handleCancelEditTable();
      }
      await onRefresh?.();
      onNotify?.('Mesa eliminada');
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  // --- Handlers de Cuentas ---
  const handleConfirmOpenTable = async (e) => {
    e.preventDefault();
    if (!openTableTarget || busyAction) return;
    setBusyAction(true);
    try {
      const acc = await apiFetch(
        `/api/restaurant/tables/${encodeURIComponent(openTableTarget.id)}/open`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            comensales: Number(openGuests) || 1,
            etiqueta: openLabel.trim() || 'Principal'
          })
        }
      );
      setOpenTableTarget(null);
      await onRefresh?.();
      setActiveAccountId(acc.id);
      setAccountDetail(acc);
      onNotify?.(`Cuenta ${acc.numeroCuenta} abierta en ${acc.mesaNombre}`);
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddCatalogItem = async (catItem) => {
    if (!accountDetail || busyAction) return;
    setBusyAction(true);
    try {
      const updated = await apiFetch(
        `/api/restaurant/accounts/${encodeURIComponent(accountDetail.id)}/items`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemType: catItem.itemType,
            productId: catItem.productId || null,
            elaboratedProductId: catItem.elaboratedProductId || null,
            cantidad: 1
          })
        }
      );
      setAccountDetail(updated);
      await onRefresh?.();
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdateItemQty = async (item, nextQty) => {
    if (!accountDetail || busyAction) return;
    setBusyAction(true);
    try {
      if (nextQty <= 0) {
        const updated = await apiFetch(
          `/api/restaurant/accounts/${encodeURIComponent(accountDetail.id)}/items/${encodeURIComponent(item.id)}`,
          { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) }
        );
        setAccountDetail(updated);
      } else {
        const updated = await apiFetch(
          `/api/restaurant/accounts/${encodeURIComponent(accountDetail.id)}/items/${encodeURIComponent(item.id)}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cantidad: nextQty })
          }
        );
        setAccountDetail(updated);
      }
      await onRefresh?.();
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveObservation = async (e) => {
    e.preventDefault();
    if (!accountDetail || !obsTargetItem) return;
    setBusyAction(true);
    try {
      const updated = await apiFetch(
        `/api/restaurant/accounts/${encodeURIComponent(accountDetail.id)}/items/${encodeURIComponent(obsTargetItem.id)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ observaciones: obsInput.trim() })
        }
      );
      setAccountDetail(updated);
      setObsTargetItem(null);
      onNotify?.('Observación guardada');
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyAction(false);
    }
  };

  const handleMarkItemDelivered = async (item) => {
    if (!accountDetail || busyAction) return;
    setBusyAction(true);
    try {
      const updated = await apiFetch(
        `/api/restaurant/accounts/${encodeURIComponent(accountDetail.id)}/items/${encodeURIComponent(item.id)}/deliver`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) }
      );
      setAccountDetail(updated);
      await onRefresh?.();
      onNotify?.(`${item.cantidad}× ${item.productoNombre} marcado como entregado`);
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyAction(false);
    }
  };

  const handleCancelSentItem = async (item) => {
    const reason = window.prompt(`Motivo de anulación de "${item.productoNombre}" (se revertirá el stock):`, 'Error de pedido');
    if (reason === null) return;
    setBusyAction(true);
    try {
      const updated = await apiFetch(
        `/api/restaurant/accounts/${encodeURIComponent(accountDetail.id)}/items/${encodeURIComponent(item.id)}`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ motivo: reason.trim() })
        }
      );
      setAccountDetail(updated);
      await onRefresh?.();
      onNotify?.('Producto anulado y stock revertido');
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyAction(false);
    }
  };

  const handleSendKitchen = async (includeAllDrafts = false, station = 'auto') => {
    if (!accountDetail || busyAction) return;
    setBusyAction(true);
    try {
      const res = await apiFetch(
        `/api/restaurant/accounts/${encodeURIComponent(accountDetail.id)}/send-kitchen`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ includeAllDrafts, station })
        }
      );
      setAccountDetail(res.account);
      await onRefresh?.();
      const createdList =
        Array.isArray(res.kitchenOrders) && res.kitchenOrders.length > 0
          ? res.kitchenOrders
          : res.kitchenOrder
            ? [res.kitchenOrder]
            : [];
      if (createdList.length > 1) {
        const summary = createdList
          .map((o) => `${o.numeroComanda} (${o.destinoKds === 'bar' ? 'Bar' : 'Cocina'})`)
          .join(', ');
        onNotify?.(`Comandas enviadas automáticamente: ${summary}`);
      } else if (createdList.length === 1) {
        const o = createdList[0];
        onNotify?.(
          `Comanda ${o.numeroComanda} enviada a ${o.destinoKds === 'bar' ? 'Bar (KDS)' : 'Cocina (KDS)'}`
        );
      } else {
        onNotify?.('Comanda enviada');
      }
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyAction(false);
    }
  };

  const handleRequestBill = async () => {
    if (!accountDetail || busyAction) return;
    setBusyAction(true);
    try {
      const updated = await apiFetch(
        `/api/restaurant/accounts/${encodeURIComponent(accountDetail.id)}/request-bill`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) }
      );
      setAccountDetail(updated);
      await onRefresh?.();
      onNotify?.('Mesa marcada como pendiente de cobro');
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyAction(false);
    }
  };

  const handleReopenAccount = async () => {
    if (!accountDetail || busyAction) return;
    setBusyAction(true);
    try {
      const updated = await apiFetch(
        `/api/restaurant/accounts/${encodeURIComponent(accountDetail.id)}/reopen`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) }
      );
      setCheckoutModalOpen(false);
      setAccountDetail(updated);
      await onRefresh?.();
      onNotify?.(`Mesa ${updated.mesaNombre} reabierta. El cobro queda deshabilitado hasta nueva solicitud.`);
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmTransfer = async (e) => {
    e.preventDefault();
    if (!accountDetail || !transferTargetTableId || busyAction) return;
    setBusyAction(true);
    try {
      const updated = await apiFetch(
        `/api/restaurant/accounts/${encodeURIComponent(accountDetail.id)}/transfer`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targetTableId: transferTargetTableId })
        }
      );
      setAccountDetail(updated);
      setTransferModalOpen(false);
      await onRefresh?.();
      onNotify?.(`Cuenta trasladada a ${updated.mesaNombre}`);
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmSplit = async (e) => {
    e.preventDefault();
    if (!accountDetail || busyAction) return;
    const itemSplits = Object.entries(splitSelection)
      .filter(([, qty]) => Number(qty) > 0)
      .map(([itemId, qty]) => ({ itemId, cantidad: Number(qty) }));
    if (itemSplits.length === 0) return;

    setBusyAction(true);
    try {
      const res = await apiFetch(
        `/api/restaurant/accounts/${encodeURIComponent(accountDetail.id)}/split`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemSplits, etiqueta: splitLabel.trim() })
        }
      );
      setAccountDetail(res.originalAccount);
      setSplitModalOpen(false);
      setSplitSelection({});
      setSplitLabel('');
      await onRefresh?.();
      onNotify?.(`Cuenta dividida · Nueva subcuenta ${res.newAccount.numeroCuenta}`);
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmCheckout = async (e) => {
    e.preventDefault();
    if (!accountDetail || busyAction) return;
    setBusyAction(true);
    try {
      const res = await apiFetch(
        `/api/restaurant/accounts/${encodeURIComponent(accountDetail.id)}/checkout`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            metodoPago: payMethod,
            efectivoRecibido: payMethod === 'efectivo' ? Number(cashReceived) : null,
            notas: checkoutNotes.trim()
          })
        }
      );
      setCheckoutModalOpen(false);
      setCashReceived('');
      setCheckoutNotes('');
      setActiveAccountId(null);
      setAccountDetail(null);
      setSaleResult(res);
      await onRefresh?.();
      onNotify?.(`Cuenta cobrada · Ticket ${res.sale.numeroTicket}`);
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyAction(false);
    }
  };

  const handleCancelEmpty = async () => {
    if (!accountDetail || busyAction) return;
    setBusyAction(true);
    try {
      await apiFetch(
        `/api/restaurant/accounts/${encodeURIComponent(accountDetail.id)}/cancel`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) }
      );
      setActiveAccountId(null);
      setAccountDetail(null);
      await onRefresh?.();
      onNotify?.('Cuenta vacía cancelada');
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyAction(false);
    }
  };

  // --- Vista de Cuenta Abierta (Camarero) ---
  if (!isInfoModalView && activeAccountId && accountDetail) {
    const activeItems = (accountDetail.items || []).filter((i) => i.estadoEnvio !== 'cancelado');
    const draftKitchenCount = activeItems.filter(
      (i) =>
        i.estadoEnvio === 'borrador' &&
        i.itemType === 'elaborated' &&
        i.requiereCocina &&
        i.destinoKds !== 'bar'
    ).length;
    const draftBarCount = activeItems.filter(
      (i) =>
        i.estadoEnvio === 'borrador' &&
        i.itemType === 'elaborated' &&
        i.requiereCocina &&
        i.destinoKds === 'bar'
    ).length;
    const draftKdsCount = draftKitchenCount + draftBarCount;
    const total = Number(accountDetail.total || 0);
    const parsedReceived = cashReceived.trim() === '' ? null : Number(cashReceived);
    const cashOk =
      payMethod !== 'efectivo' ||
      (parsedReceived !== null && Number.isFinite(parsedReceived) && parsedReceived >= total);

    return (
      <div className="space-y-4">
        {isWaiterUi ? (
          <WaiterAccountWorkspace
            accountDetail={accountDetail}
            config={config}
            busyAction={busyAction}
            loadingAccount={loadingAccount}
            catalogItems={catalogItems}
            allCatalogItemsCount={allCatalogItems.length}
            catalogCategories={catalogCategories}
            categoryCountMap={categoryCountMap}
            activeCat={activeCat}
            onSelectCat={setSelectedCat}
            prodSearch={prodSearch}
            onProdSearchChange={setProdSearch}
            categoryImageByName={categoryImageByName}
            qtyByCatalogKey={qtyByCatalogKey}
            draftItemByCatalogKey={draftItemByCatalogKey}
            draftKdsCount={draftKdsCount}
            draftKitchenCount={draftKitchenCount}
            draftBarCount={draftBarCount}
            activeItems={activeItems}
            total={total}
            onBackToTables={() => setActiveAccountId(null)}
            onSendKitchen={handleSendKitchen}
            onRequestBill={handleRequestBill}
            onOpenTransfer={() => {
              setTransferTargetTableId('');
              setTransferModalOpen(true);
            }}
            onOpenSplit={() => {
              setSplitSelection({});
              setSplitLabel('');
              setSplitModalOpen(true);
            }}
            onCancelEmpty={handleCancelEmpty}
            onAddCatalogItem={handleAddCatalogItem}
            onUpdateItemQty={handleUpdateItemQty}
            onOpenObservation={(it) => {
              setObsTargetItem(it);
              setObsInput(it.observaciones || '');
            }}
            onMarkItemDelivered={handleMarkItemDelivered}
          />
        ) : (
        <>
        {/* Cabecera de la cuenta */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveAccountId(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-4 w-4" />
              Mesas
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-slate-900">
                  {accountDetail.mesaNombre}
                </h2>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  {accountDetail.areaNombre}
                </span>
                <span className="font-mono text-xs font-bold text-violet-700">
                  {accountDetail.numeroCuenta} ({accountDetail.etiqueta})
                </span>
                <Badge>
                  {accountDetail.estado === 'pendiente_cobro' ? 'Pendiente' : 'Ocupada'}
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Camarero: {accountDetail.camareroNombre} · {accountDetail.comensales} comensales · Abierta: {formatDateEs(accountDetail.abiertaEn)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {draftKdsCount > 0 && (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => handleSendKitchen(false, 'auto')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Enviar a Elaboración ({draftKdsCount})
              </button>
            )}

            {accountDetail.estado !== 'pendiente_cobro' && activeItems.length > 0 && (
              <button
                type="button"
                disabled={busyAction}
                onClick={handleRequestBill}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-100 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-200"
              >
                <Bell className="h-3.5 w-3.5" />
                Pedir cuenta
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setTransferTargetTableId('');
                setTransferModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Trasladar
            </button>

            {activeItems.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSplitSelection({});
                  setSplitLabel('');
                  setSplitModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Split className="h-3.5 w-3.5" />
                Dividir
              </button>
            )}

            {canCheckout && activeItems.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPayMethod('efectivo');
                  setCashReceived(total.toFixed(2));
                  setCheckoutNotes('');
                  setCheckoutModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95"
              >
                <Receipt className="h-4 w-4" />
                Cobrar ({formatMoney(total, config)})
              </button>
            )}

            {activeItems.length === 0 && (
              <button
                type="button"
                disabled={busyAction}
                onClick={handleCancelEmpty}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Liberar mesa
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
          {/* Izquierda: Catálogo visual (idéntico a Caja TPV, con categorías y tarjetas con foto) */}
          <div className="xl:col-span-8 space-y-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder="Buscar artículo por nombre, descripción o categoría..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                />
              </div>

              {catalogCategories.length > 0 && (
                <div className="flex flex-wrap gap-2.5">
                  {['Todas', ...catalogCategories].map((cat) => {
                    const catImg =
                      cat !== 'Todas' ? categoryImageByName.get(cat.trim().toLowerCase()) : null;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCat(cat)}
                        className={`inline-flex min-h-[48px] items-center gap-2.5 rounded-xl text-sm font-bold uppercase tracking-wide transition active:scale-[0.98] ${
                          catImg ? 'pl-2 pr-4 py-1.5' : 'px-4 py-2.5'
                        } ${
                          activeCat === cat
                            ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white shadow-md'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-violet-300 hover:bg-slate-100'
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

            {allCatalogItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
                Todavía no hay artículos disponibles para restaurante.
              </div>
            ) : catalogItems.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                No hay artículos que coincidan con la búsqueda.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4">
                {catalogItems.map((item) => {
                  const inAccountQty = qtyByCatalogKey.get(item.key) || 0;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      disabled={busyAction || item.outOfStock}
                      onClick={() => handleAddCatalogItem(item)}
                      title={item.descripcion || item.nombre}
                      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-violet-400 hover:shadow-md active:scale-[0.98] ${
                        item.outOfStock ? 'opacity-60' : ''
                      }`}
                    >
                      {item.itemType === 'elaborated' && (
                        <span
                          className={`absolute left-2.5 top-2.5 z-10 rounded-full px-2 py-0.5 text-[10px] font-bold text-white shadow-xs ${
                            item.requiereCocina && item.destinoKds === 'bar'
                              ? 'bg-fuchsia-600/90'
                              : 'bg-violet-600/90'
                          }`}
                        >
                          {item.stockLabel}
                        </span>
                      )}
                      {item.isTracked && (
                        <span
                          className={`absolute left-2.5 top-2.5 z-10 rounded-full px-2 py-0.5 text-[11px] font-bold text-white shadow-xs ${
                            item.isOut
                              ? 'bg-rose-600'
                              : item.isLow
                                ? 'bg-amber-600'
                                : 'bg-slate-900/75'
                          }`}
                        >
                          {item.isOut ? 'Agotado' : `${item.stock} ${item.unidad || 'ud.'}`}
                        </span>
                      )}

                      {inAccountQty > 0 && (
                        <span className="absolute right-2.5 top-2.5 z-10 rounded-full bg-gradient-to-r from-violet-600 to-blue-600 px-2.5 py-0.5 text-xs font-bold text-white shadow-md">
                          x{inAccountQty}
                        </span>
                      )}

                      <div className="aspect-[4/3] w-full overflow-hidden border-b border-slate-100 bg-slate-100 flex items-center justify-center">
                        {item.imagen ? (
                          <img
                            src={item.imagen}
                            alt={item.nombre}
                            loading="lazy"
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <span className="text-xl font-bold text-slate-400">
                            {initialsOf(item.nombre)}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col p-3">
                        <h3 className="line-clamp-2 text-sm font-bold text-slate-900">
                          {item.nombre}
                        </h3>
                        <p className="mt-1 line-clamp-2 min-h-[2.2em] text-xs text-slate-500">
                          {item.descripcion || 'Sin descripción'}
                        </p>
                        <div className="mt-auto flex items-center justify-between gap-2 pt-2.5">
                          <span className="text-sm font-extrabold text-violet-700">
                            {formatMoney(item.precio, config)}
                          </span>
                          <span className="rounded-lg bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700">
                            {item.outOfStock ? 'Agotado' : '+ Añadir'}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Derecha: Consumos y Comandas */}
          <div className="xl:col-span-4 xl:sticky xl:top-20 space-y-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <h3 className="text-sm font-bold text-slate-900">
                  Consumo de la cuenta ({activeItems.length})
                </h3>
                <span className="text-lg font-extrabold text-violet-700">
                  {formatMoney(total, config)}
                </span>
              </div>

              <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto px-4">
                {loadingAccount ? (
                  <p className="py-8 text-center text-xs text-slate-400">Cargando cuenta...</p>
                ) : activeItems.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">
                    Toca cualquier plato o bebida de la izquierda para añadirlo a la mesa.
                  </p>
                ) : (
                  activeItems.map((it) => {
                    const isDraft = it.estadoEnvio === 'borrador';
                    const isKdsItem = it.itemType === 'elaborated' && Boolean(it.requiereCocina);
                    return (
                      <div key={it.id} className="py-3 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold text-slate-900">
                                {it.cantidad}× {it.productoNombre}
                              </span>
                              {isKdsItem ? (
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    isDraft
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-700'
                                  }`}
                                >
                                  {isDraft ? 'Sin enviar' : 'Enviado'}
                                </span>
                              ) : (
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    isDraft
                                      ? 'bg-blue-50 text-blue-700'
                                      : 'bg-emerald-100 text-emerald-700'
                                  }`}
                                >
                                  {isDraft ? 'Directo' : 'Entregado'}
                                </span>
                              )}
                              {isKdsItem && (
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    it.destinoKds === 'bar'
                                      ? 'bg-fuchsia-100 text-fuchsia-800'
                                      : 'bg-orange-100 text-orange-800'
                                  }`}
                                >
                                  {it.destinoKds === 'bar' ? 'Bar' : 'Cocina'}
                                </span>
                              )}
                            </div>
                            {it.observaciones && (
                              <p className="mt-0.5 text-xs font-medium text-amber-800 bg-amber-50 rounded-md px-2 py-0.5 inline-block">
                                Nota: {it.observaciones}
                              </p>
                            )}
                          </div>
                          <span className="text-sm font-bold text-slate-900">
                            {formatMoney(it.subtotal, config)}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {isDraft ? (
                            <>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => handleUpdateItemQty(it, it.cantidad - 1)}
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="min-w-6 text-center text-xs font-bold">
                                {it.cantidad}
                              </span>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => handleUpdateItemQty(it, it.cantidad + 1)}
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setObsTargetItem(it);
                                  setObsInput(it.observaciones || '');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                              >
                                <MessageSquare className="h-3 w-3" />
                                Nota
                              </button>
                              <div className="ml-auto flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => handleUpdateItemQty(it, 0)}
                                  className="text-xs font-semibold text-rose-600 hover:underline disabled:opacity-50"
                                >
                                  Quitar
                                </button>
                                {!isKdsItem && (
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => handleMarkItemDelivered(it)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <Check className="h-3 w-3" />
                                    Entregado
                                  </button>
                                )}
                              </div>
                            </>
                          ) : (
                            <div className="flex w-full items-center justify-between text-[11px] text-slate-400">
                              <span>
                                {isKdsItem
                                  ? 'Stock descontado en comanda'
                                  : 'Entregado en mesa · stock descontado'}
                              </span>
                              {isAdmin && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => handleCancelSentItem(it)}
                                  className="font-semibold text-rose-600 hover:underline"
                                >
                                  Anular (Admin)
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Comandas enviadas a cocina y bar */}
            {(accountDetail.kitchenOrders || []).length > 0 && (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm space-y-2.5">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <ChefHat className="h-4 w-4 text-violet-600" />
                  Comandas enviadas ({accountDetail.kitchenOrders.length})
                </p>
                <div className="space-y-2">
                  {accountDetail.kitchenOrders.map((ko) => (
                    <div
                      key={ko.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-slate-900">
                          {ko.numeroComanda} · {ko.destinoKds === 'bar' ? 'Bar' : 'Cocina'} ·{' '}
                          {ko.items.length} {ko.items.length === 1 ? 'ítem' : 'ítems'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Enviada: {formatDateEs(ko.enviadoEn)}
                        </p>
                      </div>
                      <Badge>{KDS_LABEL[ko.estado] || ko.estado}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        </>
        )}

        {/* Modal Observación */}
        <Modal
          open={Boolean(obsTargetItem)}
          onClose={() => setObsTargetItem(null)}
          title={`Modificador / Nota — ${obsTargetItem?.productoNombre || ''}`}
          maxWidth="max-w-md"
          theme={isWaiterUi ? 'sage' : 'default'}
        >
          <form onSubmit={handleSaveObservation} className="space-y-4">
            {isWaiterUi && (
              <div>
                <p className="mb-2 text-xs font-bold text-[var(--lg-muted)]">
                  Modificadores rápidos (un toque)
                </p>
                <div className="flex flex-wrap gap-2">
                  {[
                    'Sin hielo',
                    'Poco hielo',
                    'Sin cebolla',
                    'Sin sal',
                    'Término medio',
                    'Bien cocido',
                    'Salsa aparte',
                    'Para llevar'
                  ].map((mod) => {
                    const already = obsInput.toLowerCase().includes(mod.toLowerCase());
                    return (
                      <button
                        key={mod}
                        type="button"
                        onClick={() =>
                          setObsInput((prev) => {
                            if (prev.toLowerCase().includes(mod.toLowerCase())) {
                              return prev
                                .split(',')
                                .map((p) => p.trim())
                                .filter((p) => p && p.toLowerCase() !== mod.toLowerCase())
                                .join(', ');
                            }
                            return prev.trim() ? `${prev.trim()}, ${mod}` : mod;
                          })
                        }
                        className={`min-h-[40px] touch-manipulation rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                          already
                            ? 'lg-btn-sage'
                            : 'bg-[var(--lg-cream)] text-[var(--lg-ink)] border border-[var(--lg-border)]'
                        }`}
                      >
                        {mod}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <input
              type="text"
              autoFocus={!isWaiterUi}
              maxLength={180}
              value={obsInput}
              onChange={(e) => setObsInput(e.target.value)}
              placeholder="Ej: Sin cebolla, término medio, salsa aparte..."
              className={`w-full rounded-xl border px-3 py-2.5 text-sm focus:outline-none ${
                isWaiterUi
                  ? 'min-h-[48px] border-[var(--lg-border)] bg-[var(--lg-cream)] focus:border-[var(--lg-sage)] focus:bg-white'
                  : 'border-slate-300 focus:border-violet-500'
              }`}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setObsTargetItem(null)}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className={`min-h-[44px] rounded-xl px-5 py-2 text-xs font-bold text-white ${
                  isWaiterUi ? 'lg-btn-sage' : 'bg-violet-600'
                }`}
              >
                Guardar nota
              </button>
            </div>
          </form>
        </Modal>

        {/* Modal Trasladar Mesa */}
        <Modal
          open={transferModalOpen}
          onClose={() => setTransferModalOpen(false)}
          title="Trasladar cuenta a otra mesa"
          subtitle={`Cuenta actual: ${accountDetail.numeroCuenta} en ${accountDetail.mesaNombre}`}
          maxWidth="max-w-md"
          theme={isWaiterUi ? 'sage' : 'default'}
        >
          <form onSubmit={handleConfirmTransfer} className="space-y-4">
            <select
              required
              value={transferTargetTableId}
              onChange={(e) => setTransferTargetTableId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold"
            >
              <option value="">Selecciona la mesa destino...</option>
              {tables
                .filter((t) => t.activo && t.id !== accountDetail.tableId)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.areaNombre} — {t.nombre} ({t.estado})
                  </option>
                ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTransferModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!transferTargetTableId || busyAction}
                className={`rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-45 ${
                  isWaiterUi ? 'lg-btn-sage' : 'bg-violet-600'
                }`}
              >
                Confirmar traslado
              </button>
            </div>
          </form>
        </Modal>

        {/* Modal Dividir Cuenta */}
        <Modal
          open={splitModalOpen}
          onClose={() => setSplitModalOpen(false)}
          title="Dividir cuenta"
          subtitle="Selecciona qué productos y cantidades pasarán a la nueva subcuenta en esta mesa."
          maxWidth="max-w-lg"
          theme={isWaiterUi ? 'sage' : 'default'}
        >
          <form onSubmit={handleConfirmSplit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Nombre de la nueva subcuenta (opcional)
              </label>
              <input
                type="text"
                value={splitLabel}
                onChange={(e) => setSplitLabel(e.target.value)}
                placeholder="Ej: Cuenta 2, Persona B..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {activeItems.map((it) => {
                const chosen = Number(splitSelection[it.id] || 0);
                return (
                  <div key={it.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs">
                    <div>
                      <p className="font-bold text-slate-900">{it.productoNombre}</p>
                      <p className="text-slate-500">
                        En cuenta: {it.cantidad} · {formatMoney(it.precioUnitario, config)}
                      </p>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={it.cantidad}
                      step="1"
                      value={chosen}
                      onChange={(e) =>
                        setSplitSelection((prev) => ({
                          ...prev,
                          [it.id]: Math.min(it.cantidad, Math.max(0, Number(e.target.value) || 0))
                        }))
                      }
                      className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right font-bold"
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSplitModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busyAction || Object.values(splitSelection).every((v) => !v)}
                className={`rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-45 ${
                  isWaiterUi ? 'lg-btn-sage' : 'bg-violet-600'
                }`}
              >
                Crear subcuenta
              </button>
            </div>
          </form>
        </Modal>

        {/* Modal Cobrar Cuenta */}
        <Modal
          open={checkoutModalOpen}
          onClose={() => setCheckoutModalOpen(false)}
          title={`Cobrar ${accountDetail.mesaNombre} (${accountDetail.numeroCuenta})`}
          subtitle={`Total a cobrar: ${formatMoney(total, config)}`}
          maxWidth="max-w-md"
        >
          <form onSubmit={handleConfirmCheckout} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700">Método de pago</label>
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
                    onClick={() => setPayMethod(m.id)}
                    className={`rounded-xl py-2 text-xs font-semibold ${
                      payMethod === m.id
                        ? 'bg-[#0B1221] text-white'
                        : 'border border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {payMethod === 'efectivo' && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">Dinero entregado</label>
                  <input
                    type="number"
                    min={total}
                    step="0.01"
                    required
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right text-sm font-extrabold"
                  />
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Cambio a devolver:</span>
                  <strong className="text-emerald-700">
                    {formatMoney(Math.max(0, roundCurrency((parsedReceived || 0) - total)), config)}
                  </strong>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700">Nota (opcional)</label>
              <input
                type="text"
                maxLength={140}
                value={checkoutNotes}
                onChange={(e) => setCheckoutNotes(e.target.value)}
                placeholder="Observaciones del cobro..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCheckoutModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!cashOk || busyAction}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-45"
              >
                {busyAction ? 'Cobrando...' : 'Confirmar cobro y cerrar'}
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // --- Vista Mapa Visual de Mesas ---
  return (
    <div className="space-y-5">
      {isWaiterUi ? (
        <WaiterTablesView
          areas={areas}
          tables={tables}
          filteredTables={filteredTables}
          summary={summary}
          selectedAreaId={selectedAreaId}
          onSelectArea={setSelectedAreaId}
          hasActiveShift={hasActiveShift}
          config={config}
          onRefresh={onRefresh}
          onSelectAccount={(accId) => setActiveAccountId(accId)}
          onOpenTable={(table, openAccs) => {
            setOpenTableTarget(table);
            setOpenGuests(String(Math.min(2, table.capacidad || 2)));
            setOpenLabel(
              openAccs.length === 0 ? 'Principal' : `Cuenta ${openAccs.length + 1}`
            );
          }}
          onNotify={onNotify}
        />
      ) : (
      <>
      {/* Barra superior del salón */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 p-4 ${
          isSage ? 'lg-soft-card' : 'rounded-2xl border border-slate-200/80 bg-white shadow-sm'
        }`}
      >
        <div className="flex flex-wrap items-center gap-5">
          <div>
            <p className={`text-[11px] font-semibold uppercase tracking-wider ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-400'}`}>
              Libres
            </p>
            <p className={`text-xl font-extrabold ${isSage ? 'text-[var(--lg-sage-dark)]' : 'text-emerald-600'}`}>
              {summary.libres}
            </p>
          </div>
          <div className="h-8 w-px bg-slate-200" />
          <div>
            <p className={`text-[11px] font-semibold uppercase tracking-wider ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-400'}`}>
              Ocupadas
            </p>
            <p className={`text-xl font-extrabold ${isSage ? 'text-[var(--lg-coral-dark)]' : 'text-blue-600'}`}>
              {summary.ocupadas}
            </p>
          </div>
          <div className="h-8 w-px bg-slate-200" />
          <div>
            <p className={`text-[11px] font-semibold uppercase tracking-wider ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-400'}`}>
              Pendientes
            </p>
            <p className={`text-xl font-extrabold ${isSage ? 'text-[var(--lg-gold-dark)]' : 'text-amber-600'}`}>
              {summary.pendientes}
            </p>
          </div>
          <div className="h-8 w-px bg-slate-200" />
          <div>
            <p className={`text-[11px] font-semibold uppercase tracking-wider ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-400'}`}>
              Consumo abierto
            </p>
            <p className={`text-xl font-extrabold ${isSage ? 'text-[var(--lg-petrol)]' : 'text-violet-700'}`}>
              {formatMoney(summary.montoSalon, config)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setNewTableAreaId(areas[0]?.id || '');
                setConfigModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <Settings2 className="h-4 w-4 text-violet-600" />
              Configurar áreas y mesas
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white transition ${
              isSage
                ? 'min-h-[42px] rounded-[14px] lg-btn-petrol'
                : 'rounded-xl bg-slate-900 hover:bg-violet-700'
            }`}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Actualizar
          </button>
        </div>
      </div>

      {/* Aviso si no hay turno abierto en caja */}
      {!isInfoModalView && !hasActiveShift && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-3.5 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-amber-950">
                Caja cerrada — Esperando apertura de turno
              </p>
              <p className="text-xs text-amber-800">
                No puedes abrir ninguna mesa hasta que la cajera inicie el turno en caja.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Comprobar
          </button>
        </div>
      )}

      {/* Pestañas de Áreas / Salones */}
      {areas.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedAreaId('all')}
            className={`px-4 py-2 text-xs font-bold transition ${
              isSage
                ? `min-h-[40px] rounded-[14px] ${
                    selectedAreaId === 'all'
                      ? 'lg-btn-sage'
                      : 'border border-[var(--lg-border)] bg-white text-[var(--lg-ink)] hover:bg-[var(--lg-sage-soft)]'
                  }`
                : `rounded-full py-1.5 ${
                    selectedAreaId === 'all'
                      ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`
            }`}
          >
            Todas las áreas ({tables.filter((t) => t.activo).length})
          </button>
          {areas
            .filter((a) => a.activo)
            .map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setSelectedAreaId(a.id)}
                className={`px-4 py-2 text-xs font-bold transition ${
                  isSage
                    ? `min-h-[40px] rounded-[14px] ${
                        selectedAreaId === a.id
                          ? 'lg-btn-sage'
                          : 'border border-[var(--lg-border)] bg-white text-[var(--lg-ink)] hover:bg-[var(--lg-sage-soft)]'
                      }`
                    : `rounded-full py-1.5 ${
                        selectedAreaId === a.id
                          ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white shadow-sm'
                          : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`
                }`}
              >
                {a.nombre}
              </button>
            ))}
        </div>
      )}

      {/* Cuadrícula de Mesas */}
      {filteredTables.length === 0 ? (
        <div
          className={`p-12 text-center ${
            isSage ? 'lg-soft-card' : 'rounded-2xl border border-dashed border-slate-300 bg-white'
          }`}
        >
          <UtensilsCrossed className={`mx-auto h-10 w-10 ${isSage ? 'text-[var(--lg-sage)]' : 'text-violet-500'}`} />
          <h3 className={`mt-3 text-base font-bold ${isSage ? 'text-[var(--lg-ink)]' : 'text-slate-900'}`}>
            Aún no hay mesas configuradas
          </h3>
          <p className={`mt-1 text-sm ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-500'}`}>
            {isAdmin
              ? 'Crea tus salones/áreas (Ej: Salón Principal, Terraza, Barra) y añade las mesas para comenzar.'
              : 'Pide al Administrador que configure las áreas y mesas del restaurante.'}
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setConfigModalOpen(true)}
              className="mt-4 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-md"
            >
              Configurar áreas y mesas
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTables.map((table) => {
            const st = TABLE_STATUS_STYLE[table.estado] || TABLE_STATUS_STYLE.libre;
            const openAccs = table.openAccounts || [];
            const sageCardCls =
              table.estado === 'pendiente'
                ? 'bg-[var(--lg-gold-soft)] border-2 border-[var(--lg-gold)] ring-2 ring-[var(--lg-gold)]/20'
                : table.estado === 'ocupada'
                  ? 'bg-[var(--lg-coral-soft)] border border-[var(--lg-coral)]/50 hover:border-[var(--lg-coral)]'
                  : 'bg-[var(--lg-sage-soft)] border border-[var(--lg-sage)]/35 hover:border-[var(--lg-sage)]';
            const sageBadgeCls =
              table.estado === 'pendiente'
                ? 'bg-[var(--lg-gold)] text-[var(--lg-ink)]'
                : table.estado === 'ocupada'
                  ? 'bg-[var(--lg-coral)] text-white'
                  : 'bg-white text-[var(--lg-petrol)] border border-[var(--lg-sage)]/35';

            return (
              <div
                key={table.id}
                className={`flex flex-col justify-between p-4 transition ${
                  isSage
                    ? `rounded-[20px] shadow-sm lg-soft-interactive ${sageCardCls}`
                    : `rounded-2xl border-2 shadow-sm ${st.card}`
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className={`text-[11px] font-semibold uppercase tracking-wider ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-500'}`}>
                        {table.areaNombre}
                      </p>
                      <h3 className={`text-lg font-extrabold ${isSage ? 'text-[var(--lg-ink)]' : 'text-slate-900'}`}>
                        {table.nombre}
                      </h3>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${isSage ? sageBadgeCls : st.badge}`}>
                      {st.label}
                    </span>
                  </div>

                  <div className={`mt-2 flex items-center gap-3 text-xs ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-600'}`}>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {table.capacidad} pers.
                    </span>
                    {openAccs.length > 0 && (
                      <span className={`font-extrabold ${isSage ? 'text-[var(--lg-petrol)]' : 'text-violet-700'}`}>
                        {formatMoney(table.totalAcumulado, config)}
                      </span>
                    )}
                  </div>

                  {openAccs.length > 0 && (
                    <div className="mt-3 space-y-1.5">
                      {openAccs.map((acc) => (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => setActiveAccountId(acc.id)}
                          className={`flex w-full items-center justify-between border bg-white px-3 py-2 text-left text-xs shadow-xs transition ${
                            isSage
                              ? 'rounded-[14px] border-[var(--lg-border)] hover:border-[var(--lg-sage)]'
                              : 'rounded-xl border-slate-200/80 hover:border-violet-400'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className={`truncate font-bold ${isSage ? 'text-[var(--lg-ink)]' : 'text-slate-900'}`}>
                              {acc.numeroCuenta} · {acc.etiqueta}
                            </p>
                            <p className={`flex items-center gap-1.5 text-[11px] ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-500'}`}>
                              <Clock className="h-3 w-3" />
                              {acc.activeItemsCount} ítems
                              {acc.estado === 'pendiente_cobro' && (
                                <span
                                  className={`rounded px-1.5 font-bold ${
                                    isSage
                                      ? 'bg-[var(--lg-gold-soft)] text-[var(--lg-gold-dark)]'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  Solicita cobro
                                </span>
                              )}
                              {acc.kitchenSummary?.listo > 0 && (
                                <span
                                  className={`rounded px-1.5 font-bold ${
                                    isSage
                                      ? 'bg-[var(--lg-sage-soft)] text-[var(--lg-sage-dark)]'
                                      : 'bg-emerald-100 text-emerald-700'
                                  }`}
                                >
                                  {acc.kitchenSummary.listo} listo
                                </span>
                              )}
                            </p>
                          </div>
                          <span className={`font-extrabold ${isSage ? 'text-[var(--lg-petrol)]' : 'text-slate-900'}`}>
                            {formatMoney(acc.total, config)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {!isInfoModalView && (
                  <div className="mt-4 pt-2">
                    <button
                      type="button"
                      disabled={!hasActiveShift}
                      onClick={() => {
                        if (!hasActiveShift) {
                          onNotify?.(
                            'No puedes abrir una mesa porque no hay un turno abierto en caja. Espera a que se abra la caja.',
                            true
                          );
                          return;
                        }
                        setOpenTableTarget(table);
                        setOpenGuests(String(Math.min(2, table.capacidad || 2)));
                        setOpenLabel(openAccs.length === 0 ? 'Principal' : `Cuenta ${openAccs.length + 1}`);
                      }}
                      title={
                        hasActiveShift
                          ? undefined
                          : 'Espera a que la cajera abra el turno en caja'
                      }
                      className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        !hasActiveShift
                          ? 'border border-amber-200 bg-amber-50 text-amber-800'
                          : openAccs.length === 0
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {!hasActiveShift ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          Esperando apertura de caja
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          {openAccs.length === 0 ? 'Abrir cuenta' : 'Abrir subcuenta adicional'}
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      </>
      )}

      {/* Ventana auxiliar informativa para Admin (solo lectura) y Cajera (solo lectura + Cobrar al recibir solicitud) */}
      {isInfoModalView && (() => {
        const cashierItems = (accountDetail?.items || []).filter(
          (i) => i.estadoEnvio !== 'cancelado'
        );
        const cashierTotal = Number(accountDetail?.total || 0);
        const hasBillRequest = accountDetail?.estado === 'pendiente_cobro';
        const showCheckoutAction = isCashier && hasBillRequest && cashierItems.length > 0;
        const cashierParsedReceived =
          cashReceived.trim() === '' ? null : Number(cashReceived);
        const cashierCashOk =
          payMethod !== 'efectivo' ||
          (cashierParsedReceived !== null &&
            Number.isFinite(cashierParsedReceived) &&
            cashierParsedReceived >= cashierTotal);

        const closeInfoModal = () => {
          setCheckoutModalOpen(false);
          setActiveAccountId(null);
          setAccountDetail(null);
          setCashReceived('');
          setCheckoutNotes('');
        };

        return (
          <Modal
            open={Boolean(activeAccountId)}
            onClose={closeInfoModal}
            theme={isSage ? 'sage' : 'default'}
            title={
              accountDetail
                ? `${accountDetail.mesaNombre} · ${accountDetail.numeroCuenta} (${accountDetail.etiqueta})`
                : 'Detalle de consumo'
            }
            subtitle={
              accountDetail
                ? `${accountDetail.areaNombre ? `${accountDetail.areaNombre} · ` : ''}Camarero: ${accountDetail.camareroNombre || '—'} · ${accountDetail.comensales} comensales · Abierta: ${formatDateEs(accountDetail.abiertaEn)}`
                : 'Cargando consumos de la mesa...'
            }
            maxWidth="max-w-lg"
          >
            {loadingAccount || !accountDetail ? (
              <p className="py-10 text-center text-sm text-slate-400">
                Cargando consumos de la mesa...
              </p>
            ) : !checkoutModalOpen || !showCheckoutAction ? (
              <div className="space-y-4">
                <div
                  className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs ${
                    hasBillRequest
                      ? 'border border-amber-200 bg-amber-50 text-amber-900'
                      : 'bg-slate-50 text-slate-600'
                  }`}
                >
                  <span className="font-semibold">
                    {isAdmin
                      ? hasBillRequest
                        ? 'Consumo de la mesa · Pendiente de cobro en caja'
                        : 'Vista informativa · Consumo actual en esta mesa'
                      : hasBillRequest
                        ? 'Solicitud de cobro recibida del camarero'
                        : 'Esperando solicitud de cobro del camarero'}
                  </span>
                  <Badge>{hasBillRequest ? 'Pendiente' : 'Ocupada'}</Badge>
                </div>

                <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200">
                  {cashierItems.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      Esta cuenta aún no tiene productos consumidos.
                    </p>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Producto</th>
                          <th className="px-2 py-2 text-right">Cant.</th>
                          <th className="px-2 py-2 text-right">Precio</th>
                          <th className="px-3 py-2 text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {cashierItems.map((it) => (
                          <tr key={it.id}>
                            <td className="px-3 py-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-semibold text-slate-900">{it.productoNombre}</p>
                                {isAdmin &&
                                  (it.itemType === 'elaborated' && it.requiereCocina ? (
                                    <span
                                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                                        it.estadoEnvio === 'borrador'
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-emerald-100 text-emerald-700'
                                      }`}
                                    >
                                      {it.estadoEnvio === 'borrador' ? 'Sin enviar' : 'Enviado'}
                                    </span>
                                  ) : (
                                    <span
                                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                                        it.estadoEnvio === 'borrador'
                                          ? 'bg-blue-50 text-blue-700'
                                          : 'bg-emerald-100 text-emerald-700'
                                      }`}
                                    >
                                      {it.estadoEnvio === 'borrador' ? 'Directo' : 'Entregado'}
                                    </span>
                                  ))}
                                {isAdmin && it.itemType === 'elaborated' && it.requiereCocina && (
                                  <span
                                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                                      it.destinoKds === 'bar'
                                        ? 'bg-fuchsia-100 text-fuchsia-800'
                                        : 'bg-orange-100 text-orange-800'
                                    }`}
                                  >
                                    {it.destinoKds === 'bar' ? 'Bar' : 'Cocina'}
                                  </span>
                                )}
                              </div>
                              {it.observaciones && (
                                <p className="mt-0.5 text-[11px] text-amber-800">
                                  Nota: {it.observaciones}
                                </p>
                              )}
                            </td>
                            <td className="px-2 py-2.5 text-right font-bold text-slate-800">
                              {it.cantidad}
                            </td>
                            <td className="px-2 py-2.5 text-right text-slate-600">
                              {formatMoney(it.precioUnitario, config)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-bold text-slate-900">
                              {formatMoney(it.subtotal, config)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                {isAdmin && (accountDetail.kitchenOrders || []).length > 0 && (
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 space-y-1.5">
                    <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <ChefHat className="h-3.5 w-3.5 text-violet-600" />
                      Comandas enviadas ({accountDetail.kitchenOrders.length})
                    </p>
                    <div className="space-y-1.5">
                      {accountDetail.kitchenOrders.map((ko) => (
                        <div
                          key={ko.id}
                          className="flex items-center justify-between rounded-lg border border-slate-200/70 bg-white px-2.5 py-1.5 text-xs"
                        >
                          <span className="font-semibold text-slate-800">
                            {ko.numeroComanda} · {ko.destinoKds === 'bar' ? 'Bar' : 'Cocina'} ·{' '}
                            {ko.items.length} {ko.items.length === 1 ? 'ítem' : 'ítems'}
                          </span>
                          <Badge>{KDS_LABEL[ko.estado] || ko.estado}</Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div
                  className={`flex items-center justify-between rounded-xl px-4 py-3 ${
                    isSage ? 'bg-[var(--lg-sage-soft)]' : 'bg-violet-50'
                  }`}
                >
                  <span
                    className={`text-xs font-bold uppercase tracking-wider ${
                      isSage ? 'text-[var(--lg-petrol)]' : 'text-violet-700'
                    }`}
                  >
                    Total de la cuenta ({cashierItems.length}{' '}
                    {cashierItems.length === 1 ? 'ítem' : 'ítems'})
                  </span>
                  <span className={`text-xl font-extrabold ${isSage ? 'text-[var(--lg-ink)]' : 'text-violet-900'}`}>
                    {formatMoney(cashierTotal, config)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closeInfoModal}
                    className={`min-h-[42px] rounded-[14px] px-4 py-2 text-xs font-semibold ${
                      isCashier && hasBillRequest
                        ? 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                        : isSage
                          ? 'lg-btn-petrol'
                          : 'bg-slate-900 text-white hover:bg-violet-700'
                    }`}
                  >
                    Cerrar
                  </button>
                  {isCashier && hasBillRequest && (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleReopenAccount}
                      className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-[14px] border px-3.5 py-2 text-xs font-bold disabled:opacity-50 ${
                        isSage
                          ? 'border-[var(--lg-gold)] bg-[var(--lg-gold-soft)] text-[var(--lg-gold-dark)] hover:opacity-90'
                          : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      }`}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reabrir mesa
                    </button>
                  )}
                  {showCheckoutAction && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayMethod('efectivo');
                        setCashReceived(cashierTotal.toFixed(2));
                        setCheckoutNotes('');
                        setCheckoutModalOpen(true);
                      }}
                      className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-[14px] px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 ${
                        isSage ? 'lg-btn-sage' : 'bg-gradient-to-r from-emerald-600 to-teal-600'
                      }`}
                    >
                      <Receipt className="h-4 w-4" />
                      Cobrar ({formatMoney(cashierTotal, config)})
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmCheckout} className="space-y-4">
                <div
                  className={`rounded-xl p-3.5 text-center ${
                    isSage ? 'bg-[var(--lg-sage-soft)]' : 'bg-violet-50'
                  }`}
                >
                  <p className={`text-xs font-semibold ${isSage ? 'text-[var(--lg-petrol)]' : 'text-violet-700'}`}>
                    Total a cobrar
                  </p>
                  <p className={`text-2xl font-extrabold ${isSage ? 'text-[var(--lg-ink)]' : 'text-violet-900'}`}>
                    {formatMoney(cashierTotal, config)}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Método de pago
                  </label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {[
                      { id: 'efectivo', label: 'Efectivo' },
                      { id: 'tarjeta', label: 'Tarjeta' },
                      { id: 'transferencia', label: 'Transferencia' },
                      { id: 'otro', label: 'Otro' }
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPayMethod(m.id)}
                        className={`min-h-[42px] rounded-[14px] border py-2 text-xs font-bold transition ${
                          payMethod === m.id
                            ? isSage
                              ? 'border-[var(--lg-petrol)] bg-[var(--lg-petrol)] text-white'
                              : 'border-violet-600 bg-violet-50 text-violet-700'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {payMethod === 'efectivo' && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-700">
                        Dinero entregado
                      </label>
                      <input
                        type="number"
                        min={cashierTotal}
                        step="0.01"
                        required
                        value={cashReceived}
                        onChange={(e) => setCashReceived(e.target.value)}
                        className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right text-sm font-extrabold"
                      />
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">Cambio a devolver:</span>
                      <strong className={isSage ? 'text-[var(--lg-petrol)]' : 'text-emerald-700'}>
                        {formatMoney(
                          Math.max(0, roundCurrency((cashierParsedReceived || 0) - cashierTotal)),
                          config
                        )}
                      </strong>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Nota (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={checkoutNotes}
                    onChange={(e) => setCheckoutNotes(e.target.value)}
                    placeholder="Observaciones del cobro..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCheckoutModalOpen(false)}
                    className="min-h-[42px] rounded-[14px] border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    Volver al detalle
                  </button>
                  <button
                    type="submit"
                    disabled={!cashierCashOk || busyAction}
                    className={`min-h-[42px] rounded-[14px] px-5 py-2 text-xs font-bold text-white disabled:opacity-45 ${
                      isSage ? 'lg-btn-sage' : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    {busyAction ? 'Cobrando...' : 'Confirmar cobro y cerrar'}
                  </button>
                </div>
              </form>
            )}
          </Modal>
        );
      })()}

      {/* Modal Abrir Cuenta */}
      <Modal
        open={Boolean(openTableTarget)}
        onClose={() => setOpenTableTarget(null)}
        title={`Abrir cuenta — ${openTableTarget?.nombre || ''}`}
        subtitle={openTableTarget?.areaNombre || ''}
        maxWidth="max-w-sm"
        theme={isWaiterUi ? 'sage' : 'default'}
      >
        <form onSubmit={handleConfirmOpenTable} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Comensales</label>
            {isWaiterUi && (
              <div className="mt-1.5 grid grid-cols-4 gap-2">
                {['1', '2', '3', '4', '5', '6', '8', '10'].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setOpenGuests(num)}
                    className={`min-h-[46px] touch-manipulation rounded-xl text-sm font-extrabold transition ${
                      openGuests === num
                        ? 'lg-btn-petrol'
                        : 'border border-[var(--lg-border)] bg-[var(--lg-cream)] text-[var(--lg-ink)]'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            )}
            <input
              type="number"
              min="1"
              step="1"
              required
              value={openGuests}
              onChange={(e) => setOpenGuests(e.target.value)}
              className="mt-2 min-h-[46px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Etiqueta de cuenta</label>
            {isWaiterUi && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {['Principal', 'Terraza', 'Barra', 'Grupo'].map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setOpenLabel(lbl)}
                    className={`min-h-[38px] touch-manipulation rounded-xl px-3 py-1 text-xs font-bold ${
                      openLabel === lbl
                        ? 'lg-btn-sage'
                        : 'border border-[var(--lg-border)] bg-[var(--lg-cream)] text-[var(--lg-ink)]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            )}
            <input
              type="text"
              maxLength={60}
              value={openLabel}
              onChange={(e) => setOpenLabel(e.target.value)}
              className="mt-2 min-h-[46px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpenTableTarget(null)}
              className="min-h-[46px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busyAction}
              className={`min-h-[46px] rounded-xl px-5 py-2 text-xs font-bold text-white ${
                isWaiterUi ? 'lg-btn-sage' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              Abrir mesa
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Configurar Áreas y Mesas (Admin) */}
      <Modal
        open={configModalOpen}
        onClose={() => {
          handleCancelEditTable();
          setConfigModalOpen(false);
        }}
        title="Configurar Áreas y Mesas"
        subtitle="Organiza los salones del restaurante y sus mesas disponibles."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-5">
          {/* Crear área */}
          <form onSubmit={handleCreateArea} className="flex gap-2">
            <input
              type="text"
              value={newAreaName}
              onChange={(e) => setNewAreaName(e.target.value)}
              placeholder="Nuevo salón o área (Ej: Salón Principal, Terraza, Barra)..."
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-700"
            >
              + Área
            </button>
          </form>

          {areas.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {areas.map((a) => (
                <span
                  key={a.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700"
                >
                  {a.nombre}
                  <button
                    type="button"
                    onClick={() => handleDeleteArea(a)}
                    className="text-slate-400 hover:text-rose-600"
                    title="Eliminar área"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Crear mesa */}
          {areas.length > 0 && (
            <form
              onSubmit={handleCreateTable}
              className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-12"
            >
              <select
                value={newTableAreaId || areas[0]?.id || ''}
                onChange={(e) => setNewTableAreaId(e.target.value)}
                className="sm:col-span-4 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold"
              >
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={newTableNum}
                onChange={(e) => setNewTableNum(e.target.value)}
                placeholder="N.º (ej. 1)"
                className="sm:col-span-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
              <input
                type="text"
                value={newTableName}
                onChange={(e) => setNewTableName(e.target.value)}
                placeholder="Nombre (ej. Mesa 1)"
                className="sm:col-span-3 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
              <input
                type="number"
                min="1"
                value={newTableCap}
                onChange={(e) => setNewTableCap(e.target.value)}
                placeholder="Cap."
                className="sm:col-span-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs text-center"
              />
              <button
                type="submit"
                className="sm:col-span-2 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                + Mesa
              </button>
            </form>
          )}

          {/* Lista mesas existentes */}
          {tables.length > 0 && (
            <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {tables.map((t) => {
                const isEditing = editingTableId === t.id;
                if (isEditing) {
                  return (
                    <form
                      key={t.id}
                      onSubmit={handleSaveEditTable}
                      className="grid grid-cols-1 gap-2 bg-violet-50/70 p-2.5 sm:grid-cols-12 items-center"
                    >
                      <select
                        value={editTableAreaId}
                        onChange={(e) => setEditTableAreaId(e.target.value)}
                        className="sm:col-span-3 rounded-lg border border-violet-200 bg-white px-2 py-1.5 text-xs font-semibold"
                      >
                        {areas.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.nombre}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        value={editTableNum}
                        onChange={(e) => setEditTableNum(e.target.value)}
                        placeholder="N.º"
                        className="sm:col-span-2 rounded-lg border border-violet-200 bg-white px-2 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        required
                        value={editTableName}
                        onChange={(e) => setEditTableName(e.target.value)}
                        placeholder="Nombre"
                        className="sm:col-span-3 rounded-lg border border-violet-200 bg-white px-2 py-1.5 text-xs"
                      />
                      <input
                        type="number"
                        min="1"
                        required
                        value={editTableCap}
                        onChange={(e) => setEditTableCap(e.target.value)}
                        placeholder="Cap."
                        title="Capacidad de personas"
                        className="sm:col-span-2 rounded-lg border border-violet-200 bg-white px-2 py-1.5 text-xs text-center"
                      />
                      <div className="sm:col-span-2 flex items-center justify-end gap-1">
                        <button
                          type="submit"
                          disabled={savingEditTable}
                          title="Guardar cambios"
                          className="inline-flex items-center justify-center rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelEditTable}
                          title="Cancelar"
                          className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div key={t.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <div>
                      <span className="font-bold text-slate-900">{t.nombre}</span>
                      <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                        #{t.numero}
                      </span>
                      <span className="ml-2 text-slate-500">
                        {t.areaNombre} · {t.capacidad} personas
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleStartEditTable(t)}
                        title="Editar mesa"
                        className="rounded-lg p-1 text-slate-400 hover:bg-violet-50 hover:text-violet-600"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTable(t)}
                        title="Eliminar mesa"
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      {/* Modal Ticket PDF tras cobrar cuenta */}
      <Modal
        open={Boolean(saleResult)}
        onClose={() => setSaleResult(null)}
        title={saleResult ? `Ticket ${saleResult.sale.numeroTicket} cobrado` : ''}
        subtitle={
          saleResult ? `Total cobrado: ${formatMoney(saleResult.sale.total, config)}` : ''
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
                Volver a mesas
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
