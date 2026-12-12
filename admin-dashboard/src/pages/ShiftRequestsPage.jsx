import { useState, useMemo } from 'react';
import {
  BellRing,
  XCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  AlertCircle,
  UserCheck,
  ShieldCheck,
  ClipboardCheck,
  Search,
  CopyCheck,
  Send,
  Banknote,
  Receipt,
  Eye,
  Package,
  FileText
} from 'lucide-react';
import Modal from '../components/ui/Modal';
import ShiftElapsedClock from '../components/ui/ShiftElapsedClock';
import { formatDateEs, formatMoney, initialsOf, roundCurrency } from '../utils/format';

const START_STATUS_META = {
  pending: {
    label: 'Pendiente',
    badgeClass: 'bg-amber-100 text-amber-800'
  },
  approved: {
    label: 'Inventario asignado',
    badgeClass: 'bg-blue-100 text-blue-800'
  },
  completed: {
    label: 'Aceptado · Turno iniciado',
    badgeClass: 'bg-emerald-100 text-emerald-700'
  },
  rejected: {
    label: 'Rechazada',
    badgeClass: 'bg-rose-100 text-rose-700'
  },
  cancelled: {
    label: 'Cancelada',
    badgeClass: 'bg-slate-100 text-slate-600'
  }
};

const CLOSE_STATUS_META = {
  pending: {
    label: 'Pendiente de cierre',
    badgeClass: 'bg-violet-100 text-violet-800'
  },
  approved: {
    label: 'Cierre aprobado',
    badgeClass: 'bg-emerald-100 text-emerald-700'
  },
  rejected: {
    label: 'Cierre rechazado',
    badgeClass: 'bg-rose-100 text-rose-700'
  },
  cancelled: {
    label: 'Cancelada',
    badgeClass: 'bg-slate-100 text-slate-600'
  }
};

function isValidQty(raw) {
  if (raw === undefined || raw === null) return false;
  const trimmed = String(raw).trim();
  if (trimmed === '') return false;
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0;
}

function formatDenomination(denom) {
  return String(denom).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatDurationHuman(seconds) {
  const totalSec = Math.max(0, Math.floor(Number(seconds || 0)));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function roundQtyLocal(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 1000) / 1000;
}

function buildArticleSummaryRows(cuadre, products = []) {
  const prodById = new Map();
  const prodByName = new Map();
  for (const p of Array.isArray(products) ? products : []) {
    if (p?.id) prodById.set(String(p.id), p);
    if (p?.producto) prodByName.set(String(p.producto).trim().toLowerCase(), p);
  }

  if (Array.isArray(cuadre?.resumenArticulos) && cuadre.resumenArticulos.length > 0) {
    return cuadre.resumenArticulos.map((item) => {
      const lower = String(item.producto || '').trim().toLowerCase();
      const prod = (item.id && prodById.get(String(item.id))) || prodByName.get(lower) || null;
      const precio = roundCurrency(item.precio ?? prod?.precio ?? 0);
      const precioCosto = roundCurrency(
        Number(item.precioCosto || 0) > 0
          ? item.precioCosto
          : prod?.precioCosto ?? item.precioCosto ?? 0
      );
      const ventasUnidades = roundQtyLocal(item.ventasUnidades || 0);
      return {
        ...item,
        precio,
        precioCosto,
        ventasUnidades,
        utilidad: roundCurrency((precio - precioCosto) * ventasUnidades)
      };
    });
  }

  const soldByName = new Map();
  for (const s of Array.isArray(cuadre?.productosVendidos) ? cuadre.productosVendidos : []) {
    const name = String(s.producto || 'Artículo').trim();
    soldByName.set(name.toLowerCase(), {
      id: s.id || null,
      producto: name,
      precio: roundCurrency(s.precio || 0),
      ventasUnidades: roundQtyLocal(s.cantidad || 0),
      total: roundCurrency(s.total || 0)
    });
  }

  const deliveredSource =
    Array.isArray(cuadre?.articulosEntregados) && cuadre.articulosEntregados.length > 0
      ? cuadre.articulosEntregados
      : (Array.isArray(products) ? products : [])
          .filter((p) => Number(p.stock || 0) > 0)
          .map((p) => ({
            id: p.id,
            producto: p.producto,
            categoria: p.categoria || '',
            unidad: p.unidad || 'ud.',
            precio: roundCurrency(p.precio || 0),
            precioCosto: roundCurrency(p.precioCosto || 0),
            cantidadRecibida: null,
            cantidadEntregada: roundQtyLocal(p.stock || 0)
          }));

  const rowsByKey = new Map();

  for (const item of deliveredSource) {
    const name = String(item.producto || 'Artículo').trim();
    const lower = name.toLowerCase();
    const prod = (item.id && prodById.get(String(item.id))) || prodByName.get(lower) || null;
    const sold = soldByName.get(lower) || null;
    const ventasUnidades = sold ? sold.ventasUnidades : 0;
    const total = sold ? sold.total : 0;
    const quedan = roundQtyLocal(item.cantidadEntregada ?? prod?.stock ?? 0);
    const inicioUnidades =
      item.cantidadRecibida !== null && item.cantidadRecibida !== undefined
        ? roundQtyLocal(item.cantidadRecibida)
        : roundQtyLocal(quedan + ventasUnidades);
    const precio = roundCurrency(
      item.precio || prod?.precio || (ventasUnidades > 0 ? total / ventasUnidades : 0)
    );
    const precioCosto = roundCurrency(
      Number(item.precioCosto || 0) > 0
        ? item.precioCosto
        : prod?.precioCosto ?? item.precioCosto ?? 0
    );
    const utilidad = roundCurrency((precio - precioCosto) * ventasUnidades);

    rowsByKey.set(lower, {
      id: item.id || prod?.id || null,
      producto: name,
      categoria: item.categoria || prod?.categoria || '',
      unidad: item.unidad || prod?.unidad || 'ud.',
      precio,
      precioCosto,
      inicioUnidades,
      ventasUnidades,
      quedan,
      utilidad,
      total
    });
  }

  for (const [lower, sold] of soldByName.entries()) {
    if (rowsByKey.has(lower)) continue;
    const prod = (sold.id && prodById.get(String(sold.id))) || prodByName.get(lower) || null;
    const quedan = roundQtyLocal(prod?.stock ?? 0);
    const precio = roundCurrency(
      prod?.precio || sold.precio || (sold.ventasUnidades > 0 ? sold.total / sold.ventasUnidades : 0)
    );
    const precioCosto = roundCurrency(prod?.precioCosto ?? 0);
    const utilidad = roundCurrency((precio - precioCosto) * sold.ventasUnidades);
    rowsByKey.set(lower, {
      id: sold.id || prod?.id || null,
      producto: sold.producto,
      categoria: prod?.categoria || '',
      unidad: prod?.unidad || 'ud.',
      precio,
      precioCosto,
      inicioUnidades: roundQtyLocal(quedan + sold.ventasUnidades),
      ventasUnidades: sold.ventasUnidades,
      quedan,
      utilidad,
      total: sold.total
    });
  }

  return Array.from(rowsByKey.values()).sort(
    (a, b) =>
      b.total - a.total ||
      b.ventasUnidades - a.ventasUnidades ||
      a.producto.localeCompare(b.producto, 'es')
  );
}

function CashReconciliationDetails({ closeReq, products = [], config }) {
  const cuadre = closeReq?.cuadreCaja || {};
  const breakdown = closeReq?.desgloseBilletes || cuadre.desgloseBilletes || null;
  const bills = Array.isArray(breakdown?.billetes) ? breakdown.billetes : [];
  const methods = cuadre.porMetodoPago || {
    efectivo: { count: 0, total: 0 },
    tarjeta: { count: 0, total: 0 },
    transferencia: { count: 0, total: 0 },
    otro: { count: 0, total: 0 }
  };
  const articleRows = buildArticleSummaryRows(cuadre, products);
  const totalsArticulos = articleRows.reduce(
    (acc, item) => ({
      inicio: roundQtyLocal(acc.inicio + Number(item.inicioUnidades || 0)),
      ventas: roundQtyLocal(acc.ventas + Number(item.ventasUnidades || 0)),
      quedan: roundQtyLocal(acc.quedan + Number(item.quedan || 0)),
      utilidad: roundCurrency(acc.utilidad + Number(item.utilidad || 0)),
      total: roundCurrency(acc.total + Number(item.total || 0))
    }),
    { inicio: 0, ventas: 0, quedan: 0, utilidad: 0, total: 0 }
  );
  const diff = Number(closeReq?.diferencia ?? cuadre.diferencia ?? 0);
  const exactMatch = diff === 0;

  return (
    <div className="space-y-4">
      {/* 1. Datos del turno */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          1. Información del turno
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <p className="text-slate-500">Cajera</p>
            <p className="mt-0.5 font-bold text-slate-900">
              {cuadre.cajera || closeReq.nombreCompleto}
            </p>
            <p className="text-[11px] text-slate-400">@{cuadre.usuario || closeReq.usuario}</p>
          </div>
          <div>
            <p className="text-slate-500">Inicio de turno</p>
            <p className="mt-0.5 font-semibold text-slate-800">
              {cuadre.fechaInicio ? formatDateEs(cuadre.fechaInicio) : '—'}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Solicitud de cierre</p>
            <p className="mt-0.5 font-semibold text-slate-800">
              {formatDateEs(cuadre.fechaSolicitud || closeReq.creadoEn)}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Duración del turno</p>
            <p className="mt-0.5 font-bold text-slate-900">
              {formatDurationHuman(cuadre.duracionSegundos)}
            </p>
          </div>
        </div>
      </div>

      {/* 2. Resumen financiero */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          2. Resumen del cuadre de caja
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg bg-slate-50 p-2.5">
            <p className="text-slate-500">Fondo inicial</p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">
              {formatMoney(cuadre.fondoInicial || 0, config)}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5">
            <p className="text-slate-500">
              Total ventas ({cuadre.ventasCount ?? 0} {cuadre.ventasCount === 1 ? 'ticket' : 'tickets'})
            </p>
            <p className="mt-0.5 text-sm font-bold text-violet-700">
              {formatMoney(closeReq.totalEsperado ?? cuadre.totalEsperado ?? 0, config)}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5">
            <p className="text-slate-500">
              Dinero contado ({breakdown?.totalBilletes || 0}{' '}
              {(breakdown?.totalBilletes || 0) === 1 ? 'billete' : 'billetes'})
            </p>
            <p className="mt-0.5 text-sm font-extrabold text-slate-900">
              {formatMoney(closeReq.dineroContado ?? 0, config)}
            </p>
          </div>
          <div
            className={`rounded-lg p-2.5 ${
              exactMatch ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
            }`}
          >
            <p className={exactMatch ? 'text-emerald-700' : 'text-rose-700'}>Estado del cuadre</p>
            <p className="mt-0.5 text-sm font-extrabold">
              {exactMatch
                ? 'Cuadre exacto'
                : `Dif: ${diff > 0 ? `+${diff}` : diff} ${config?.currencySymbol || 'CUP'}`}
            </p>
          </div>
        </div>
      </div>

      {/* 3. Ventas por método de pago */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          3. Ventas por método de pago
        </p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            { key: 'efectivo', label: 'Efectivo' },
            { key: 'tarjeta', label: 'Tarjeta' },
            { key: 'transferencia', label: 'Transferencia' },
            { key: 'otro', label: 'Otro' }
          ].map((m) => {
            const info = methods[m.key] || { count: 0, total: 0 };
            return (
              <div
                key={m.key}
                className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2"
              >
                <p className="text-slate-500">{m.label}</p>
                <p className="mt-0.5 font-bold text-slate-900">
                  {formatMoney(info.total || 0, config)}
                </p>
                <p className="text-[11px] text-slate-400">
                  {info.count || 0} {info.count === 1 ? 'venta' : 'ventas'}
                </p>
              </div>
            );
          })}
        </div>
        {Number(cuadre.reconteosCount || 0) > 0 && (
          <p className="mt-2 text-[11px] font-medium text-slate-600">
            Reconteos de inventario realizados en el turno:{' '}
            <strong>{cuadre.reconteosCount}</strong>
            {Number(cuadre.totalVentasReconteo || 0) > 0 && (
              <>
                {' '}· Ventas por diferencia de reconteo:{' '}
                <strong>{formatMoney(cuadre.totalVentasReconteo, config)}</strong>
              </>
            )}
          </p>
        )}
      </div>

      {/* 4. Desglose de billetes contados */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <Banknote className="h-3.5 w-3.5 text-emerald-600" />
            4. Desglose de billetes en caja
          </p>
          <span className="font-bold text-slate-700">
            {breakdown?.totalBilletes || 0} billetes ·{' '}
            {formatMoney(breakdown?.total ?? closeReq.dineroContado ?? 0, config)}
          </span>
        </div>

        {bills.length === 0 ? (
          <p className="py-2 text-slate-400">Sin billetes registrados (0.00 {config?.currencySymbol || 'CUP'}).</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase text-slate-400">
                  <th className="py-1.5 pr-3">Denominación</th>
                  <th className="px-3 py-1.5 text-right">Cantidad</th>
                  <th className="py-1.5 pl-3 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bills.map((b) => (
                  <tr key={b.denominacion}>
                    <td className="py-1.5 pr-3 font-mono font-bold text-slate-900">
                      {formatDenomination(b.denominacion)} {config?.currencySymbol || 'CUP'}
                    </td>
                    <td className="px-3 py-1.5 text-right font-semibold text-slate-700">
                      × {b.cantidad}
                    </td>
                    <td className="py-1.5 pl-3 text-right font-bold text-violet-700 tabular-nums">
                      {formatMoney(b.subtotal, config)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50/70 font-extrabold text-slate-900">
                  <td className="py-2 pr-3">Total en caja</td>
                  <td className="px-3 py-2 text-right">
                    {breakdown?.totalBilletes || 0} billetes
                  </td>
                  <td className="py-2 pl-3 text-right text-emerald-700 tabular-nums">
                    {formatMoney(breakdown?.total ?? closeReq.dineroContado ?? 0, config)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* 5. Resumen de artículos del turno */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <Package className="h-3.5 w-3.5 text-violet-600" />
            5. Resumen de artículos ({articleRows.length})
          </p>
          <span className="font-bold text-emerald-700">
            Utilidad: {formatMoney(totalsArticulos.utilidad, config)}
          </span>
        </div>

        {articleRows.length === 0 ? (
          <p className="py-2 text-slate-400">No hay artículos registrados en este turno.</p>
        ) : (
          <div className="max-h-72 overflow-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase text-slate-400">
                  <th className="py-1.5 pr-3">Artículo</th>
                  <th className="px-2.5 py-1.5 text-right">Precio</th>
                  <th className="px-2.5 py-1.5 text-right">Inicio (ud.)</th>
                  <th className="px-2.5 py-1.5 text-right">Ventas (ud.)</th>
                  <th className="px-2.5 py-1.5 text-right">Quedan</th>
                  <th className="px-2.5 py-1.5 text-right">Utilidad</th>
                  <th className="py-1.5 pl-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {articleRows.map((item) => (
                  <tr key={item.id || item.producto} className="hover:bg-slate-50/70">
                    <td className="py-2 pr-3 font-semibold text-slate-800">{item.producto}</td>
                    <td className="px-2.5 py-2 text-right text-slate-600 tabular-nums whitespace-nowrap">
                      <div>{formatMoney(item.precio || 0, config)}</div>
                      <div
                        className={`text-[10px] font-medium ${
                          Number(item.precioCosto || 0) > 0 ? 'text-slate-400' : 'text-amber-600'
                        }`}
                      >
                        Costo: {formatMoney(item.precioCosto || 0, config)}
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-right font-semibold text-slate-700 tabular-nums">
                      {item.inicioUnidades}
                    </td>
                    <td className="px-2.5 py-2 text-right font-bold text-violet-700 tabular-nums">
                      {item.ventasUnidades}
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums">
                      <span
                        className={`inline-block rounded-lg px-2 py-0.5 font-bold ${
                          Number(item.quedan) > 0
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {item.quedan}
                      </span>
                    </td>
                    <td
                      title={`(${formatMoney(item.precio || 0, config)} - ${formatMoney(item.precioCosto || 0, config)}) × ${item.ventasUnidades}`}
                      className={`px-2.5 py-2 text-right font-bold tabular-nums whitespace-nowrap ${
                        Number(item.utilidad) > 0
                          ? 'text-emerald-700'
                          : Number(item.utilidad) < 0
                            ? 'text-rose-600'
                            : 'text-slate-400'
                      }`}
                    >
                      {formatMoney(item.utilidad || 0, config)}
                    </td>
                    <td className="py-2 pl-2.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatMoney(item.total || 0, config)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50/80 font-extrabold text-slate-900">
                  <td className="py-2 pr-3" colSpan={2}>
                    Totales
                  </td>
                  <td className="px-2.5 py-2 text-right tabular-nums">{totalsArticulos.inicio}</td>
                  <td className="px-2.5 py-2 text-right text-violet-700 tabular-nums">
                    {totalsArticulos.ventas}
                  </td>
                  <td className="px-2.5 py-2 text-right text-emerald-700 tabular-nums">
                    {totalsArticulos.quedan}
                  </td>
                  <td className="px-2.5 py-2 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                    {formatMoney(totalsArticulos.utilidad, config)}
                  </td>
                  <td className="py-2 pl-2.5 text-right text-slate-900 tabular-nums whitespace-nowrap">
                    {formatMoney(totalsArticulos.total, config)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Observaciones */}
      {(closeReq.notasCajero || closeReq.notasAdmin) && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 space-y-1">
          {closeReq.notasCajero && (
            <p>
              <strong className="text-slate-900">Observación de la cajera:</strong>{' '}
              {closeReq.notasCajero}
            </p>
          )}
          {closeReq.notasAdmin && (
            <p>
              <strong className="text-slate-900">Observación del Administrador:</strong>{' '}
              {closeReq.notasAdmin}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default function ShiftRequestsPage({
  shiftState,
  products = [],
  config,
  onAssignInventory,
  onRejectRequest,
  onApproveCloseRequest,
  onRejectCloseRequest,
  onRefresh
}) {
  const [notesById, setNotesById] = useState({});
  const [closeNotesById, setCloseNotesById] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [viewingCloseReq, setViewingCloseReq] = useState(null);

  // Modal de Reconteo y Asignación de Inventario
  const [assigningReq, setAssigningReq] = useState(null);
  const [countMap, setCountMap] = useState({});
  const [assignFondo, setAssignFondo] = useState('0');
  const [assignNotes, setAssignNotes] = useState('');
  const [assignSearch, setAssignSearch] = useState('');
  const [includeZeroStock, setIncludeZeroStock] = useState(false);
  const [assignError, setAssignError] = useState('');
  const [savingAssign, setSavingAssign] = useState(false);

  const activeShift = shiftState?.activeShift || null;
  const allStartRequests = useMemo(
    () => (Array.isArray(shiftState?.requests) ? shiftState.requests : []),
    [shiftState]
  );
  const pendingStartRequests = useMemo(
    () => allStartRequests.filter((r) => r.estado === 'pending'),
    [allStartRequests]
  );
  const approvedStartRequest = useMemo(
    () => allStartRequests.find((r) => r.estado === 'approved') || null,
    [allStartRequests]
  );

  const allCloseRequests = useMemo(
    () => (Array.isArray(shiftState?.closeRequests) ? shiftState.closeRequests : []),
    [shiftState]
  );
  const pendingCloseRequests = useMemo(
    () => allCloseRequests.filter((r) => r.estado === 'pending'),
    [allCloseRequests]
  );

  const canAssignNew = !activeShift && !approvedStartRequest;

  const trackedProducts = useMemo(
    () => products.filter((p) => p.controlarStock),
    [products]
  );

  const requiredProducts = useMemo(
    () => trackedProducts.filter((p) => Number(p.stock) > 0),
    [trackedProducts]
  );

  const assignListProducts = useMemo(() => {
    const base = includeZeroStock ? trackedProducts : requiredProducts;
    const q = assignSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (p) =>
        p.producto.toLowerCase().includes(q) ||
        (p.categoria || '').toLowerCase().includes(q)
    );
  }, [trackedProducts, requiredProducts, includeZeroStock, assignSearch]);

  const openAssignModal = async (req) => {
    setActionError('');
    setAssignError('');
    setAssignSearch('');
    setIncludeZeroStock(false);
    await onRefresh?.();

    const prevMap = {};
    if (req.inventarioAsignado?.items && Array.isArray(req.inventarioAsignado.items)) {
      for (const item of req.inventarioAsignado.items) {
        if (item?.id !== undefined) {
          prevMap[item.id] = String(item.cantidadAsignada ?? '');
        }
      }
    }
    setCountMap(prevMap);
    setAssignFondo(String(req.fondoInicial ?? 0));
    setAssignNotes(notesById[req.id] || req.notasAdmin || '');
    setAssigningReq(req);
  };

  const handlePrefillSystemStock = () => {
    setAssignError('');
    const next = { ...countMap };
    const targetList = includeZeroStock ? trackedProducts : requiredProducts;
    for (const p of targetList) {
      next[p.id] = String(p.stock);
    }
    setCountMap(next);
  };

  const assignStats = useMemo(() => {
    let countedRequired = 0;
    let totalUnits = 0;
    let totalValue = 0;
    let diffCount = 0;

    const targetProducts = trackedProducts.filter(
      (p) => Number(p.stock) > 0 || isValidQty(countMap[p.id])
    );

    for (const p of targetProducts) {
      const raw = countMap[p.id];
      const valid = isValidQty(raw);
      if (Number(p.stock) > 0 && valid) {
        countedRequired += 1;
      }
      if (valid) {
        const qty = Number(raw);
        const diff = Math.round((qty - Number(p.stock) + Number.EPSILON) * 1000) / 1000;
        if (diff !== 0) diffCount += 1;
        totalUnits = Math.round((totalUnits + qty + Number.EPSILON) * 1000) / 1000;
        totalValue = roundCurrency(totalValue + qty * Number(p.precio || 0));
      }
    }

    const trimmedFondo = String(assignFondo ?? '').trim();
    const parsedFondo = trimmedFondo === '' ? 0 : Number(trimmedFondo);
    const fondoValid = Number.isFinite(parsedFondo) && parsedFondo >= 0;
    const allRequiredFilled = countedRequired === requiredProducts.length;

    return {
      countedRequired,
      requiredTotal: requiredProducts.length,
      missingRequired: Math.max(0, requiredProducts.length - countedRequired),
      totalUnits,
      totalValue,
      diffCount,
      parsedFondo,
      fondoValid,
      canSubmit: allRequiredFilled && fondoValid,
      targetProducts
    };
  }, [trackedProducts, requiredProducts, countMap, assignFondo]);

  const handleConfirmAssignInventory = async (e) => {
    e.preventDefault();
    if (!assigningReq || !assignStats.canSubmit) return;
    setAssignError('');
    setSavingAssign(true);
    try {
      const inventarioItems = assignStats.targetProducts
        .filter((p) => isValidQty(countMap[p.id]))
        .map((p) => ({
          id: p.id,
          cantidadAsignada: Number(countMap[p.id])
        }));

      await onAssignInventory?.(assigningReq.id, {
        inventarioItems,
        fondoInicial: assignStats.parsedFondo,
        notas: assignNotes.trim()
      });

      const reqId = assigningReq.id;
      setAssigningReq(null);
      setCountMap({});
      setAssignNotes('');
      setNotesById((prev) => {
        const next = { ...prev };
        delete next[reqId];
        return next;
      });
    } catch (err) {
      setAssignError(err.message || 'No se pudo asignar el inventario.');
    } finally {
      setSavingAssign(false);
    }
  };

  const handleRejectStart = async (req) => {
    setActionError('');
    setBusyId(req.id);
    try {
      await onRejectRequest?.(req.id, { notas: (notesById[req.id] || '').trim() });
      setNotesById((prev) => {
        const next = { ...prev };
        delete next[req.id];
        return next;
      });
    } catch (err) {
      setActionError(err.message || 'No se pudo rechazar la solicitud.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveClose = async (closeReq) => {
    setActionError('');
    setBusyId(`close-${closeReq.id}`);
    try {
      await onApproveCloseRequest?.(closeReq.id, {
        notas: (closeNotesById[closeReq.id] || '').trim()
      });
      setCloseNotesById((prev) => {
        const next = { ...prev };
        delete next[closeReq.id];
        return next;
      });
    } catch (err) {
      setActionError(err.message || 'No se pudo aprobar el cierre de turno.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectClose = async (closeReq) => {
    setActionError('');
    setBusyId(`close-${closeReq.id}`);
    try {
      await onRejectCloseRequest?.(closeReq.id, {
        notas: (closeNotesById[closeReq.id] || '').trim()
      });
      setCloseNotesById((prev) => {
        const next = { ...prev };
        delete next[closeReq.id];
        return next;
      });
    } catch (err) {
      setActionError(err.message || 'No se pudo rechazar el cierre de turno.');
    } finally {
      setBusyId(null);
    }
  };

  const pct =
    assignStats.requiredTotal > 0
      ? Math.round((assignStats.countedRequired / assignStats.requiredTotal) * 100)
      : 100;

  return (
    <div className="space-y-5">
      {/* Top summary bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <p className="text-xs font-medium text-slate-500">Inicio pendientes</p>
            <p
              className={`text-2xl font-bold ${
                pendingStartRequests.length > 0 ? 'text-amber-600' : 'text-slate-900'
              }`}
            >
              {pendingStartRequests.length}
            </p>
          </div>
          <div className="hidden h-8 w-px bg-slate-200 sm:block" />
          <div>
            <p className="text-xs font-medium text-slate-500">Cierres pendientes</p>
            <p
              className={`text-2xl font-bold ${
                pendingCloseRequests.length > 0 ? 'text-violet-700' : 'text-slate-900'
              }`}
            >
              {pendingCloseRequests.length}
            </p>
          </div>
          <div className="hidden h-8 w-px bg-slate-200 sm:block" />
          <div>
            <p className="text-xs font-medium text-slate-500">Inventario en espera</p>
            <p className="text-2xl font-bold text-blue-700">{approvedStartRequest ? 1 : 0}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-700"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Actualizar
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Current active shift info */}
      {activeShift && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-3.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-1 font-bold text-white">
              <UserCheck className="h-3.5 w-3.5" />
              Turno activo
            </span>
            <span className="font-bold text-slate-900">{activeShift.nombreCompleto}</span>
            <span className="text-slate-600">
              Inicio: {formatDateEs(activeShift.fechaInicio)} · Ventas: {activeShift.ventasCount || 0} (
              {formatMoney(activeShift.totalVendido || 0, config)})
            </span>
            <ShiftElapsedClock startedAt={activeShift.fechaInicio} />
          </div>
          <span className="font-medium text-emerald-800">
            {pendingCloseRequests.length > 0
              ? 'Tiene una solicitud de cierre pendiente de revisión.'
              : 'Turno en operación.'}
          </span>
        </div>
      )}

      {/* SOLICITUDES DE CIERRE DE TURNO (CUADRE DE CAJA) */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt
              className={`h-4 w-4 ${
                pendingCloseRequests.length > 0 ? 'text-violet-600' : 'text-slate-500'
              }`}
            />
            <h2 className="text-base font-bold text-slate-900">
              Solicitudes de cierre de turno (Cuadre de caja)
            </h2>
          </div>
          {pendingCloseRequests.length > 0 && (
            <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-bold text-violet-800">
              {pendingCloseRequests.length}{' '}
              {pendingCloseRequests.length === 1 ? 'pendiente' : 'pendientes'}
            </span>
          )}
        </div>

        {pendingCloseRequests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center">
            <Banknote className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              No hay solicitudes de cierre pendientes
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Cuando una cajera finalice su turno, aquí aparecerá el cuadre completo de la caja para tu aprobación.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {pendingCloseRequests.map((closeReq) => {
              const isBusy = busyId === `close-${closeReq.id}`;
              return (
                <div
                  key={closeReq.id}
                  className="rounded-2xl border border-violet-200 bg-violet-50/40 p-4 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-sm font-bold text-white shadow-sm">
                        {initialsOf(closeReq.nombreCompleto)}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          Cierre de turno · {closeReq.nombreCompleto}
                        </p>
                        <p className="text-xs text-slate-500">
                          @{closeReq.usuario} · Enviado el {formatDateEs(closeReq.creadoEn)}
                        </p>
                      </div>
                    </div>

                    <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-800">
                      Cuadre pendiente de aprobación
                    </span>
                  </div>

                  <CashReconciliationDetails closeReq={closeReq} products={products} config={config} />

                  <div className="flex flex-wrap items-center gap-2.5 border-t border-violet-200/70 pt-3">
                    <input
                      type="text"
                      maxLength={180}
                      value={closeNotesById[closeReq.id] || ''}
                      onChange={(e) =>
                        setCloseNotesById((prev) => ({
                          ...prev,
                          [closeReq.id]: e.target.value
                        }))
                      }
                      placeholder="Observación o motivo de revisión (opcional)..."
                      className="min-w-[220px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-violet-500 focus:outline-none"
                    />

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRejectClose(closeReq)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-50 disabled:opacity-45"
                    >
                      <XCircle className="h-4 w-4" />
                      Rechazar cierre
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleApproveClose(closeReq)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-45"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {isBusy ? 'Aprobando cierre...' : 'Aprobar cierre de turno'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Assigned inventory waiting for cashier acceptance/rejection */}
      {approvedStartRequest && !activeShift && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Inventario asignado a {approvedStartRequest.nombreCompleto}
              </p>
              <p className="text-xs text-slate-600">
                @{approvedStartRequest.usuario} · Asignado el{' '}
                {formatDateEs(approvedStartRequest.revisadoEn)} por{' '}
                <strong>{approvedStartRequest.revisadoPor || 'Administrador'}</strong> ·{' '}
                {approvedStartRequest.inventarioAsignado?.totalArticulos || 0} artículos (
                {approvedStartRequest.inventarioAsignado?.totalUnidades || 0} ud.) · Fondo inicial:{' '}
                {formatMoney(approvedStartRequest.fondoInicial || 0, config)}. Esperando que la cajera acepte o rechace.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openAssignModal(approvedStartRequest)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-300 bg-white px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50"
            >
              <ClipboardCheck className="h-4 w-4" />
              Editar inventario
            </button>
            <button
              type="button"
              disabled={busyId === approvedStartRequest.id}
              onClick={() => handleRejectStart(approvedStartRequest)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
            >
              <XCircle className="h-4 w-4" />
              Revocar
            </button>
          </div>
        </div>
      )}

      {/* SOLICITUDES DE INICIO DE TURNO */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BellRing
              className={`h-4 w-4 ${
                pendingStartRequests.length > 0 ? 'text-amber-600' : 'text-violet-600'
              }`}
            />
            <h2 className="text-base font-bold text-slate-900">
              Solicitudes de inicio de turno pendientes
            </h2>
          </div>
          {pendingStartRequests.length > 0 && (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
              {pendingStartRequests.length}{' '}
              {pendingStartRequests.length === 1 ? 'pendiente' : 'pendientes'}
            </span>
          )}
        </div>

        {pendingStartRequests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center">
            <Clock className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              No hay solicitudes de inicio pendientes
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Cuando una cajera pulse &ldquo;Comenzar turno&rdquo;, su solicitud aparecerá aquí en tiempo real para asignarle el inventario.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {pendingStartRequests.map((req) => {
              const isBusy = busyId === req.id;
              const rejectedByCashier = Boolean(req.rechazoCajera);
              return (
                <div
                  key={req.id}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    rejectedByCashier
                      ? 'border-rose-200 bg-rose-50/40'
                      : 'border-amber-200 bg-amber-50/40'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-blue-600 text-sm font-bold text-white shadow-sm">
                        {initialsOf(req.nombreCompleto)}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900">{req.nombreCompleto}</p>
                        <p className="text-xs text-slate-500">
                          @{req.usuario} · {req.rol} · Solicitado el {formatDateEs(req.creadoEn)}
                        </p>
                        {req.notasCajero && (
                          <p className="mt-1 text-xs font-medium text-slate-700">
                            Nota: &ldquo;{req.notasCajero}&rdquo;
                          </p>
                        )}
                      </div>
                    </div>

                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        rejectedByCashier
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {rejectedByCashier ? 'Inventario rechazado por cajera' : 'Pendiente de inventario'}
                    </span>
                  </div>

                  {rejectedByCashier && (
                    <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs text-rose-800">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <div>
                        <p className="font-bold">
                          {req.rechazoCajera.rechazadoPor || req.nombreCompleto} rechazó el inventario asignado ({formatDateEs(req.rechazoCajera.fecha)}).
                        </p>
                        {req.rechazoCajera.motivo && (
                          <p className="mt-0.5 text-rose-700">
                            Motivo: &ldquo;{req.rechazoCajera.motivo}&rdquo;
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <input
                      type="text"
                      maxLength={180}
                      value={notesById[req.id] || ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="Observación o motivo (opcional)..."
                      className="min-w-[220px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-violet-500 focus:outline-none"
                    />

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRejectStart(req)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-50 disabled:opacity-45"
                    >
                      <XCircle className="h-4 w-4" />
                      Rechazar
                    </button>

                    <button
                      type="button"
                      disabled={!canAssignNew || isBusy}
                      title={
                        !canAssignNew
                          ? 'No puedes asignar inventario mientras haya un turno activo u otra asignación pendiente.'
                          : 'Realizar reconteo y asignar inventario a la cajera'
                      }
                      onClick={() => openAssignModal(req)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <ClipboardCheck className="h-4 w-4" />
                      {rejectedByCashier ? 'Reasignar inventario' : 'Asignar inventario'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Historial de cierres de turno */}
      {allCloseRequests.length > 0 && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <Banknote className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">
              Historial de solicitudes de cierre (Cuadres de caja)
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 font-semibold uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">Cajera / Usuario</th>
                  <th className="px-3 py-2">Solicitado</th>
                  <th className="px-3 py-2">Estado</th>
                  <th className="px-3 py-2 text-right">Ventas</th>
                  <th className="px-3 py-2 text-right">Contado</th>
                  <th className="px-3 py-2">Revisado por</th>
                  <th className="py-2 pl-3 text-right">Cuadre</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allCloseRequests.slice(0, 50).map((req) => {
                  const meta = CLOSE_STATUS_META[req.estado] || {
                    label: req.estado,
                    badgeClass: 'bg-slate-100 text-slate-600'
                  };
                  return (
                    <tr key={req.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-slate-800">{req.nombreCompleto}</p>
                        <p className="text-[11px] text-slate-400">@{req.usuario}</p>
                      </td>
                      <td className="px-3 py-2.5 text-slate-500">{formatDateEs(req.creadoEn)}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-700 tabular-nums">
                        {formatMoney(req.totalEsperado, config)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-slate-900 tabular-nums">
                        {formatMoney(req.dineroContado, config)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{req.revisadoPor || '—'}</td>
                      <td className="py-2.5 pl-3 text-right">
                        {req.estado === 'approved' ? (
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingCloseReq(req)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-50"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Ver cuadre
                            </button>
                            <a
                              href={`/api/shifts/close-requests/${encodeURIComponent(req.id)}/pdf`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs transition hover:opacity-95"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Ver / Imprimir PDF
                            </a>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Historial de solicitudes de inicio */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-violet-600" />
          <h2 className="text-base font-bold text-slate-900">Historial de solicitudes de inicio</h2>
        </div>

        {allStartRequests.length === 0 ? (
          <p className="text-xs text-slate-400">Todavía no se han registrado solicitudes de inicio.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 font-semibold uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">Cajera / Usuario</th>
                  <th className="px-3 py-2">Solicitado</th>
                  <th className="px-3 py-2">Estado</th>
                  <th className="px-3 py-2">Inventario</th>
                  <th className="px-3 py-2">Revisado por</th>
                  <th className="py-2 pl-3">Observaciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allStartRequests.slice(0, 50).map((req) => {
                  const meta = START_STATUS_META[req.estado] || {
                    label: req.estado,
                    badgeClass: 'bg-slate-100 text-slate-600'
                  };
                  return (
                    <tr key={req.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-slate-800">{req.nombreCompleto}</p>
                        <p className="text-[11px] text-slate-400">@{req.usuario}</p>
                      </td>
                      <td className="px-3 py-2.5 text-slate-500">{formatDateEs(req.creadoEn)}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {req.inventarioAsignado
                          ? `${req.inventarioAsignado.totalArticulos} art. (${req.inventarioAsignado.totalUnidades} ud.)`
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{req.revisadoPor || '—'}</td>
                      <td className="py-2.5 pl-3 text-slate-600">
                        {req.rechazoCajera?.motivo
                          ? `Rechazo cajera: ${req.rechazoCajera.motivo}`
                          : req.notasAdmin || req.notasCajero || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Ver cuadre de caja histórico */}
      <Modal
        open={Boolean(viewingCloseReq)}
        onClose={() => setViewingCloseReq(null)}
        title={viewingCloseReq ? `Cuadre de caja · ${viewingCloseReq.nombreCompleto}` : ''}
        subtitle={
          viewingCloseReq
            ? `Solicitado el ${formatDateEs(viewingCloseReq.creadoEn)}`
            : ''
        }
        maxWidth="max-w-4xl"
      >
        {viewingCloseReq && (
          <div className="space-y-4">
            <CashReconciliationDetails closeReq={viewingCloseReq} products={products} config={config} />
            <div className="flex flex-wrap justify-end gap-2">
              {viewingCloseReq.estado === 'approved' && (
                <a
                  href={`/api/shifts/close-requests/${encodeURIComponent(viewingCloseReq.id)}/pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95"
                >
                  <FileText className="h-4 w-4" />
                  Ver / Imprimir PDF
                </a>
              )}
              <button
                type="button"
                onClick={() => setViewingCloseReq(null)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Reconteo y Asignación de Inventario */}
      <Modal
        open={Boolean(assigningReq)}
        onClose={() => {
          if (!savingAssign) setAssigningReq(null);
        }}
        title="Asignar inventario — Reconteo inicial"
        subtitle={
          assigningReq
            ? `Para: ${assigningReq.nombreCompleto} (@${assigningReq.usuario})`
            : ''
        }
        maxWidth="max-w-3xl"
      >
        {assigningReq && (
          <form onSubmit={handleConfirmAssignInventory} className="space-y-4">
            <p className="text-xs text-slate-500">
              Realiza el reconteo físico de los artículos y asigna las cantidades reales. La cajera recibirá este listado en modo solo lectura para aceptar o rechazar el inventario antes de abrir la caja.
            </p>

            {/* Progress + quick actions */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700">
                    Contados: {assignStats.countedRequired} de {assignStats.requiredTotal}
                  </span>
                  {assignStats.diffCount > 0 && (
                    <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
                      {assignStats.diffCount} con diferencia vs sistema
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
                    <input
                      type="checkbox"
                      checked={includeZeroStock}
                      onChange={(e) => setIncludeZeroStock(e.target.checked)}
                      className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                    />
                    Incluir stock 0
                  </label>
                  <button
                    type="button"
                    onClick={handlePrefillSystemStock}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <CopyCheck className="h-3.5 w-3.5 text-violet-600" />
                    Cargar stock actual
                  </button>
                </div>
              </div>

              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  style={{ width: `${pct}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-violet-600 to-emerald-500 transition-all duration-200"
                />
              </div>
            </div>

            {assignError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{assignError}</span>
              </div>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={assignSearch}
                onChange={(e) => setAssignSearch(e.target.value)}
                placeholder="Buscar artículo por nombre o categoría..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-4 text-sm text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none"
              />
            </div>

            {assignListProducts.length > 0 ? (
              <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                {assignListProducts.map((p) => {
                  const rawVal = countMap[p.id] ?? '';
                  const valid = isValidQty(rawVal);
                  const countedNum = valid ? Number(rawVal) : null;
                  const diff = valid
                    ? Math.round((countedNum - Number(p.stock) + Number.EPSILON) * 1000) / 1000
                    : null;
                  const isRequired = Number(p.stock) > 0;

                  return (
                    <div
                      key={p.id}
                      className={`flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 transition ${
                        valid
                          ? diff === 0
                            ? 'bg-emerald-50/40'
                            : 'bg-amber-50/50'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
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
                            Sistema: <strong>{p.stock} {p.unidad || 'ud.'}</strong> ·{' '}
                            {formatMoney(p.precio, config)}/ud.
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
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
                            required={isRequired}
                            value={rawVal}
                            onWheel={(e) => e.currentTarget.blur()}
                            onChange={(e) => {
                              if (assignError) setAssignError('');
                              setCountMap((prev) => ({ ...prev, [p.id]: e.target.value }));
                            }}
                            placeholder="Cantidad"
                            aria-label={`Cantidad asignada de ${p.producto}`}
                            className="w-24 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-right text-sm font-bold text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                          />
                          <span className="w-8 text-xs font-medium text-slate-500">
                            {p.unidad || 'ud.'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
                {requiredProducts.length === 0
                  ? 'No hay artículos con stock actual para reconteo. Puedes enviar el inventario directamente.'
                  : 'No hay artículos que coincidan con la búsqueda.'}
              </div>
            )}

            {/* Summary */}
            <div className="grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs">
              <div>
                <p className="text-slate-500">Artículos a asignar</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {assignStats.targetProducts.filter((p) => isValidQty(countMap[p.id])).length}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Unidades totales</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">{assignStats.totalUnits}</p>
              </div>
              <div>
                <p className="text-slate-500">Valor estimado</p>
                <p className="mt-0.5 text-sm font-bold text-violet-700">
                  {formatMoney(assignStats.totalValue, config)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="assign-initial-cash" className="block text-xs font-semibold text-slate-700">
                  Fondo inicial de caja ({config?.currencySymbol || 'CUP'})
                </label>
                <input
                  id="assign-initial-cash"
                  type="number"
                  min="0"
                  step="0.01"
                  value={assignFondo}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => {
                    if (assignError) setAssignError('');
                    setAssignFondo(e.target.value);
                  }}
                  placeholder="0"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Observaciones para la cajera (opcional)
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={assignNotes}
                  onChange={(e) => setAssignNotes(e.target.value)}
                  placeholder="Ej: Reconteo verificado en almacén..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            {assignStats.missingRequired > 0 && (
              <p className="text-xs font-medium text-slate-500">
                Falta ingresar la cantidad en {assignStats.missingRequired}{' '}
                {assignStats.missingRequired === 1 ? 'artículo' : 'artículos'} con stock actual.
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={savingAssign}
                onClick={() => setAssigningReq(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!assignStats.canSubmit || savingAssign}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Send className="h-4 w-4" />
                {savingAssign ? 'Asignando inventario...' : 'Asignar inventario a la cajera'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
