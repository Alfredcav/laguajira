import { useEffect, useRef, useState } from 'react';
import {
  Home,
  UtensilsCrossed,
  ClipboardList,
  ChefHat,
  Wine,
  History,
  Menu,
  Bell,
  BellRing,
  LogOut,
  Store,
  Maximize2,
  Minimize2,
  Clock,
  CheckCircle2,
  Lock
} from 'lucide-react';
import { initialsOf } from '../../utils/format';

function formatHeaderClock(date) {
  try {
    return date.toLocaleString('es-ES', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

export default function WaiterShell({
  activeTab,
  onSelectTab,
  onLogout,
  businessName = 'La Guajira',
  businessLogo = '',
  currentUser,
  roleLabel = 'Mesera',
  navItems: customNavItems = null,
  hasActiveShift = false,
  shiftStatusLabel = null,
  showShiftStatus = true,
  openTablesCount = 0,
  pendingBillRequestsCount = 0,
  pendingOrdersCount = 0,
  pendingKitchenKdsCount = 0,
  pendingBarKdsCount = 0,
  readyOrdersCount = 0,
  deliveredOrdersCount = 0,
  readyOrders = [],
  customNotifications = null,
  onOpenReadyModal,
  onOpenAccountFromNotif,
  headerActions = null,
  sidebarExtra = null,
  isFullscreen = false,
  onToggleFullscreen,
  lockViewport = false,
  children
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const notifRef = useRef(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const handleOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const fullName = currentUser
    ? `${currentUser.nombre || ''} ${currentUser.apellido || ''}`.trim() || currentUser.usuario
    : roleLabel;

  const defaultNavItems = [
    {
      id: 'waiter-home',
      label: 'Inicio',
      icon: Home,
      badge: 0
    },
    {
      id: 'restaurant-tables',
      label: 'Mesas',
      icon: UtensilsCrossed,
      badge: pendingBillRequestsCount > 0 ? pendingBillRequestsCount : openTablesCount,
      badgeTone:
        pendingBillRequestsCount > 0
          ? 'bg-[var(--lg-gold)] text-[var(--lg-ink)]'
          : 'bg-[var(--lg-coral)] text-white'
    },
    {
      id: 'waiter-orders',
      label: 'Pedidos',
      icon: ClipboardList,
      badge: readyOrdersCount > 0 ? readyOrdersCount : pendingOrdersCount,
      badgeTone:
        readyOrdersCount > 0
          ? 'bg-[var(--lg-sage)] text-white'
          : 'bg-[var(--lg-gold)] text-[var(--lg-ink)]'
    },
    {
      id: 'kds',
      label: 'Cocina',
      icon: ChefHat,
      badge: pendingKitchenKdsCount,
      badgeTone: 'bg-white/20 text-white'
    },
    {
      id: 'kds-bar',
      label: 'Bar',
      icon: Wine,
      badge: pendingBarKdsCount,
      badgeTone: 'bg-white/20 text-white'
    },
    {
      id: 'waiter-history',
      label: 'Historial',
      icon: History,
      badge: deliveredOrdersCount,
      badgeTone: 'bg-white/15 text-white/90'
    }
  ];

  const navItems = Array.isArray(customNavItems) && customNavItems.length > 0 ? customNavItems : defaultNavItems;

  const isTabActive = (id) => activeTab === id;

  const handleNav = (id) => {
    onSelectTab(id);
    setMobileOpen(false);
  };

  const totalNotifs = Array.isArray(customNotifications)
    ? customNotifications.length
    : readyOrdersCount + pendingBillRequestsCount;

  const isCollapsed = !mobileOpen;

  return (
    <div
      className={`lg-waiter-canvas flex min-h-screen w-full overflow-x-hidden ${
        lockViewport ? 'md:h-dvh md:overflow-hidden' : ''
      }`}
    >
      {/* Backdrop mobile/tablet portrait */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[var(--lg-petrol-dark)]/45 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar Ocean Blue (#1B3B5A) - siempre recogido en escritorio */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex shrink-0 flex-col bg-[var(--lg-petrol)] text-white shadow-xl transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${isCollapsed ? 'w-64 lg:w-[88px]' : 'w-64 lg:w-[88px]'}`}
      >
        {/* Logo cuadrado */}
        <div className="flex shrink-0 items-center justify-center border-b border-white/12 px-3 pb-3 pt-4">
          <button
            type="button"
            onClick={() => {
              if (mobileOpen) setMobileOpen(false);
            }}
            aria-label={businessName || 'La Guajira'}
            title={businessName || 'La Guajira'}
            className={`flex aspect-square w-full shrink-0 touch-manipulation items-center justify-center overflow-hidden rounded-[18px] shadow-sm transition ${
              businessLogo
                ? 'bg-white'
                : 'bg-[var(--lg-sage)] text-white'
            }`}
          >
            {businessLogo ? (
              <img
                src={businessLogo}
                alt={businessName || 'Logo del local'}
                className="h-full w-full object-cover"
              />
            ) : (
              <Store className="h-10 w-10 lg:h-7 lg:w-7" />
            )}
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label={`Navegación principal ${roleLabel}`} className="flex-1 space-y-2 overflow-y-auto px-3 py-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isTabActive(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                title={isCollapsed ? item.label : undefined}
                className={`flex min-h-[52px] w-full touch-manipulation items-center gap-3 rounded-[18px] px-3.5 py-3 text-left text-sm font-bold transition active:scale-[0.98] ${
                  active
                    ? 'bg-[var(--lg-sage)] text-white shadow-md'
                    : 'text-white/82 hover:bg-white/10 hover:text-white'
                } ${isCollapsed ? 'lg:justify-center lg:px-0' : ''}`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                {!isCollapsed && <span className="flex-1 truncate">{item.label}</span>}
                {!isCollapsed && item.badge > 0 && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                      active ? 'bg-white/25 text-white' : item.badgeTone
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {sidebarExtra && (
          <div className="px-3 pb-3">
            {typeof sidebarExtra === 'function'
              ? sidebarExtra({
                  closeMobile: () => setMobileOpen(false),
                  collapsed: isCollapsed
                })
              : !isCollapsed
                ? sidebarExtra
                : null}
          </div>
        )}

        {/* Footer Actions inside Sidebar */}
        <div className="space-y-2 border-t border-white/12 p-3">
          {!isCollapsed && (
            <div className="rounded-[18px] bg-white/10 px-3.5 py-2.5">
              <p className="truncate text-xs font-bold text-white">{fullName}</p>
              <p className="text-[11px] text-white/75">{roleLabel} · Red Local</p>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onLogout();
            }}
            title="Cerrar sesión"
            className={`flex min-h-[48px] w-full touch-manipulation items-center gap-3 rounded-[18px] px-3.5 py-2.5 text-sm font-bold text-[#FADBD4] transition hover:bg-[var(--lg-coral)]/20 hover:text-white active:scale-[0.98] ${
              isCollapsed ? 'lg:justify-center lg:px-0' : ''
            }`}
          >
            <LogOut className="h-5 w-5 shrink-0" />
            {!isCollapsed && <span>Cerrar sesión</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className={`flex min-w-0 flex-1 flex-col ${lockViewport ? 'md:min-h-0' : ''}`}>
        {/* Encabezado */}
        <header className="sticky top-0 z-20 shrink-0 border-b border-[var(--lg-border)] bg-[var(--lg-white)]/95 px-3.5 py-2.5 shadow-xs sm:px-6">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
            {/* Left: Mobile toggle + Logo + User Info */}
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Abrir menú lateral"
                className="flex h-12 w-12 shrink-0 touch-manipulation items-center justify-center rounded-[16px] border border-[var(--lg-border)] bg-[var(--lg-cream)] text-[var(--lg-petrol)] lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={() => setMobileOpen((v) => !v)}
                aria-label="Mostrar u ocultar menú lateral"
                className={`flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center overflow-hidden rounded-2xl shadow-xs transition active:scale-95 lg:hidden ${
                  businessLogo
                    ? 'border border-[var(--lg-border)] bg-white p-1'
                    : 'bg-[var(--lg-petrol)] text-white'
                }`}
              >
                {businessLogo ? (
                  <img
                    src={businessLogo}
                    alt={businessName || 'Logo del local'}
                    className="h-full w-full rounded-xl object-cover"
                  />
                ) : (
                  <Store className="h-5 w-5" />
                )}
              </button>

              <div className="hidden items-center gap-3 sm:flex">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--lg-sage-soft)] text-xs font-extrabold text-[var(--lg-petrol)]">
                  {initialsOf(fullName)}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-extrabold text-[var(--lg-ink)]">
                      {fullName}
                    </span>
                    <span className="rounded-full bg-[var(--lg-petrol-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--lg-petrol)]">
                      {roleLabel}
                    </span>
                  </div>
                  <p className="flex items-center gap-1.5 text-xs text-[var(--lg-muted)]">
                    <Clock className="h-3.5 w-3.5 text-[var(--lg-sage)]" />
                    <span className="capitalize">{formatHeaderClock(now)}</span>
                  </p>
                </div>
              </div>
            </div>

            {/* Right: Custom header actions, Shift Status, Notifications, Fullscreen, Logout */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
              {headerActions}

              {/* Estado del turno */}
              {showShiftStatus && (
                <div
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-[16px] px-3.5 py-2 text-xs font-extrabold ${
                    hasActiveShift
                      ? 'bg-[var(--lg-sage-soft)] text-[var(--lg-petrol)]'
                      : 'bg-[var(--lg-gold-soft)] text-[var(--lg-gold-dark)]'
                  }`}
                >
                  {hasActiveShift ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-[var(--lg-sage)]" />
                      <span>{shiftStatusLabel || 'Turno abierto'}</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-4 w-4" />
                      <span>{shiftStatusLabel || 'Caja cerrada'}</span>
                    </>
                  )}
                </div>
              )}

              {/* Notificaciones */}
              <div ref={notifRef} className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  aria-label="Notificaciones"
                  className="relative flex h-12 min-w-[48px] touch-manipulation items-center justify-center gap-1.5 rounded-[16px] border border-[var(--lg-border)] bg-[var(--lg-cream)] px-3 text-[var(--lg-ink)] transition hover:bg-[var(--lg-sage-soft)] active:scale-[0.98]"
                >
                  {totalNotifs > 0 ? (
                    <BellRing className="h-5 w-5 text-[var(--lg-coral-dark)]" />
                  ) : (
                    <Bell className="h-5 w-5 text-[var(--lg-petrol)]" />
                  )}
                  {totalNotifs > 0 && (
                    <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-[var(--lg-coral)] px-1.5 text-[11px] font-extrabold text-white">
                      {totalNotifs}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="lg-soft-card absolute right-0 mt-2 w-80 overflow-hidden p-0 shadow-xl">
                    <div className="flex items-center justify-between border-b border-[var(--lg-border)] bg-[var(--lg-cream)] px-4 py-3">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--lg-ink)]">
                        Notificaciones ({totalNotifs})
                      </span>
                      {readyOrders.length > 0 && onOpenReadyModal && (
                        <button
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            onOpenReadyModal();
                          }}
                          className="text-xs font-bold text-[var(--lg-petrol)] underline"
                        >
                          Ver aviso
                        </button>
                      )}
                    </div>

                    <div className="max-h-72 divide-y divide-[var(--lg-border)] overflow-y-auto">
                      {Array.isArray(customNotifications) ? (
                        customNotifications.length === 0 ? (
                          <p className="px-4 py-6 text-center text-xs font-medium text-[var(--lg-muted)]">
                            Sin notificaciones pendientes.
                          </p>
                        ) : (
                          customNotifications.map((notif) => (
                            <button
                              key={notif.id}
                              type="button"
                              onClick={() => {
                                setNotifOpen(false);
                                notif.onClick?.();
                              }}
                              className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:opacity-95 ${
                                notif.tone === 'gold'
                                  ? 'bg-[var(--lg-gold-soft)]'
                                  : notif.tone === 'coral'
                                    ? 'bg-[var(--lg-coral-soft)]/70'
                                    : 'bg-[var(--lg-sage-soft)]/70'
                              }`}
                            >
                              <BellRing
                                className={`mt-0.5 h-4 w-4 shrink-0 ${
                                  notif.tone === 'gold'
                                    ? 'text-[var(--lg-gold-dark)]'
                                    : notif.tone === 'coral'
                                      ? 'text-[var(--lg-coral-dark)]'
                                      : 'text-[var(--lg-sage-dark)]'
                                }`}
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-extrabold text-[var(--lg-ink)]">
                                  {notif.title}
                                </p>
                                {notif.subtitle && (
                                  <p className="truncate text-[11px] text-[var(--lg-muted)]">
                                    {notif.subtitle}
                                  </p>
                                )}
                              </div>
                            </button>
                          ))
                        )
                      ) : totalNotifs === 0 ? (
                        <p className="px-4 py-6 text-center text-xs font-medium text-[var(--lg-muted)]">
                          Sin pedidos listos ni alertas pendientes.
                        </p>
                      ) : (
                        <>
                          {readyOrders.map((ord) => (
                            <button
                              key={ord.id}
                              type="button"
                              onClick={() => {
                                setNotifOpen(false);
                                if (ord.accountId && onOpenAccountFromNotif) {
                                  onOpenAccountFromNotif(ord.accountId);
                                } else {
                                  handleNav('waiter-orders');
                                }
                              }}
                              className="flex w-full items-start gap-3 bg-[var(--lg-sage-soft)]/70 px-4 py-3 text-left transition hover:bg-[var(--lg-sage-soft)]"
                            >
                              <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-[var(--lg-sage-dark)]" />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-extrabold text-[var(--lg-ink)]">
                                  {ord.mesaNombre} · {ord.numeroComanda} lista
                                </p>
                                <p className="truncate text-[11px] text-[var(--lg-muted)]">
                                  {ord.destinoKds === 'bar' ? 'Bar' : 'Cocina'} ·{' '}
                                  {(ord.items || []).map((i) => `${i.cantidad}× ${i.productoNombre}`).join(', ')}
                                </p>
                              </div>
                            </button>
                          ))}
                          {pendingBillRequestsCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setNotifOpen(false);
                                handleNav('restaurant-tables');
                              }}
                              className="flex w-full items-start gap-3 bg-[var(--lg-gold-soft)] px-4 py-3 text-left transition hover:opacity-90"
                            >
                              <UtensilsCrossed className="mt-0.5 h-4 w-4 shrink-0 text-[var(--lg-gold-dark)]" />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-extrabold text-[var(--lg-ink)]">
                                  {pendingBillRequestsCount}{' '}
                                  {pendingBillRequestsCount === 1
                                    ? 'mesa pendiente de cobro'
                                    : 'mesas pendientes de cobro'}
                                </p>
                                <p className="text-[11px] text-[var(--lg-muted)]">
                                  Toca para revisar en Mesas
                                </p>
                              </div>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Fullscreen / Kiosco */}
              {onToggleFullscreen && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  title={isFullscreen ? 'Salir de pantalla completa' : 'Modo pantalla completa'}
                  aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Modo pantalla completa'}
                  className="flex h-12 w-12 touch-manipulation items-center justify-center rounded-[16px] border border-[var(--lg-border)] bg-[var(--lg-cream)] text-[var(--lg-petrol)] transition hover:bg-[var(--lg-petrol-soft)] active:scale-[0.98]"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-5 w-5" />
                  ) : (
                    <Maximize2 className="h-5 w-5" />
                  )}
                </button>
              )}

              {/* Cerrar sesión */}
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex h-12 touch-manipulation items-center gap-2 rounded-[16px] border border-[var(--lg-coral)]/45 bg-[var(--lg-coral-soft)] px-3.5 text-xs font-extrabold text-[var(--lg-coral-dark)] transition hover:bg-[var(--lg-coral)] hover:text-white active:scale-[0.98]"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">Cerrar sesión</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main
          className={`mx-auto w-full max-w-[1440px] flex-1 p-3.5 sm:p-5 lg:p-6 ${
            lockViewport ? 'md:flex md:min-h-0 md:flex-col md:overflow-hidden md:py-3.5' : ''
          }`}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
