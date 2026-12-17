import { useMemo, useState } from 'react';
import {
  UtensilsCrossed,
  PlusCircle,
  ClipboardList,
  ChefHat,
  Wine,
  History,
  BellRing,
  Users,
  ArrowRight,
  Lock
} from 'lucide-react';
import Modal from '../ui/Modal';
import { formatMoney } from '../../utils/format';

export default function WaiterHomeView({
  overview = { areas: [], tables: [], activeShift: null },
  kdsOrders = [],
  currentUser,
  config,
  onNavigate,
  onSelectAccount,
  onQuickOpenFreeTable
}) {
  const [newOrderPickerOpen, setNewOrderPickerOpen] = useState(false);

  const tables = useMemo(
    () => (Array.isArray(overview?.tables) ? overview.tables.filter((t) => t.activo) : []),
    [overview]
  );
  const hasActiveShift = Boolean(overview?.activeShift);

  const occupiedTables = useMemo(
    () => tables.filter((t) => (t.openAccounts || []).length > 0),
    [tables]
  );
  const freeTables = useMemo(
    () => tables.filter((t) => (t.openAccounts || []).length === 0),
    [tables]
  );
  const totalSalonAmount = useMemo(
    () => tables.reduce((sum, t) => sum + Number(t.totalAcumulado || 0), 0),
    [tables]
  );

  const pendingOrders = useMemo(
    () =>
      kdsOrders.filter(
        (o) => !o.entregadoMesera && (o.estado === 'pendiente' || o.estado === 'en_preparacion')
      ),
    [kdsOrders]
  );
  const pendingKitchenOrders = useMemo(
    () =>
      kdsOrders.filter(
        (o) =>
          o.destinoKds !== 'bar' &&
          (o.estado === 'pendiente' || o.estado === 'en_preparacion')
      ),
    [kdsOrders]
  );
  const pendingBarOrders = useMemo(
    () =>
      kdsOrders.filter(
        (o) =>
          o.destinoKds === 'bar' &&
          (o.estado === 'pendiente' || o.estado === 'en_preparacion')
      ),
    [kdsOrders]
  );
  const readyOrders = useMemo(
    () =>
      kdsOrders.filter(
        (o) => !o.entregadoMesera && (o.estado === 'listo' || o.estado === 'entregado')
      ),
    [kdsOrders]
  );
  const myActiveOrders = useMemo(
    () =>
      kdsOrders.filter(
        (o) =>
          !o.entregadoMesera &&
          (!o.enviadoPorId || o.enviadoPorId === currentUser?.id)
      ),
    [kdsOrders, currentUser?.id]
  );
  const deliveredOrders = useMemo(
    () => kdsOrders.filter((o) => Boolean(o.entregadoMesera)),
    [kdsOrders]
  );
  const draftPendingTablesCount = useMemo(
    () =>
      occupiedTables.filter((t) =>
        (t.openAccounts || []).some((acc) => Number(acc.draftCount || 0) > 0)
      ).length,
    [occupiedTables]
  );

  const waiterName = currentUser
    ? `${currentUser.nombre || ''}`.trim() || currentUser.usuario
    : 'Mesera';

  const mainCards = [
    {
      id: 'mesas',
      title: 'Mesas',
      description: 'Mapa visual de salones, disponibilidad y cuentas activas.',
      icon: UtensilsCrossed,
      bg: 'bg-[var(--lg-sage-soft)]',
      iconBg: 'bg-[var(--lg-sage)] text-white',
      accentBorder: 'border-[var(--lg-sage)]/35',
      badge: `${occupiedTables.length} ocupadas · ${freeTables.length} libres`,
      badgeCls: 'bg-white text-[var(--lg-petrol)]',
      onClick: () => onNavigate('restaurant-tables')
    },
    {
      id: 'nuevo-pedido',
      title: 'Nuevo pedido',
      description: 'Elige una mesa libre u ocupada y toma el pedido al instante.',
      icon: PlusCircle,
      bg: 'bg-[var(--lg-white)]',
      iconBg: 'bg-[var(--lg-petrol)] text-white',
      accentBorder: 'border-[var(--lg-petrol)]/20',
      badge: hasActiveShift ? `${tables.length} mesas activas` : 'Esperando apertura de caja',
      badgeCls: hasActiveShift
        ? 'bg-[var(--lg-petrol-soft)] text-[var(--lg-petrol)]'
        : 'bg-[var(--lg-gold-soft)] text-[var(--lg-gold-dark)]',
      onClick: () => setNewOrderPickerOpen(true)
    },
    {
      id: 'mis-pedidos',
      title: 'Mis pedidos',
      description: 'Seguimiento en vivo de tus órdenes y avisos listos para entregar.',
      icon: ClipboardList,
      bg: 'bg-[var(--lg-white)]',
      iconBg: 'bg-[var(--lg-gold)] text-[var(--lg-ink)]',
      accentBorder: 'border-[var(--lg-gold)]/45',
      badge:
        readyOrders.length > 0
          ? `${readyOrders.length} listo para entregar`
          : `${myActiveOrders.length} en curso`,
      badgeCls:
        readyOrders.length > 0
          ? 'bg-[var(--lg-sage)] text-white'
          : 'bg-[var(--lg-gold-soft)] text-[var(--lg-gold-dark)]',
      onClick: () => onNavigate('waiter-orders')
    },
    {
      id: 'cocina',
      title: 'Cocina',
      description: 'Visualiza comandas activas de platos y cocina en tiempo real.',
      icon: ChefHat,
      bg: 'bg-[var(--lg-white)]',
      iconBg: 'bg-[var(--lg-coral)] text-white',
      accentBorder: 'border-[var(--lg-coral)]/35',
      badge: `${pendingKitchenOrders.length} en cocina`,
      badgeCls: 'bg-[var(--lg-coral-soft)] text-[var(--lg-coral-dark)]',
      onClick: () => onNavigate('kds')
    },
    {
      id: 'bar',
      title: 'Bar',
      description: 'Visualiza bebidas, cafés y coctelería en barra en tiempo real.',
      icon: Wine,
      bg: 'bg-[var(--lg-white)]',
      iconBg: 'bg-[var(--lg-sage)] text-white',
      accentBorder: 'border-[var(--lg-sage)]/35',
      badge: `${pendingBarOrders.length} en barra`,
      badgeCls: 'bg-[var(--lg-sage-soft)] text-[var(--lg-petrol)]',
      onClick: () => onNavigate('kds-bar')
    },
    {
      id: 'historial',
      title: 'Historial',
      description: 'Consulta las comandas ya entregadas durante el servicio.',
      icon: History,
      bg: 'bg-[var(--lg-sage-soft)]',
      iconBg: 'bg-[var(--lg-petrol)] text-white',
      accentBorder: 'border-[var(--lg-petrol)]/20',
      badge: `${deliveredOrders.length} entregados`,
      badgeCls: 'bg-white text-[var(--lg-ink)]',
      onClick: () => onNavigate('waiter-history')
    }
  ];

  return (
    <div className="space-y-6">
      {/* Banner + Live Indicators */}
      <div className="lg-soft-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--lg-sage-dark)]">
              Panel de Servicio · La Guajira
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[var(--lg-ink)] sm:text-3xl">
              Hola, {waiterName}
            </h1>
            <p className="mt-1 text-sm text-[var(--lg-muted)]">
              Gestiona mesas, toma pedidos táctiles y sigue las entregas en tiempo real.
            </p>
          </div>

          {/* Live attention badges */}
          <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto sm:flex-wrap">
            <div className="rounded-[18px] bg-[var(--lg-coral-soft)] px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--lg-coral-dark)]">
                Mesas ocupadas
              </p>
              <p className="mt-0.5 text-2xl font-extrabold text-[var(--lg-ink)]">
                {occupiedTables.length}
                <span className="ml-1 text-sm font-semibold text-[var(--lg-muted)]">
                  / {tables.length}
                </span>
              </p>
            </div>

            <div className="rounded-[18px] bg-[var(--lg-gold-soft)] px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--lg-gold-dark)]">
                Pedidos pendientes
              </p>
              <p className="mt-0.5 text-2xl font-extrabold text-[var(--lg-ink)]">
                {pendingOrders.length + draftPendingTablesCount}
              </p>
            </div>

            <div className="rounded-[18px] bg-[var(--lg-sage-soft)] px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--lg-sage-dark)]">
                Listos KDS
              </p>
              <p className="mt-0.5 text-2xl font-extrabold text-[var(--lg-petrol)]">
                {readyOrders.length}
              </p>
            </div>

            <div className="rounded-[18px] bg-[var(--lg-petrol-soft)] px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--lg-petrol)]">
                Consumo salón
              </p>
              <p className="mt-0.5 text-xl font-extrabold text-[var(--lg-petrol)]">
                {formatMoney(totalSalonAmount, config)}
              </p>
            </div>
          </div>
        </div>

        {!hasActiveShift && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[18px] bg-[var(--lg-gold-soft)] px-4 py-3 text-xs font-bold text-[var(--lg-gold-dark)]">
            <Lock className="h-4 w-4 shrink-0" />
            La caja aún no ha iniciado turno. Puedes consultar pedidos, y en cuanto Cajera abra el turno podrás abrir mesas nuevas.
          </div>
        )}
      </div>

      {/* Ready alert highlight */}
      {readyOrders.length > 0 && (
        <button
          type="button"
          onClick={() => onNavigate('waiter-orders')}
          className="lg-soft-sage-card lg-soft-interactive flex min-h-[68px] w-full touch-manipulation items-center justify-between gap-4 border-2 border-[var(--lg-sage)] px-5 py-4 text-left"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--lg-sage)] text-white shadow-sm">
              <BellRing className="h-6 w-6 animate-bounce" />
            </div>
            <div>
              <p className="text-base font-extrabold text-[var(--lg-ink)]">
                {readyOrders.length === 1
                  ? `¡${readyOrders[0].mesaNombre} (${readyOrders[0].numeroComanda}) lista para entregar!`
                  : `¡Tienes ${readyOrders.length} pedidos listos para entregar!`}
              </p>
              <p className="text-xs font-medium text-[var(--lg-muted)]">
                Toca aquí para ver el detalle y llevar a la mesa
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-[var(--lg-petrol)]" />
        </button>
      )}

      {/* 5 Tarjetas principales de acceso rápido */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {mainCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={card.onClick}
              className={`lg-soft-interactive flex min-h-[156px] w-full touch-manipulation flex-col justify-between rounded-[22px] border p-5 text-left shadow-[var(--lg-shadow-soft)] ${card.bg} ${card.accentBorder}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className={`flex h-14 w-14 items-center justify-center rounded-[18px] shadow-xs ${card.iconBg}`}>
                  <Icon className="h-7 w-7" />
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${card.badgeCls}`}>
                  {card.badge}
                </span>
              </div>

              <div className="mt-4 flex items-end justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-[var(--lg-ink)]">{card.title}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--lg-muted)]">
                    {card.description}
                  </p>
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/5 text-[var(--lg-petrol)]">
                  <ArrowRight className="h-5 w-5" />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Modal rápido: Nuevo pedido -> elegir mesa */}
      <Modal
        open={newOrderPickerOpen}
        onClose={() => setNewOrderPickerOpen(false)}
        title="Nuevo pedido · Seleccionar mesa"
        subtitle="Toca una mesa ocupada para añadir productos o una disponible para abrirla."
        maxWidth="max-w-2xl"
        theme="sage"
      >
        <div className="space-y-4">
          {tables.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--lg-muted)]">
              No hay mesas configuradas en este momento.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {tables.map((t) => {
                const openAccs = t.openAccounts || [];
                const isFree = openAccs.length === 0;
                const disabled = isFree && !hasActiveShift;
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setNewOrderPickerOpen(false);
                      if (openAccs.length >= 1) {
                        onSelectAccount(openAccs[0].id);
                      } else {
                        onQuickOpenFreeTable(t);
                      }
                    }}
                    className={`flex min-h-[72px] touch-manipulation items-center justify-between gap-3 rounded-[18px] border p-4 text-left transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${
                      isFree
                        ? 'border-[var(--lg-sage)]/35 bg-[var(--lg-sage-soft)] hover:border-[var(--lg-sage)]'
                        : 'border-[var(--lg-coral)]/40 bg-[var(--lg-coral-soft)] hover:border-[var(--lg-coral)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--lg-muted)]">
                        {t.areaNombre}
                      </p>
                      <p className="truncate text-base font-extrabold text-[var(--lg-ink)]">
                        {t.nombre}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--lg-muted)]">
                        <Users className="h-3.5 w-3.5" />
                        {isFree ? `Disponible · ${t.capacidad} pers.` : `${openAccs[0].numeroCuenta} · ${openAccs[0].camareroNombre}`}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                        isFree
                          ? 'bg-[var(--lg-sage)] text-white'
                          : 'bg-[var(--lg-petrol)] text-white'
                      }`}
                    >
                      {isFree ? (hasActiveShift ? 'Abrir' : 'Cerrada') : formatMoney(t.totalAcumulado, config)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
