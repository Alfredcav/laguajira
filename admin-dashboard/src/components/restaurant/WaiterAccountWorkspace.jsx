import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRightLeft,
  Split,
  Bell,
  Trash2,
  Send,
  Search,
  X,
  Plus,
  Minus,
  MessageSquare,
  Check,
  ChefHat,
  UtensilsCrossed,
  Clock,
  ShoppingBag
} from 'lucide-react';
import { formatDateEs, formatMoney, initialsOf } from '../../utils/format';

const KDS_STATUS_STYLE = {
  pendiente: {
    label: 'Pendiente',
    cls: 'bg-[var(--lg-gold-soft)] text-[var(--lg-gold-dark)] border border-[var(--lg-gold)]/55'
  },
  en_preparacion: {
    label: 'En preparación',
    cls: 'bg-[var(--lg-petrol-soft)] text-[var(--lg-petrol)] border border-[var(--lg-petrol)]/30'
  },
  listo: {
    label: 'Listo',
    cls: 'bg-[var(--lg-sage)] text-white border border-[var(--lg-sage)]'
  },
  entregado: {
    label: 'Entregado',
    cls: 'bg-[var(--lg-petrol-soft)] text-[var(--lg-muted)] border border-[var(--lg-border)]'
  }
};

export default function WaiterAccountWorkspace({
  accountDetail,
  config,
  busyAction = false,
  loadingAccount = false,
  allCatalogItemsCount = 0,
  catalogItems = [],
  catalogCategories = [],
  categoryCountMap = new Map(),
  activeCat = 'Todas',
  onSelectCat,
  prodSearch = '',
  onProdSearchChange,
  categoryImageByName,
  qtyByCatalogKey,
  draftItemByCatalogKey = new Map(),
  draftKdsCount = 0,
  draftKitchenCount = 0,
  draftBarCount = 0,
  activeItems = [],
  total = 0,
  onBackToTables,
  onSendKitchen,
  onRequestBill,
  onOpenTransfer,
  onOpenSplit,
  onCancelEmpty,
  onAddCatalogItem,
  onUpdateItemQty,
  onOpenObservation,
  onMarkItemDelivered
}) {
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  const subtotalSummary = useMemo(
    () => activeItems.reduce((sum, it) => sum + Number(it.subtotal || 0), 0),
    [activeItems]
  );

  const cartPanelContent = (
    <div className="space-y-4">
      <div className="lg-soft-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--lg-border)] bg-[var(--lg-sage-soft)]/70 px-5 py-4">
          <div>
            <h3 className="text-sm font-extrabold text-[var(--lg-ink)]">
              Pedido actual ({activeItems.length})
            </h3>
            <p className="text-[11px] font-medium text-[var(--lg-muted)]">
              Control de cantidades, modificadores y envío
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--lg-muted)]">
              Total
            </p>
            <p className="text-xl font-extrabold text-[var(--lg-petrol)]">
              {formatMoney(total, config)}
            </p>
          </div>
        </div>

        {/* Botón destacado Enviar a cocina */}
        {draftKdsCount > 0 && (
          <div className="border-b border-[var(--lg-border)] bg-[var(--lg-gold-soft)] p-3.5">
            <button
              type="button"
              disabled={busyAction}
              onClick={() => onSendKitchen(false, 'auto')}
              className="lg-btn-sage flex min-h-[54px] w-full touch-manipulation items-center justify-between gap-2 rounded-[16px] px-4 py-3 text-sm font-extrabold disabled:opacity-50"
            >
              <span className="inline-flex items-center gap-2">
                <Send className="h-4 w-4" />
                Enviar a cocina ({draftKdsCount})
              </span>
              <span className="flex items-center gap-1.5 text-[11px]">
                {draftKitchenCount > 0 && (
                  <span className="rounded-full bg-white/25 px-2 py-0.5">
                    Cocina {draftKitchenCount}
                  </span>
                )}
                {draftBarCount > 0 && (
                  <span className="rounded-full bg-white/25 px-2 py-0.5">
                    Bar {draftBarCount}
                  </span>
                )}
              </span>
            </button>
          </div>
        )}

        {/* Lista de productos seleccionados */}
        <div className="max-h-[420px] divide-y divide-[var(--lg-border)] overflow-y-auto px-4">
          {loadingAccount ? (
            <p className="py-10 text-center text-xs font-medium text-[var(--lg-muted)]">
              Cargando pedido...
            </p>
          ) : activeItems.length === 0 ? (
            <div className="py-12 text-center">
              <UtensilsCrossed className="mx-auto h-9 w-9 text-[var(--lg-sage)]" />
              <p className="mt-2 text-xs font-medium text-[var(--lg-muted)]">
                Toca cualquier producto del menú para agregarlo al pedido.
              </p>
            </div>
          ) : (
            activeItems.map((it) => {
              const isDraft = it.estadoEnvio === 'borrador';
              const isKdsItem = it.itemType === 'elaborated' && Boolean(it.requiereCocina);
              return (
                <div key={it.id} className="space-y-2.5 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-extrabold text-[var(--lg-ink)]">
                          {it.cantidad}× {it.productoNombre}
                        </span>
                        {isKdsItem ? (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              isDraft
                                ? 'bg-[var(--lg-gold-soft)] text-[var(--lg-gold-dark)]'
                                : 'bg-[var(--lg-sage-soft)] text-[var(--lg-petrol)]'
                            }`}
                          >
                            {isDraft ? 'Sin enviar' : 'Enviado'}
                          </span>
                        ) : (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              isDraft
                                ? 'bg-[var(--lg-petrol-soft)] text-[var(--lg-petrol)]'
                                : 'bg-[var(--lg-sage-soft)] text-[var(--lg-petrol)]'
                            }`}
                          >
                            {isDraft ? 'Directo' : 'Entregado'}
                          </span>
                        )}
                        {isKdsItem && (
                          <span className="rounded-full bg-[var(--lg-cream)] px-2 py-0.5 text-[10px] font-bold text-[var(--lg-muted)]">
                            {it.destinoKds === 'bar' ? 'Bar' : 'Cocina'}
                          </span>
                        )}
                      </div>

                      {it.observaciones && (
                        <p className="mt-1 inline-block rounded-lg bg-[var(--lg-gold-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--lg-gold-dark)]">
                          Modificador / Nota: {it.observaciones}
                        </p>
                      )}
                    </div>

                    <span className="shrink-0 text-sm font-extrabold text-[var(--lg-ink)]">
                      {formatMoney(it.subtotal, config)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isDraft ? (
                      <>
                        <div className="inline-flex items-center rounded-[14px] border border-[var(--lg-border)] bg-[var(--lg-cream)] p-0.5">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => onUpdateItemQty(it, it.cantidad - 1)}
                            aria-label="Restar unidad"
                            className="flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl text-[var(--lg-petrol)] transition hover:bg-white active:scale-95"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="min-w-8 text-center text-sm font-extrabold text-[var(--lg-ink)]">
                            {it.cantidad}
                          </span>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => onUpdateItemQty(it, it.cantidad + 1)}
                            aria-label="Sumar unidad"
                            className="flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl text-[var(--lg-petrol)] transition hover:bg-white active:scale-95"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenObservation(it)}
                          className="inline-flex min-h-[44px] touch-manipulation items-center gap-1.5 rounded-[14px] border border-[var(--lg-border)] bg-[var(--lg-cream)] px-3 py-1.5 text-xs font-bold text-[var(--lg-petrol)] hover:bg-[var(--lg-sage-soft)]"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          Modificador
                        </button>

                        <div className="ml-auto flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => onUpdateItemQty(it, 0)}
                            className="min-h-[44px] touch-manipulation rounded-[14px] px-3 py-1.5 text-xs font-extrabold text-[var(--lg-coral-dark)] hover:bg-[var(--lg-coral-soft)] disabled:opacity-50"
                          >
                            Quitar
                          </button>
                          {!isKdsItem && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => onMarkItemDelivered(it)}
                              className="lg-btn-sage inline-flex min-h-[44px] touch-manipulation items-center gap-1 rounded-[14px] px-3 py-1.5 text-xs font-extrabold disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Entregado
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <span className="text-[11px] font-medium text-[var(--lg-muted)]">
                        {isKdsItem ? 'Enviado a preparación' : 'Entregado en mesa'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Subtotal / Total */}
        <div className="space-y-1.5 border-t border-[var(--lg-border)] bg-[var(--lg-cream)] px-5 py-3.5 text-xs">
          <div className="flex items-center justify-between text-[var(--lg-muted)]">
            <span>Subtotal</span>
            <span className="font-bold text-[var(--lg-ink)]">
              {formatMoney(subtotalSummary, config)}
            </span>
          </div>
          <div className="flex items-center justify-between text-base font-extrabold text-[var(--lg-petrol)]">
            <span>Total</span>
            <span>{formatMoney(total, config)}</span>
          </div>
        </div>
      </div>

      {/* Comandas enviadas */}
      {(accountDetail.kitchenOrders || []).length > 0 && (
        <div className="lg-soft-card space-y-2.5 p-4">
          <p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--lg-muted)]">
            <ChefHat className="h-4 w-4 text-[var(--lg-petrol)]" />
            Seguimiento en cocina ({accountDetail.kitchenOrders.length})
          </p>
          <div className="space-y-2">
            {accountDetail.kitchenOrders.map((ko) => {
              const kStyle = KDS_STATUS_STYLE[ko.estado] || KDS_STATUS_STYLE.pendiente;
              return (
                <div
                  key={ko.id}
                  className="flex items-center justify-between gap-2 rounded-[16px] bg-[var(--lg-cream)] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-extrabold text-[var(--lg-ink)]">
                      {ko.numeroComanda} · {ko.destinoKds === 'bar' ? 'Bar' : 'Cocina'} ·{' '}
                      {ko.items.length} {ko.items.length === 1 ? 'ítem' : 'ítems'}
                    </p>
                    <p className="text-[11px] text-[var(--lg-muted)]">
                      {formatDateEs(ko.enviadoEn)}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold ${kStyle.cls}`}>
                    {kStyle.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5 pb-24 lg:pb-6">
      {/* Cabecera de la mesa y acciones rápidas */}
      <div className="lg-soft-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onBackToTables}
              className="inline-flex min-h-[48px] touch-manipulation items-center gap-2 rounded-[16px] border border-[var(--lg-border)] bg-[var(--lg-cream)] px-4 py-2 text-xs font-extrabold text-[var(--lg-petrol)] transition hover:bg-[var(--lg-sage-soft)]"
            >
              <ArrowLeft className="h-4 w-4" />
              Mesas
            </button>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-extrabold text-[var(--lg-ink)] sm:text-xl">
                  {accountDetail.mesaNombre}
                </h2>
                <span className="rounded-full bg-[var(--lg-cream)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--lg-muted)]">
                  {accountDetail.areaNombre}
                </span>
                <span className="rounded-full bg-[var(--lg-petrol-soft)] px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[var(--lg-petrol)]">
                  {accountDetail.numeroCuenta} · {accountDetail.etiqueta}
                </span>
              </div>
              <p className="mt-0.5 flex items-center gap-2 text-xs text-[var(--lg-muted)]">
                <span>{accountDetail.camareroNombre}</span>
                <span>·</span>
                <span>{accountDetail.comensales} comensales</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {formatDateEs(accountDetail.abiertaEn)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {accountDetail.estado !== 'pendiente_cobro' && activeItems.length > 0 && (
              <button
                type="button"
                disabled={busyAction}
                onClick={onRequestBill}
                className="inline-flex min-h-[48px] touch-manipulation items-center gap-1.5 rounded-[16px] bg-[var(--lg-gold)] px-4 py-2 text-xs font-extrabold text-[var(--lg-ink)] transition hover:opacity-90 disabled:opacity-50"
              >
                <Bell className="h-4 w-4" />
                Pedir cuenta
              </button>
            )}

            <button
              type="button"
              onClick={onOpenTransfer}
              className="inline-flex min-h-[48px] touch-manipulation items-center gap-1.5 rounded-[16px] border border-[var(--lg-border)] bg-[var(--lg-cream)] px-3.5 py-2 text-xs font-extrabold text-[var(--lg-petrol)]"
            >
              <ArrowRightLeft className="h-4 w-4" />
              Trasladar
            </button>

            {activeItems.length > 0 && (
              <button
                type="button"
                onClick={onOpenSplit}
                className="inline-flex min-h-[48px] touch-manipulation items-center gap-1.5 rounded-[16px] border border-[var(--lg-border)] bg-[var(--lg-cream)] px-3.5 py-2 text-xs font-extrabold text-[var(--lg-petrol)]"
              >
                <Split className="h-4 w-4" />
                Dividir
              </button>
            )}

            {activeItems.length === 0 && (
              <button
                type="button"
                disabled={busyAction}
                onClick={onCancelEmpty}
                className="lg-btn-coral inline-flex min-h-[48px] touch-manipulation items-center gap-1.5 rounded-[16px] px-4 py-2 text-xs font-extrabold"
              >
                <Trash2 className="h-4 w-4" />
                Liberar mesa
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Split Layout: Menú (Izquierda) + Carrito fijo en pantallas amplias (Derecha) */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7 xl:col-span-8">
          {/* Buscador + Tarjetas visuales de Categorías */}
          <div className="lg-soft-card p-4 space-y-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lg-muted)]" />
              <input
                type="search"
                value={prodSearch}
                onChange={(e) => onProdSearchChange(e.target.value)}
                placeholder="Buscar plato o bebida..."
                className="min-h-[48px] w-full rounded-[16px] border border-[var(--lg-border)] bg-[var(--lg-cream)] py-2.5 pl-11 pr-10 text-sm font-medium text-[var(--lg-ink)] placeholder-[var(--lg-muted)] focus:border-[var(--lg-sage)] focus:bg-white focus:outline-none"
              />
              {prodSearch && (
                <button
                  type="button"
                  onClick={() => onProdSearchChange('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-xl p-1.5 text-[var(--lg-muted)] hover:bg-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {catalogCategories.length > 0 && (
              <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                {['Todas', ...catalogCategories].map((cat) => {
                  const catImg =
                    cat !== 'Todas' ? categoryImageByName.get(cat.trim().toLowerCase()) : null;
                  const active = activeCat === cat;
                  const catCount =
                    cat === 'Todas'
                      ? allCatalogItemsCount
                      : categoryCountMap.get(cat) || 0;

                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => onSelectCat(cat)}
                      className={`lg-soft-interactive flex min-h-[68px] min-w-[140px] shrink-0 touch-manipulation items-center gap-2.5 rounded-[18px] border p-2.5 text-left sm:min-w-0 ${
                        active
                          ? 'border-[var(--lg-petrol)] bg-[var(--lg-petrol)] text-white shadow-md'
                          : 'border-[var(--lg-border)] bg-[var(--lg-sage-soft)] text-[var(--lg-ink)] hover:border-[var(--lg-sage)]'
                      }`}
                    >
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[14px] bg-white/90 text-[var(--lg-petrol)]">
                        {catImg ? (
                          <img src={catImg} alt={cat} className="h-full w-full object-cover" />
                        ) : (
                          <UtensilsCrossed className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-xs font-extrabold leading-tight">
                          {cat}
                        </p>
                        <p
                          className={`mt-0.5 text-[10px] font-semibold ${
                            active ? 'text-white/80' : 'text-[var(--lg-muted)]'
                          }`}
                        >
                          {catCount} ítems
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Cuadrícula de Productos */}
          {allCatalogItemsCount === 0 ? (
            <div className="lg-soft-card p-10 text-center text-sm text-[var(--lg-muted)]">
              Todavía no hay artículos disponibles para restaurante.
            </div>
          ) : catalogItems.length === 0 ? (
            <div className="lg-soft-card p-10 text-center text-sm text-[var(--lg-muted)]">
              No hay productos que coincidan con la búsqueda.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 2xl:grid-cols-4">
              {catalogItems.map((item) => {
                const inAccountQty = qtyByCatalogKey.get(item.key) || 0;
                const draftItem = draftItemByCatalogKey.get(item.key) || null;
                const isBarItem = item.requiereCocina && item.destinoKds === 'bar';

                return (
                  <div
                    key={item.key}
                    className={`lg-soft-card flex flex-col overflow-hidden transition ${
                      item.outOfStock ? 'opacity-55' : ''
                    } ${inAccountQty > 0 ? 'ring-2 ring-[var(--lg-sage)]' : ''}`}
                  >
                    <div
                      onClick={() => {
                        if (!busyAction && !item.outOfStock) onAddCatalogItem(item);
                      }}
                      className="relative flex aspect-[4/3] w-full cursor-pointer items-center justify-center overflow-hidden bg-[var(--lg-cream)]"
                    >
                      {item.itemType === 'elaborated' && (
                        <span
                          className={`absolute left-2.5 top-2.5 z-10 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                            isBarItem
                              ? 'bg-[var(--lg-petrol)] text-white'
                              : 'bg-[var(--lg-coral)] text-white'
                          }`}
                        >
                          {item.destinoKds === 'bar' ? 'Bar' : 'Cocina'}
                        </span>
                      )}

                      {item.isTracked && (
                        <span
                          className={`absolute left-2.5 top-2.5 z-10 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold text-white ${
                            item.isOut
                              ? 'bg-[var(--lg-coral)]'
                              : item.isLow
                                ? 'bg-[var(--lg-gold)] text-[var(--lg-ink)]'
                                : 'bg-[var(--lg-petrol)]'
                          }`}
                        >
                          {item.isOut ? 'Agotado' : `${item.stock} ${item.unidad || 'ud.'}`}
                        </span>
                      )}

                      {inAccountQty > 0 && (
                        <span className="absolute right-2.5 top-2.5 z-10 rounded-full bg-[var(--lg-sage)] px-2.5 py-0.5 text-xs font-extrabold text-white shadow-sm">
                          ×{inAccountQty}
                        </span>
                      )}

                      {item.imagen ? (
                        <img
                          src={item.imagen}
                          alt={item.nombre}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="text-xl font-extrabold text-[var(--lg-muted)]">
                          {initialsOf(item.nombre)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col p-3.5">
                      <h3 className="line-clamp-2 text-sm font-extrabold text-[var(--lg-ink)]">
                        {item.nombre}
                      </h3>
                      <p
                        title={formatMoney(item.precio, config)}
                        className="mt-1 truncate whitespace-nowrap text-sm font-extrabold tabular-nums text-[var(--lg-petrol)] sm:text-base"
                      >
                        {formatMoney(item.precio, config)}
                      </p>

                      {/* Control directo: Agregar o Steppers (- qty +) */}
                      <div className="mt-auto pt-3">
                        {draftItem ? (
                          <div className="flex items-center justify-between gap-1 rounded-[14px] bg-[var(--lg-sage-soft)] p-1">
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => onUpdateItemQty(draftItem, draftItem.cantidad - 1)}
                              aria-label={`Quitar uno de ${item.nombre}`}
                              className="flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl bg-white text-[var(--lg-petrol)] shadow-xs active:scale-95"
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <span className="text-sm font-extrabold text-[var(--lg-ink)]">
                              {draftItem.cantidad}
                            </span>
                            <button
                              type="button"
                              disabled={busyAction || item.outOfStock}
                              onClick={() => onAddCatalogItem(item)}
                              aria-label={`Agregar uno más de ${item.nombre}`}
                              className="lg-btn-sage flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busyAction || item.outOfStock}
                            onClick={() => onAddCatalogItem(item)}
                            className="lg-btn-sage flex min-h-[48px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-[14px] px-3 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Plus className="h-4 w-4" />
                            {item.outOfStock ? 'Agotado' : 'Agregar'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Carrito siempre visible en tablets amplias y escritorio (lg+) */}
        <div className="hidden lg:sticky lg:top-24 lg:col-span-5 lg:block xl:col-span-4">
          {cartPanelContent}
        </div>
      </div>

      {/* Botón fijo inferior en tablets pequeñas (< lg) para abrir el carrito */}
      <div className="fixed inset-x-4 bottom-4 z-20 lg:hidden">
        <div className="lg-soft-card flex items-center gap-2.5 p-2.5 shadow-xl">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="lg-btn-petrol flex min-h-[52px] flex-1 touch-manipulation items-center justify-between gap-2 rounded-[16px] px-4 text-sm font-extrabold"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="h-5 w-5" />
              Pedido ({activeItems.length})
            </span>
            <span>{formatMoney(total, config)}</span>
          </button>

          {draftKdsCount > 0 && (
            <button
              type="button"
              disabled={busyAction}
              onClick={() => onSendKitchen(false, 'auto')}
              className="lg-btn-sage flex min-h-[52px] shrink-0 touch-manipulation items-center gap-1.5 rounded-[16px] px-4 text-xs font-extrabold"
            >
              <Send className="h-4 w-4" />
              Enviar ({draftKdsCount})
            </button>
          )}
        </div>
      </div>

      {/* Drawer de Carrito para tablets pequeñas */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[var(--lg-petrol-dark)]/50 backdrop-blur-xs lg:hidden">
          <div className="flex h-full w-full max-w-md flex-col bg-[var(--lg-cream)] p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[var(--lg-ink)]">
                Pedido · {accountDetail.mesaNombre}
              </h3>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-[var(--lg-ink)] shadow-xs"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{cartPanelContent}</div>
          </div>
        </div>
      )}
    </div>
  );
}
