import { useState, useMemo } from 'react';
import { Search, FileText, Pencil } from 'lucide-react';
import Badge from '../ui/Badge';
import Pagination from '../ui/Pagination';
import { formatDateEs, formatMoney } from '../../utils/format';

const PAY_LABEL = {
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
  bizum: 'Transferencia',
  otro: 'Otro'
};

export default function SalesTable({
  sales,
  config,
  pageSize = 6,
  title = 'Últimas Ventas y Tickets',
  onEditSale = null,
  theme = 'default'
}) {
  const isSage = theme === 'sage';
  const [search, setSearch] = useState('');
  const [payFilter, setPayFilter] = useState('all');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      const matchText =
        !q ||
        s.numeroTicket.toLowerCase().includes(q) ||
        (s.notas || '').toLowerCase().includes(q) ||
        s.items.some((i) => i.producto.toLowerCase().includes(q));
      const matchPay = payFilter === 'all' || s.metodoPago === payFilter;
      return matchText && matchPay;
    });
  }, [sales, search, payFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div
      className={
        isSage
          ? 'lg-soft-card p-5'
          : 'rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm'
      }
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className={`text-base font-bold ${isSage ? 'text-[var(--lg-ink)]' : 'font-semibold text-slate-900'}`}>
            {title}
          </h2>
          <p className={`text-xs ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-500'}`}>
            Tickets guardados en disco duro y listos para imprimir
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className={`pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                isSage ? 'text-[var(--lg-muted)]' : 'text-slate-400'
              }`}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar ticket o artículo..."
              className={`rounded-xl border py-2 pl-8 pr-3 text-xs placeholder-slate-400 focus:bg-white focus:outline-none ${
                isSage
                  ? 'border-[var(--lg-border)] bg-[var(--lg-cream)] text-[var(--lg-ink)] focus:border-[var(--lg-sage)]'
                  : 'border-slate-200 bg-slate-50 text-slate-800 focus:border-violet-500'
              }`}
            />
          </div>

          <select
            value={payFilter}
            onChange={(e) => {
              setPayFilter(e.target.value);
              setPage(1);
            }}
            className={`rounded-xl border bg-white px-2.5 py-2 text-xs font-medium focus:outline-none ${
              isSage
                ? 'border-[var(--lg-border)] text-[var(--lg-ink)] focus:border-[var(--lg-sage)]'
                : 'border-slate-200 text-slate-700 focus:border-violet-500'
            }`}
          >
            <option value="all">Todos los pagos</option>
            <option value="efectivo">Efectivo</option>
            <option value="tarjeta">Tarjeta</option>
            <option value="transferencia">Transferencia</option>
            <option value="otro">Otro</option>
          </select>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <th className="py-3 pr-3">Ticket</th>
              <th className="px-3 py-3">Fecha y hora</th>
              <th className="px-3 py-3">Artículos</th>
              <th className="px-3 py-3">Pago</th>
              <th className="px-3 py-3 text-right">Total</th>
              <th className="py-3 pl-3 text-right">{onEditSale ? 'Acciones' : 'PDF'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {paginated.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-sm text-slate-400">
                  Aún no hay ventas registradas.
                </td>
              </tr>
            ) : (
              paginated.map((s) => {
                const itemsText = s.items.map((i) => `${i.cantidad}x ${i.producto}`).join(', ');
                const payLabel = PAY_LABEL[s.metodoPago] || 'Efectivo';
                const pdfUrl = s.pdfUrl || (s.pdfArchivo ? `/tickets/${s.pdfArchivo}` : '');
                return (
                  <tr
                    key={s.id}
                    className={`transition ${isSage ? 'hover:bg-[var(--lg-cream)]/80' : 'hover:bg-slate-50/80'}`}
                  >
                    <td className={`py-3.5 pr-3 font-semibold ${isSage ? 'text-[var(--lg-petrol)]' : 'text-violet-700'}`}>
                      {s.numeroTicket}
                    </td>
                    <td className="px-3 py-3.5 text-xs text-slate-500">{formatDateEs(s.fecha)}</td>
                    <td className="px-3 py-3.5">
                      <p className="max-w-xs truncate text-xs font-medium text-slate-800" title={itemsText}>
                        {itemsText}
                      </p>
                      {s.notas && <p className="text-[11px] text-slate-400">Nota: {s.notas}</p>}
                      {s.editadoEn && (
                        <p className="text-[11px] font-medium text-amber-600">
                          Editada {formatDateEs(s.editadoEn)}{s.editadoPor ? ` por ${s.editadoPor}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3.5">
                      <Badge>{payLabel}</Badge>
                    </td>
                    <td className="px-3 py-3.5 text-right font-semibold text-slate-900">
                      {formatMoney(s.total, config)}
                    </td>
                    <td className="py-3.5 pl-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {onEditSale && (
                          <button
                            type="button"
                            onClick={() => onEditSale(s)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Editar
                          </button>
                        )}
                        {pdfUrl ? (
                          <a
                            href={pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                              isSage
                                ? 'bg-[var(--lg-sage-soft)] text-[var(--lg-petrol)] hover:bg-[var(--lg-petrol-soft)]'
                                : 'bg-violet-50 text-violet-700 hover:bg-violet-100'
                            }`}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Ver PDF
                          </a>
                        ) : !onEditSale ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-2">
        <Pagination
          page={safePage}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={pageSize}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
