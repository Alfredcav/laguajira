import { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  MonitorSmartphone,
  ClipboardList,
  BarChart3,
  Package,
  FolderKanban,
  Receipt,
  Boxes,
  Users,
  Settings,
  Store,
  LogOut,
  X,
  BellRing,
  ChevronDown,
  ChefHat,
  Layers,
  UtensilsCrossed,
  Flame,
  Wine
} from 'lucide-react';
import BilliardRentalPanel from '../tpv/BilliardRentalPanel';

const ALL_NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['Administrador'] },
  { id: 'analytics', label: 'Analíticas', icon: BarChart3, roles: ['Administrador'] },
  { id: 'shift-requests', label: 'Solicitudes', icon: BellRing, roles: ['Administrador'] },
  { id: 'orders', label: 'Ventas y Tickets', icon: Receipt, roles: ['Administrador'] },
  {
    id: 'inventory',
    label: 'Inventario',
    icon: Boxes,
    roles: ['Administrador', 'Almacenero'],
    children: [
      { id: 'categories', label: 'Categorías', icon: FolderKanban, roles: ['Administrador'] },
      { id: 'products', label: 'Artículos', icon: Package, roles: ['Administrador'] }
    ]
  },
  {
    id: 'elaboration',
    label: 'Elaboración',
    icon: ChefHat,
    roles: ['Administrador', 'Almacenero'],
    children: [
      { id: 'elaboration-inventory', label: 'Inv. Elaboración', icon: Boxes, roles: ['Administrador', 'Almacenero'] },
      { id: 'elaboration-products', label: 'Productos y Recetas', icon: Layers, roles: ['Administrador'] },
      { id: 'elaboration-recipe-categories', label: 'Cat. Recetas', icon: FolderKanban, roles: ['Administrador'] }
    ]
  },
  { id: 'restaurant-tables', label: 'Restaurante', icon: UtensilsCrossed, roles: ['Administrador', 'Cajera', 'Camarero'] },
  { id: 'kds', label: 'Cocina (KDS)', icon: Flame, roles: ['Administrador', 'Camarero', 'Cocinero'] },
  { id: 'kds-bar', label: 'Bar (KDS)', icon: Wine, roles: ['Administrador', 'Camarero', 'Bartender'] },
  { id: 'users', label: 'Usuarios', icon: Users, roles: ['Administrador'] },
  { id: 'settings', label: 'Configuración', icon: Settings, roles: ['Administrador'] },
  { id: 'tpv', label: 'Caja (TPV)', icon: MonitorSmartphone, roles: ['Cajera'] },
  { id: 'shift-sales', label: 'Ventas del Turno', icon: ClipboardList, roles: ['Cajera'] }
];

export default function Sidebar({
  activeTab,
  onSelectTab,
  onLogout,
  mobileOpen,
  onCloseMobile,
  lowStockCount = 0,
  shiftSalesCount = 0,
  pendingShiftRequestsCount = 0,
  openTablesCount = 0,
  pendingBillRequestsCount = 0,
  pendingKdsCount = 0,
  pendingBarKdsCount = 0,
  businessName = 'La Guajira',
  currentUser,
  config,
  hasActiveCashierShift = false,
  onAddBilliardToCart,
  onCompleteBilliardSale
}) {
  const rol = currentUser?.rol || 'Cajera';
  const navItems = ALL_NAV_ITEMS.filter((item) => item.roles.includes(rol)).map((item) => ({
    ...item,
    children: Array.isArray(item.children)
      ? item.children.filter((child) => child.roles.includes(rol))
      : []
  }));

  const [openMenus, setOpenMenus] = useState(() => ({
    inventory: ['inventory', 'categories', 'products'].includes(activeTab),
    elaboration: [
      'elaboration',
      'elaboration-inventory',
      'elaboration-products',
      'elaboration-recipe-categories'
    ].includes(activeTab)
  }));

  useEffect(() => {
    if (['inventory', 'categories', 'products'].includes(activeTab)) {
      setOpenMenus((prev) => (prev.inventory ? prev : { ...prev, inventory: true }));
    }
    if (
      [
        'elaboration',
        'elaboration-inventory',
        'elaboration-products',
        'elaboration-recipe-categories'
      ].includes(activeTab)
    ) {
      setOpenMenus((prev) => (prev.elaboration ? prev : { ...prev, elaboration: true }));
    }
  }, [activeTab]);

  const handleNav = (id) => {
    onSelectTab(id);
    onCloseMobile();
  };

  const toggleSubmenu = (id) => {
    setOpenMenus((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col bg-[#0B1221] text-slate-300 transition-transform duration-300 ease-out lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand */}
        <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-blue-600 text-white shadow-lg shadow-violet-600/30">
              <Store className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="block truncate text-sm font-bold tracking-tight text-white">
                {businessName || 'La Guajira'}
              </span>
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Red Local · Offline
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            aria-label="Cerrar menú"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Navegación principal">
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {rol === 'Administrador' ? 'Acceso Total' : rol}
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const hasChildren = item.children.length > 0;
            const active = activeTab === item.id;
            const hasActiveChild = hasChildren && item.children.some((c) => c.id === activeTab);
            const isOpen = Boolean(openMenus[item.id]);

            return (
              <div key={item.id} className="space-y-1">
                <div
                  className={`group flex w-full items-center justify-between rounded-xl transition-all duration-150 ${
                    active
                      ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white shadow-md shadow-violet-600/25'
                      : hasActiveChild
                        ? 'bg-slate-800/80 text-white'
                        : 'text-slate-400 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (hasChildren) {
                        setOpenMenus((prev) => ({ ...prev, [item.id]: true }));
                      }
                      handleNav(item.id);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 px-3.5 py-2.5 text-left text-sm font-medium"
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                        active || hasActiveChild
                          ? 'text-white'
                          : 'text-slate-400 group-hover:text-violet-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>

                  <div className="flex shrink-0 items-center gap-1 pr-2">
                    {item.id === 'shift-requests' && pendingShiftRequestsCount > 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          active ? 'bg-white/20 text-white' : 'bg-rose-500 text-white'
                        }`}
                      >
                        {pendingShiftRequestsCount}
                      </span>
                    )}
                    {item.id === 'inventory' && lowStockCount > 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          active ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {lowStockCount}
                      </span>
                    )}
                    {item.id === 'shift-sales' && shiftSalesCount > 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          active ? 'bg-white/20 text-white' : 'bg-violet-500/20 text-violet-300'
                        }`}
                      >
                        {shiftSalesCount}
                      </span>
                    )}
                    {item.id === 'restaurant-tables' && (pendingBillRequestsCount > 0 || openTablesCount > 0) && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          active
                            ? 'bg-white/20 text-white'
                            : pendingBillRequestsCount > 0
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-blue-500/25 text-blue-200'
                        }`}
                      >
                        {pendingBillRequestsCount > 0 ? pendingBillRequestsCount : openTablesCount}
                      </span>
                    )}
                    {item.id === 'kds' && pendingKdsCount > 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          active ? 'bg-white/20 text-white' : 'bg-amber-500 text-slate-950'
                        }`}
                      >
                        {pendingKdsCount}
                      </span>
                    )}
                    {item.id === 'kds-bar' && pendingBarKdsCount > 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          active ? 'bg-white/20 text-white' : 'bg-fuchsia-500 text-white'
                        }`}
                      >
                        {pendingBarKdsCount}
                      </span>
                    )}
                    {hasChildren && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSubmenu(item.id);
                        }}
                        aria-label={isOpen ? `Contraer ${item.label}` : `Desplegar ${item.label}`}
                        aria-expanded={isOpen}
                        className={`rounded-lg p-1.5 transition ${
                          active
                            ? 'text-white/90 hover:bg-white/15'
                            : 'text-slate-400 hover:bg-slate-700/70 hover:text-white'
                        }`}
                      >
                        <ChevronDown
                          className={`h-4 w-4 transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    )}
                  </div>
                </div>

                {hasChildren && isOpen && (
                  <div className="ml-5 space-y-1 border-l border-slate-800 pl-3">
                    {item.children.map((child) => {
                      const ChildIcon = child.icon;
                      const childActive = activeTab === child.id;
                      return (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => handleNav(child.id)}
                          className={`group flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-all duration-150 ${
                            childActive
                              ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white shadow-sm shadow-violet-600/20'
                              : 'text-slate-400 hover:bg-slate-800/70 hover:text-white'
                          }`}
                        >
                          <ChildIcon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              childActive
                                ? 'text-white'
                                : 'text-slate-400 group-hover:text-violet-400'
                            }`}
                          />
                          <span className="truncate">{child.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {rol === 'Cajera' && hasActiveCashierShift && (onCompleteBilliardSale || onAddBilliardToCart) && (
          <div className="px-3 pb-3">
            <BilliardRentalPanel
              variant="sidebar"
              config={config}
              onCompleteSale={onCompleteBilliardSale}
              onAddToCart={onAddBilliardToCart}
              onActionComplete={onCloseMobile}
            />
          </div>
        )}

        {/* User info & Logout */}
        <div className="border-t border-slate-800/80 p-3 space-y-2">
          {currentUser && (
            <div className="rounded-xl bg-slate-900/90 px-3 py-2 text-xs">
              <p className="truncate font-semibold text-white">
                {currentUser.nombre} {currentUser.apellido}
              </p>
              <p className="text-[11px] text-slate-400">
                @{currentUser.usuario} · {currentUser.rol}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onLogout();
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-400"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </button>
        </div>
      </aside>
    </>
  );
}
