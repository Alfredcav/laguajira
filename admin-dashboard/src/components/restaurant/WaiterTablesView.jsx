import { useMemo, useState } from 'react';
import {
  UtensilsCrossed,
  Users,
  RefreshCw,
  Plus,
  Lock,
  BellRing,
  Send,
  ChefHat,
  ArrowRight
} from 'lucide-react';
import Modal from '../ui/Modal';
import { formatMoney } from '../../utils/format';

// 5 estados requeridos para Mesas (Soft UI – Ocean Blue):
// 1. Disponible: azul hielo suave (#EAF3FB)
// 2. Ocupada: coral suave (#FDECEB / #E87E73)
// 3. Pendiente de envío: dorado (#FDF4DF / #E8B857)
// 4. Pedido enviado: azul océano profundo (#E5EEF7 / #1B3B5A)
// 5. Lista para entregar: azul océano vivo (#2E7BB4)
const TABLE_VISUAL_STATE = {
  disponible: {
    label: 'Disponible',
    cardCls: 'bg-[var(--lg-sage-soft)] border-[var(--lg-sage)]/35 hover:border-[var(--lg-sage)]',
    badgeCls: 'bg-white text-[var(--lg-petrol)] border border-[var(--lg-sage)]/35',
    dotCls: 'bg-[var(--lg-sage)]'
  },
  ocupada: {
    label: 'Ocupada',
    cardCls: 'bg-[var(--lg-coral-soft)] border-[var(--lg-coral)]/50 hover:border-[var(--lg-coral)]',
    badgeCls: 'bg-[var(--lg-coral)] text-white',
    dotCls: 'bg-white'
  },
  pendiente_envio: {
    label: 'Pendiente de envío',
    cardCls: 'bg-[var(--lg-gold-soft)] border-[var(--lg-gold)]/75 hover:border-[var(--lg-gold)]',
    badgeCls: 'bg-[var(--lg-gold)] text-[var(--lg-ink)]',
    dotCls: 'bg-[var(--lg-ink)]'
  },
  pedido_enviado: {
    label: 'Pedido enviado',
    cardCls: 'bg-[var(--lg-petrol-soft)] border-[var(--lg-petrol)]/35 hover:border-[var(--lg-petrol)]',
    badgeCls: 'bg-[var(--lg-petrol)] text-white',
    dotCls: 'bg-[var(--lg-sage-soft)]'
  },
  lista_entregar: {
    label: 'Lista para entregar',
    cardCls:
      'bg-[var(--lg-sage-soft)] border-2 border-[var(--lg-sage)] ring-2 ring-[var(--lg-sage)]/20',
    badgeCls: 'bg-[var(--lg-sage)] text-white',
    dotCls: 'bg-white'
  }
};

function computeTableVisualState(table) {
  const openAccs = table?.openAccounts || [];
  if (openAccs.length === 0) return 'disponible';

  const readyTotal = openAccs.reduce((s, a) => s + Number(a.kitchenSummary?.listo || 0), 0);
  if (readyTotal > 0) return 'lista_entregar';

  const draftTotal = openAccs.reduce((s, a) => s + Number(a.draftCount || 0), 0);
  if (draftTotal > 0) return 'pendiente_envio';

  const sentActiveTotal = openAccs.reduce(
    (s, a) =>
      s +
      Number(a.kitchenSummary?.pendiente || 0) +
      Number(a.kitchenSummary?.en_preparacion || 0),
    0
  );
  if (sentActiveTotal > 0) return 'pedido_enviado';

  return 'ocupada';
}

export default function WaiterTablesView({
  areas = [],
  tables = [],
  filteredTables = [],
  selectedAreaId = 'all',
  onSelectArea,
  hasActiveShift = false,
  config,
  onRefresh,
  onSelectAccount,
  onOpenTable,
  onNotify
}) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [subaccountModalTable, setSubaccountModalTable] = useState(null);

  const activeAreas = useMemo(() => areas.filter((a) => a.activo), [areas]);

  const enrichedTables = useMemo(
    () =>
      filteredTables.map((t) => ({
        ...t,
        visualState: computeTableVisualState(t)
      })),
    [filteredTables]
  );

  const stateCounts = useMemo(() => {
    const allActive = tables.filter((t) => t.activo).map((t) => computeTableVisualState(t));
    return {
      disponible: allActive.filter((s) => s === 'disponible').length,
      ocupada: allActive.filter((s) => s === 'ocupada').length,
      pendiente_envio: allActive.filter((s) => s === 'pendiente_envio').length,
      pedido_enviado: allActive.filter((s) => s === 'pedido_enviado').length,
      lista_entregar: allActive.filter((s) => s === 'lista_entregar').length
    };
  }, [tables]);

  const visibleTables = useMemo(() => {
    if (statusFilter === 'all') return enrichedTables;
    return enrichedTables.filter((t) => t.visualState === statusFilter);
  }, [enrichedTables, statusFilter]);

  const activeTablesByArea = useMemo(() => {
    const map = new Map();
    for (const t of tables) {
      if (!t.activo) continue;
      map.set(t.areaId, (map.get(t.areaId) || 0) + 1);
    }
    return map;
  }, [tables]);

  const handleCardTap = (table) => {
    const openAccs = table.openAccounts || [];
    if (openAccs.length === 0) {
      if (!hasActiveShift) {
        onNotify?.(
          'No puedes abrir una mesa porque no hay un turno abierto en caja. Espera a que se abra la caja.',
          true
        );
        return;
      }
      onOpenTable(table, openAccs);
      return;
    }
    if (openAccs.length === 1) {
      onSelectAccount(openAccs[0].id);
      return;
    }
    setSubaccountModalTable(table);
  };

  return (
    <div className="space-y-5">
      {/* Barra superior de Gestión de Mesas */}
      <div className="lg-soft-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[var(--lg-ink)]">Gestión de mesas</h1>
            <p className="text-xs text-[var(--lg-muted)]">
              Toca cualquier tarjeta para abrir mesa o entrar directamente al pedido.
            </p>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex min-h-[48px] touch-manipulation items-center gap-2 rounded-[16px] border border-[var(--lg-border)] bg-[var(--lg-cream)] px-4 py-2 text-xs font-extrabold text-[var(--lg-petrol)] transition hover:bg-[var(--lg-sage-soft)] active:scale-[0.98]"
          >
            <RefreshCw className="h-4 w-4" />
            Actualizar mesas
          </button>
        </div>

        {/* Áreas / Salones */}
        {activeAreas.length > 0 && (
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap">
            <button
              type="button"
              onClick={() => onSelectArea('all')}
              className={`min-h-[46px] shrink-0 touch-manipulation rounded-[16px] px-4 py-2 text-xs font-extrabold transition ${
                selectedAreaId === 'all'
                  ? 'lg-btn-petrol'
                  : 'bg-[var(--lg-cream)] text-[var(--lg-ink)] hover:bg-[var(--lg-petrol-soft)]'
              }`}
            >
              Todas las áreas ({tables.filter((t) => t.activo).length})
            </button>
            {activeAreas.map((a) => {
              const count = activeTablesByArea.get(a.id) || 0;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onSelectArea(a.id)}
                  className={`min-h-[46px] shrink-0 touch-manipulation rounded-[16px] px-4 py-2 text-xs font-extrabold transition ${
                    selectedAreaId === a.id
                      ? 'lg-btn-petrol'
                      : 'bg-[var(--lg-cream)] text-[var(--lg-ink)] hover:bg-[var(--lg-petrol-soft)]'
                  }`}
                >
                  {a.nombre} ({count})
                </button>
              );
            })}
          </div>
        )}

        {/* Filtros de los 5 estados */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-t border-[var(--lg-border)] pt-3.5 pb-0.5 sm:flex-wrap">
          {[
            { id: 'all', label: 'Todos los estados', count: tables.filter((t) => t.activo).length },
            { id: 'disponible', label: 'Disponible', count: stateCounts.disponible },
            { id: 'ocupada', label: 'Ocupada', count: stateCounts.ocupada },
            { id: 'pendiente_envio', label: 'Pendiente de envío', count: stateCounts.pendiente_envio },
            { id: 'pedido_enviado', label: 'Pedido enviado', count: stateCounts.pedido_enviado },
            { id: 'lista_entregar', label: 'Lista para entregar', count: stateCounts.lista_entregar }
          ].map((f) => {
            const selected = statusFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`min-h-[44px] shrink-0 touch-manipulation rounded-[14px] px-3.5 py-2 text-xs font-bold transition ${
                  selected
                    ? 'lg-btn-sage'
                    : 'bg-[var(--lg-cream)] text-[var(--lg-muted)] hover:text-[var(--lg-ink)]'
                }`}
              >
                {f.label} ({f.count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Aviso de caja cerrada */}
      {!hasActiveShift && (
        <div className="lg-soft-card flex flex-wrap items-center justify-between gap-3 border-[var(--lg-gold)] bg-[var(--lg-gold-soft)] p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--lg-gold)] text-[var(--lg-ink)]">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-[var(--lg-ink)]">
                Caja cerrada — Esperando apertura de turno
              </p>
              <p className="text-xs text-[var(--lg-muted)]">
                No puedes abrir una mesa nueva hasta que la cajera inicie el turno.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="min-h-[46px] touch-manipulation rounded-[16px] bg-white px-4 py-2 text-xs font-extrabold text-[var(--lg-petrol)] shadow-xs"
          >
            Comprobar ahora
          </button>
        </div>
      )}

      {/* Cuadrícula de Mesas */}
      {filteredTables.length === 0 ? (
        <div className="lg-soft-card p-12 text-center">
          <UtensilsCrossed className="mx-auto h-11 w-11 text-[var(--lg-sage)]" />
          <h3 className="mt-3 text-base font-extrabold text-[var(--lg-ink)]">
            Aún no hay mesas configuradas
          </h3>
          <p className="mt-1 text-sm text-[var(--lg-muted)]">
            Pide al Administrador que configure las áreas y mesas del restaurante.
          </p>
        </div>
      ) : visibleTables.length === 0 ? (
        <div className="lg-soft-card p-10 text-center">
          <p className="text-sm font-bold text-[var(--lg-ink)]">
            No hay mesas con este estado en el área actual.
          </p>
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className="lg-btn-sage mt-3 min-h-[46px] rounded-[16px] px-5 py-2 text-xs font-extrabold"
          >
            Ver todas las mesas
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleTables.map((table) => {
            const st = TABLE_VISUAL_STATE[table.visualState] || TABLE_VISUAL_STATE.disponible;
            const openAccs = table.openAccounts || [];
            const isFree = openAccs.length === 0;
            const guestsCount = isFree
              ? Number(table.capacidad || 0)
              : openAccs.reduce((sum, a) => sum + Number(a.comensales || 0), 0);
            const assignedWaiter = !isFree
              ? Array.from(
                  new Set(openAccs.map((a) => a.camareroNombre).filter(Boolean))
                ).join(', ')
              : '';
            const readyCount = openAccs.reduce(
              (sum, a) => sum + Number(a.kitchenSummary?.listo || 0),
              0
            );
            const draftCount = openAccs.reduce((sum, a) => sum + Number(a.draftCount || 0), 0);

            return (
              <div
                key={table.id}
                role="button"
                tabIndex={0}
                onClick={() => handleCardTap(table)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleCardTap(table);
                  }
                }}
                className={`lg-soft-interactive flex min-h-[210px] cursor-pointer touch-manipulation flex-col justify-between rounded-[20px] border p-4 text-left shadow-[var(--lg-shadow-soft)] ${st.cardCls}`}
              >
                <div>
                  {/* Cabecera tarjeta: Área + Estado */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-block rounded-lg bg-white/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--lg-muted)]">
                        {table.areaNombre}
                      </span>
                      <h3 className="mt-1.5 truncate text-xl font-extrabold text-[var(--lg-ink)]">
                        {table.nombre || `Mesa ${table.numero}`}
                      </h3>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${st.badgeCls}`}
                    >
                      <span className={`h-2 w-2 rounded-full ${st.dotCls}`} />
                      {st.label}
                    </span>
                  </div>

                  {/* Datos clave: Comensales, Mesera, Importe */}
                  <div className="mt-3 space-y-1.5 rounded-[16px] bg-white/75 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--lg-muted)]">
                        <Users className="h-3.5 w-3.5 text-[var(--lg-petrol)]" />
                        Comensales
                      </span>
                      <strong className="font-extrabold text-[var(--lg-ink)]">
                        {guestsCount} {isFree ? '(cap.)' : ''}
                      </strong>
                    </div>

                    {!isFree && (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[var(--lg-muted)]">Mesera</span>
                          <strong className="truncate font-bold text-[var(--lg-ink)]">
                            {assignedWaiter || 'Asignada'}
                          </strong>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-[var(--lg-border)] pt-1.5">
                          <span className="font-medium text-[var(--lg-muted)]">Importe</span>
                          <strong className="text-base font-extrabold text-[var(--lg-petrol)]">
                            {formatMoney(table.totalAcumulado, config)}
                          </strong>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Indicadores adicionales KDS / Borrador */}
                  {!isFree && (readyCount > 0 || draftCount > 0 || openAccs.length > 1) && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {readyCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--lg-sage)] px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                          <BellRing className="h-3 w-3 animate-pulse" />
                          {readyCount} listo
                        </span>
                      )}
                      {draftCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--lg-gold)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--lg-ink)]">
                          <Send className="h-3 w-3" />
                          {draftCount} por enviar
                        </span>
                      )}
                      {openAccs.length > 1 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[var(--lg-petrol)]">
                          <ChefHat className="h-3 w-3" />
                          {openAccs.length} subcuentas
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Pie táctil */}
                <div className="mt-3 flex items-center gap-2 pt-1">
                  {isFree ? (
                    <div
                      className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[16px] text-xs font-extrabold ${
                        hasActiveShift
                          ? 'lg-btn-sage'
                          : 'bg-white/80 text-[var(--lg-gold-dark)]'
                      }`}
                    >
                      {hasActiveShift ? (
                        <>
                          <Plus className="h-4 w-4" />
                          Abrir mesa
                        </>
                      ) : (
                        <>
                          <Lock className="h-4 w-4" />
                          Caja cerrada
                        </>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="lg-btn-petrol flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-[16px] px-3 text-xs font-extrabold">
                        <span>Ver pedido</span>
                        <ArrowRight className="h-4 w-4" />
                      </div>
                      {hasActiveShift && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenTable(table, openAccs);
                          }}
                          title="Abrir subcuenta adicional"
                          aria-label="Abrir subcuenta adicional"
                          className="flex h-[48px] w-[48px] shrink-0 touch-manipulation items-center justify-center rounded-[16px] border border-[var(--lg-border)] bg-white text-[var(--lg-petrol)] transition hover:bg-[var(--lg-cream)]"
                        >
                          <Plus className="h-5 w-5" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal selector cuando una mesa tiene varias subcuentas */}
      <Modal
        open={Boolean(subaccountModalTable)}
        onClose={() => setSubaccountModalTable(null)}
        title={subaccountModalTable ? `${subaccountModalTable.nombre} · Elegir cuenta` : ''}
        subtitle="Selecciona la subcuenta que deseas abrir o crea una nueva."
        maxWidth="max-w-md"
        theme="sage"
      >
        {subaccountModalTable && (
          <div className="space-y-3">
            {(subaccountModalTable.openAccounts || []).map((acc) => (
              <button
                key={acc.id}
                type="button"
                onClick={() => {
                  const id = acc.id;
                  setSubaccountModalTable(null);
                  onSelectAccount(id);
                }}
                className="flex min-h-[58px] w-full touch-manipulation items-center justify-between gap-3 rounded-[18px] border border-[var(--lg-border)] bg-[var(--lg-cream)] px-4 py-3 text-left transition hover:bg-[var(--lg-sage-soft)]"
              >
                <div>
                  <p className="text-sm font-extrabold text-[var(--lg-ink)]">
                    {acc.numeroCuenta} · {acc.etiqueta}
                  </p>
                  <p className="text-xs text-[var(--lg-muted)]">
                    {acc.activeItemsCount} ítems · {acc.camareroNombre}
                  </p>
                </div>
                <span className="text-sm font-extrabold text-[var(--lg-petrol)]">
                  {formatMoney(acc.total, config)}
                </span>
              </button>
            ))}

            {hasActiveShift && (
              <button
                type="button"
                onClick={() => {
                  const t = subaccountModalTable;
                  setSubaccountModalTable(null);
                  onOpenTable(t, t.openAccounts || []);
                }}
                className="lg-btn-sage flex min-h-[50px] w-full touch-manipulation items-center justify-center gap-2 rounded-[16px] text-xs font-extrabold"
              >
                <Plus className="h-4 w-4" />
                Abrir nueva subcuenta
              </button>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
