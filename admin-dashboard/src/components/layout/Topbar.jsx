import { useState, useRef, useEffect } from 'react';
import {
  Search,
  Bell,
  Menu,
  ChevronDown,
  Settings,
  Receipt,
  Package,
  AlertTriangle,
  Users,
  LogOut,
  BellRing,
  ClipboardCheck,
  StopCircle,
  Hourglass
} from 'lucide-react';
import ShiftElapsedClock from '../ui/ShiftElapsedClock';
import { formatMoney, initialsOf } from '../../utils/format';

export default function Topbar({
  title,
  isTpvView = false,
  activeShift = null,
  hasPendingCloseRequest = false,
  onOpenRecount,
  onOpenEndShift,
  onOpenMobile,
  searchQuery,
  onSearchChange,
  sales,
  products,
  users = [],
  pendingShiftRequests = [],
  pendingCloseRequests = [],
  config,
  currentUser,
  onNavigate,
  onLogout
}) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);

  const notifRef = useRef(null);
  const accountRef = useRef(null);
  const searchRef = useRef(null);

  const isAdmin = currentUser?.rol === 'Administrador';
  const canSeeInventory = currentUser?.rol === 'Administrador' || currentUser?.rol === 'Almacenero';

  useEffect(() => {
    const handleOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
      if (accountRef.current && !accountRef.current.contains(e.target)) setAccountOpen(false);
      if (searchRef.current && !searchRef.current.contains(e.target)) setSearchFocused(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const lowStockProducts = canSeeInventory
    ? products.filter((p) => p.controlarStock && p.stock <= (p.stockMinimo ?? 5))
    : [];
  const adminPendingRequests = isAdmin && Array.isArray(pendingShiftRequests) ? pendingShiftRequests : [];
  const adminPendingCloseRequests =
    isAdmin && Array.isArray(pendingCloseRequests) ? pendingCloseRequests : [];
  const totalPendingSolicitudes = adminPendingRequests.length + adminPendingCloseRequests.length;
  const totalNotifCount = lowStockProducts.length + totalPendingSolicitudes;

  const q = searchQuery.trim().toLowerCase();
  const quickResults = q
    ? [
        ...products
          .filter(
            (p) =>
              p.producto.toLowerCase().includes(q) ||
              (p.categoria || '').toLowerCase().includes(q)
          )
          .slice(0, 4)
          .map((p) => ({
            id: p.id,
            label: p.producto,
            meta: formatMoney(p.precio, config),
            tab: isAdmin ? 'products' : currentUser?.rol === 'Almacenero' ? 'inventory' : 'tpv',
            icon: Package
          })),
        ...(isAdmin
          ? [
              ...sales
                .filter(
                  (s) =>
                    s.numeroTicket.toLowerCase().includes(q) ||
                    s.items.some((i) => i.producto.toLowerCase().includes(q))
                )
                .slice(0, 3)
                .map((s) => ({
                  id: s.id,
                  label: `Ticket ${s.numeroTicket}`,
                  meta: formatMoney(s.total, config),
                  tab: 'orders',
                  icon: Receipt
                })),
              ...users
                .filter(
                  (u) =>
                    u.nombre.toLowerCase().includes(q) ||
                    u.apellido.toLowerCase().includes(q) ||
                    u.usuario.toLowerCase().includes(q) ||
                    u.correo.toLowerCase().includes(q)
                )
                .slice(0, 3)
                .map((u) => ({
                  id: u.id,
                  label: `${u.nombre} ${u.apellido} (@${u.usuario})`,
                  meta: u.rol,
                  tab: 'users',
                  icon: Users
                }))
            ]
          : [])
      ]
    : [];

  const isCashier = currentUser?.rol === 'Cajera';
  const showTpvShiftBar =
    isTpvView &&
    Boolean(activeShift) &&
    (!isCashier || activeShift.userId === currentUser?.id);

  return (
    <header
      className={`sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6 ${
        showTpvShiftBar ? 'min-h-16 flex-wrap py-2' : 'h-16 gap-4'
      }`}
    >
      {/* Left: mobile button + (TPV active shift info OR page title) */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onOpenMobile}
          className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-100 lg:hidden"
          aria-label="Abrir menú"
        >
          <Menu className="h-5 w-5" />
        </button>

        {isTpvView ? (
          showTpvShiftBar ? (
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-1 font-bold text-white">
                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                  Turno activo
                </span>
                <ShiftElapsedClock startedAt={activeShift.fechaInicio} />
                <span className="font-semibold text-slate-700">
                  I/C: {formatMoney(activeShift.fondoInicial || 0, config)}
                </span>
                <span className="font-semibold text-slate-700">
                  V/T: {activeShift.ventasCount || 0} (
                  {formatMoney(activeShift.totalVendido || 0, config)})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenRecount?.()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-violet-300 bg-violet-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-violet-700"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  Reconteo de inventario
                </button>

                {hasPendingCloseRequest ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900">
                    <Hourglass className="h-3.5 w-3.5 text-amber-700" />
                    Cierre pendiente de aprobación
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenEndShift?.()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700"
                  >
                    <StopCircle className="h-3.5 w-3.5" />
                    Finalizar turno
                  </button>
                )}
              </div>
            </div>
          ) : null
        ) : (
          <h1 className="text-base font-bold text-slate-900 sm:text-lg">{title}</h1>
        )}
      </div>

      {/* Center: Global Search (hidden in Caja TPV) */}
      {!isTpvView && (
      <div ref={searchRef} className="relative hidden max-w-md flex-1 md:block">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={searchQuery}
          onFocus={() => setSearchFocused(true)}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={isAdmin ? 'Buscar artículos, tickets o usuarios...' : 'Buscar artículos...'}
          className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-2 pl-10 pr-4 text-sm text-slate-800 placeholder-slate-400 transition focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20"
        />

        {searchFocused && q && (
          <div className="absolute left-0 right-0 top-full mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
            {quickResults.length === 0 ? (
              <div className="px-4 py-4 text-center text-sm text-slate-500">
                Sin resultados para &ldquo;{searchQuery}&rdquo;
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {quickResults.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={`${item.tab}-${item.id}`}
                      type="button"
                      onClick={() => {
                        onNavigate(item.tab);
                        setSearchFocused(false);
                      }}
                      className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm transition hover:bg-slate-50"
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="h-4 w-4 shrink-0 text-violet-600" />
                        <span className="truncate font-medium text-slate-800">{item.label}</span>
                      </span>
                      <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                        {item.meta}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* Right: Notifications + Profile */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Notifications (Admin & Almacenero) */}
        {canSeeInventory && (
          <div ref={notifRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((v) => !v);
                setAccountOpen(false);
              }}
              className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
              aria-label="Alertas de inventario"
            >
              <Bell className="h-5 w-5" />
              {totalNotifCount > 0 && (
                <span
                  className={`absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
                    totalPendingSolicitudes > 0 ? 'bg-rose-600' : 'bg-amber-500'
                  }`}
                >
                  {totalNotifCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
                <div className="border-b border-slate-100 px-4 py-3">
                  <span className="text-sm font-semibold text-slate-900">
                    {isAdmin ? 'Notificaciones y Solicitudes' : 'Alertas de Inventario'}
                  </span>
                </div>
                <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                  {totalNotifCount === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-slate-500">
                      Sin solicitudes ni alertas pendientes.
                    </p>
                  ) : (
                    <>
                      {adminPendingCloseRequests.map((req) => (
                        <button
                          key={`close-${req.id}`}
                          type="button"
                          onClick={() => {
                            onNavigate('shift-requests');
                            setNotifOpen(false);
                          }}
                          className="flex w-full items-start gap-3 bg-violet-50/60 px-4 py-3 text-left transition hover:bg-violet-50"
                        >
                          <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              Cierre de turno · Cuadre de caja
                            </p>
                            <p className="truncate text-xs text-slate-600">
                              {req.nombreCompleto} · {formatMoney(req.dineroContado, config)}
                            </p>
                          </div>
                        </button>
                      ))}
                      {adminPendingRequests.map((req) => (
                        <button
                          key={req.id}
                          type="button"
                          onClick={() => {
                            onNavigate('shift-requests');
                            setNotifOpen(false);
                          }}
                          className="flex w-full items-start gap-3 bg-amber-50/50 px-4 py-3 text-left transition hover:bg-amber-50"
                        >
                          <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              Solicitud de inicio de turno
                            </p>
                            <p className="truncate text-xs text-slate-600">
                              {req.nombreCompleto} (@{req.usuario}) espera aprobación
                            </p>
                          </div>
                        </button>
                      ))}
                      {lowStockProducts.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            onNavigate('inventory');
                            setNotifOpen(false);
                          }}
                          className="flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50"
                        >
                          <AlertTriangle
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              p.stock <= 0 ? 'text-rose-500' : 'text-amber-500'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-800">{p.producto}</p>
                            <p className="text-xs text-slate-500">
                              {p.stock <= 0
                                ? 'Agotado (0 disponibles)'
                                : `Stock bajo: ${p.stock} ${p.unidad || 'ud.'}`}
                            </p>
                          </div>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Account / User menu */}
        <div ref={accountRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setAccountOpen((v) => !v);
              setNotifOpen(false);
            }}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1.5 pl-2 pr-3 transition hover:bg-slate-50"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-blue-600 text-xs font-bold text-white">
              {initialsOf(currentUser ? `${currentUser.nombre} ${currentUser.apellido}` : 'LG')}
            </div>
            <div className="hidden text-left sm:block">
              <p className="max-w-[130px] truncate text-xs font-semibold leading-tight text-slate-800">
                {currentUser ? `${currentUser.nombre} ${currentUser.apellido}` : 'Usuario'}
              </p>
              <p className="text-[11px] leading-tight text-slate-400">
                {currentUser?.rol || ''}
              </p>
            </div>
            <ChevronDown className="h-4 w-4 text-slate-400" />
          </button>

          {accountOpen && (
            <div className="absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1.5 shadow-xl">
              <div className="border-b border-slate-100 px-4 py-2.5">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {currentUser ? `${currentUser.nombre} ${currentUser.apellido}` : ''}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {currentUser?.correo || ''} · {currentUser?.rol || ''}
                </p>
              </div>
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('orders');
                      setAccountOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
                  >
                    <Receipt className="h-4 w-4 text-slate-400" />
                    Ventas y Tickets PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('settings');
                      setAccountOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
                  >
                    <Settings className="h-4 w-4 text-slate-400" />
                    Configuración del TPV
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setAccountOpen(false);
                  onLogout();
                }}
                className="flex w-full items-center gap-2.5 px-4 py-2 text-sm font-medium text-rose-600 transition hover:bg-rose-50"
              >
                <LogOut className="h-4 w-4" />
                Cerrar sesión
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
