import { useMemo, useState } from 'react';
import {
  ShoppingBag,
  Calculator,
  TrendingUp,
  DollarSign,
  Search,
  RefreshCw,
  Calendar,
  X
} from 'lucide-react';
import KpiCard from '../components/ui/KpiCard';
import Badge from '../components/ui/Badge';
import { formatDateEs, formatMoney, initialsOf, roundCurrency } from '../utils/format';

function localDayKey(isoDate) {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function ElaborationOverviewPage({
  ingredients = [],
  soldProducts = [],
  config,
  onRefresh
}) {
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [viewMode, setViewMode] = useState('detail'); // 'detail' | 'summary'

  const filteredDetail = useMemo(() => {
    const q = search.trim().toLowerCase();
    return soldProducts.filter((row) => {
      if (dateFilter && localDayKey(row.fecha) !== dateFilter) return false;
      if (!q) return true;
      return (
        (row.producto || '').toLowerCase().includes(q) ||
        (row.codigo || '').toLowerCase().includes(q) ||
        (row.categoria || '').toLowerCase().includes(q) ||
        (row.numeroTicket || '').toLowerCase().includes(q) ||
        (row.mesaNombre || '').toLowerCase().includes(q) ||
        (row.vendedor || '').toLowerCase().includes(q)
      );
    });
  }, [soldProducts, search, dateFilter]);

  const groupedSummary = useMemo(() => {
    const map = new Map();
    for (const row of filteredDetail) {
      const key = row.elaboratedProductId || String(row.producto || '').trim().toLowerCase();
      const prev = map.get(key) || {
        key,
        producto: row.producto || 'Producto elaborado',
        codigo: row.codigo || '',
        categoria: row.categoria || '',
        imagen: row.imagen || '',
        ventasCount: 0,
        cantidadTotal: 0,
        totalVendido: 0,
        costeTotal: 0,
        utilidadTotal: 0,
        ultimaVenta: row.fecha
      };
      const qty = Number(row.cantidad || 0);
      const costeLinea = roundCurrency(Number(row.precioCosto || 0) * qty);
      prev.ventasCount += 1;
      prev.cantidadTotal = Math.round(((prev.cantidadTotal + qty) + Number.EPSILON) * 1000) / 1000;
      prev.totalVendido = roundCurrency(prev.totalVendido + Number(row.subtotal || 0));
      prev.costeTotal = roundCurrency(prev.costeTotal + costeLinea);
      prev.utilidadTotal = roundCurrency(prev.utilidadTotal + Number(row.utilidad || 0));
      if (row.fecha && (!prev.ultimaVenta || row.fecha > prev.ultimaVenta)) {
        prev.ultimaVenta = row.fecha;
      }
      map.set(key, prev);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.cantidadTotal - a.cantidadTotal || b.totalVendido - a.totalVendido
    );
  }, [filteredDetail]);

  const totals = useMemo(() => {
    let units = 0;
    let revenue = 0;
    let cost = 0;
    let profit = 0;
    for (const row of filteredDetail) {
      const qty = Number(row.cantidad || 0);
      units = Math.round(((units + qty) + Number.EPSILON) * 1000) / 1000;
      revenue = roundCurrency(revenue + Number(row.subtotal || 0));
      cost = roundCurrency(cost + roundCurrency(Number(row.precioCosto || 0) * qty));
      profit = roundCurrency(profit + Number(row.utilidad || 0));
    }
    return { units, revenue, cost, profit };
  }, [filteredDetail]);

  return (
    <div className="space-y-6">
      {/* 4 bloques KPI principales de Elaboración */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Unidades vendidas"
          value={totals.units}
          growth={`${filteredDetail.length} reg.`}
          positive
          subtitle="productos elaborados vendidos"
          icon={ShoppingBag}
          accent="blue"
        />
        <KpiCard
          title="Costo de elaboración"
          value={formatMoney(totals.cost, config)}
          growth="insumos"
          positive
          subtitle="coste de recetas vendidas"
          icon={Calculator}
          accent="indigo"
        />
        <KpiCard
          title="Utilidad"
          value={formatMoney(totals.profit, config)}
          growth={
            totals.revenue > 0
              ? `${Math.round((totals.profit / totals.revenue) * 100)}% margen`
              : '0% margen'
          }
          positive={totals.profit >= 0}
          subtitle="venta menos costo de elaboración"
          icon={TrendingUp}
          accent="emerald"
        />
        <KpiCard
          title="Total de ventas"
          value={formatMoney(totals.revenue, config)}
          growth="TPV + Mesas"
          positive
          subtitle="ingresos en elaboración"
          icon={DollarSign}
          accent="purple"
        />
      </div>

      {/* Lista de productos elaborados vendidos */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Productos elaborados vendidos ({filteredDetail.length})
            </h2>
            <p className="text-xs text-slate-500">
              Historial de todos los productos elaborados vendidos en Caja (TPV) y Restaurante
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar producto, ticket o mesa..."
                className="rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs focus:border-violet-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="relative flex items-center">
              <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                aria-label="Filtrar por día"
                className="rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-700 focus:border-violet-500 focus:bg-white focus:outline-none"
              />
              {dateFilter && (
                <button
                  type="button"
                  onClick={() => setDateFilter('')}
                  title="Ver todos los días"
                  className="ml-1 rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex gap-1">
              {[
                { id: 'detail', label: 'Detalle' },
                { id: 'summary', label: 'Por producto' }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    viewMode === tab.id
                      ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Actualizar
            </button>
          </div>
        </div>

        {viewMode === 'detail' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <th className="py-3 pr-3">Fecha y hora</th>
                  <th className="px-3 py-3">Ticket</th>
                  <th className="px-3 py-3">Producto elaborado</th>
                  <th className="px-3 py-3">Origen</th>
                  <th className="px-3 py-3 text-right">Cant.</th>
                  <th className="px-3 py-3 text-right">Precio</th>
                  <th className="px-3 py-3 text-right">Utilidad</th>
                  <th className="py-3 pl-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDetail.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-slate-400">
                      {soldProducts.length === 0
                        ? 'Aún no se han registrado ventas de productos elaborados.'
                        : 'No hay ventas de productos elaborados que coincidan con este filtro.'}
                    </td>
                  </tr>
                ) : (
                  filteredDetail.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="py-3 pr-3 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateEs(row.fecha)}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-slate-700">
                        {row.numeroTicket || '—'}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-[10px] font-bold text-slate-500">
                            {row.imagen ? (
                              <img
                                src={row.imagen}
                                alt={row.producto}
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              initialsOf(row.producto)
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">{row.producto}</p>
                            <p className="truncate text-[11px] text-slate-400">
                              {[row.categoria, row.observaciones].filter(Boolean).join(' · ') ||
                                row.vendedor ||
                                '—'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <Badge>
                          {row.origen === 'restaurante'
                            ? row.mesaNombre || 'Restaurante'
                            : 'Caja TPV'}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-slate-900">
                        {row.cantidad}
                      </td>
                      <td className="px-3 py-3 text-right text-xs text-slate-600">
                        {formatMoney(row.precio, config)}
                      </td>
                      <td
                        className={`px-3 py-3 text-right text-xs font-semibold ${
                          row.utilidad >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {formatMoney(row.utilidad, config)}
                      </td>
                      <td className="py-3 pl-3 text-right font-bold text-violet-700">
                        {formatMoney(row.subtotal, config)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <th className="py-3 pr-3">Producto elaborado</th>
                  <th className="px-3 py-3 text-right">Ventas</th>
                  <th className="px-3 py-3 text-right">Unidades</th>
                  <th className="px-3 py-3 text-right">Coste total</th>
                  <th className="px-3 py-3 text-right">Utilidad</th>
                  <th className="py-3 pl-3 text-right">Total vendido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupedSummary.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-400">
                      {soldProducts.length === 0
                        ? 'Aún no se han registrado ventas de productos elaborados.'
                        : 'No hay productos que coincidan con este filtro.'}
                    </td>
                  </tr>
                ) : (
                  groupedSummary.map((item) => (
                    <tr key={item.key} className="hover:bg-slate-50/80">
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-[10px] font-bold text-slate-500">
                            {item.imagen ? (
                              <img
                                src={item.imagen}
                                alt={item.producto}
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              initialsOf(item.producto)
                            )}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900">
                              {item.producto}{' '}
                              {item.codigo && (
                                <span className="font-mono text-[11px] text-slate-400">
                                  ({item.codigo})
                                </span>
                              )}
                            </p>
                            {item.categoria && (
                              <p className="text-[11px] text-slate-400">{item.categoria}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right text-xs text-slate-600">
                        {item.ventasCount}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-slate-900">
                        {item.cantidadTotal}
                      </td>
                      <td className="px-3 py-3 text-right text-xs text-slate-600">
                        {formatMoney(item.costeTotal, config)}
                      </td>
                      <td
                        className={`px-3 py-3 text-right text-xs font-semibold ${
                          item.utilidadTotal >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {formatMoney(item.utilidadTotal, config)}
                      </td>
                      <td className="py-3 pl-3 text-right font-bold text-violet-700">
                        {formatMoney(item.totalVendido, config)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
