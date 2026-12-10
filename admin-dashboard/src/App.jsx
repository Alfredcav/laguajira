import { useState, useEffect, useCallback } from 'react';
import Sidebar from './components/layout/Sidebar';
import Topbar from './components/layout/Topbar';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import TpvPage from './pages/TpvPage';
import AnalyticsPage from './pages/AnalyticsPage';
import ProductsPage from './pages/ProductsPage';
import CategoriesPage from './pages/CategoriesPage';
import OrdersPage from './pages/OrdersPage';
import ShiftSalesPage from './pages/ShiftSalesPage';
import InventoryPage from './pages/InventoryPage';
import UsersPage from './pages/UsersPage';
import SettingsPage from './pages/SettingsPage';
import { apiFetch } from './utils/api';

const CART_STORAGE_KEY = 'laguajira_tpv_cart_v1';

const PAGE_TITLES = {
  dashboard: 'Dashboard',
  tpv: 'Caja (TPV)',
  'shift-sales': 'Ventas del Turno',
  analytics: 'Analíticas',
  products: 'Artículos',
  categories: 'Categorías',
  orders: 'Ventas y Tickets',
  inventory: 'Inventario',
  users: 'Usuarios',
  settings: 'Configuración'
};

const ROLE_TABS = {
  Administrador: [
    'dashboard',
    'analytics',
    'products',
    'categories',
    'orders',
    'inventory',
    'users',
    'settings'
  ],
  Almacenero: ['inventory'],
  Cajera: ['tpv', 'shift-sales']
};

function defaultTabForRole(rol) {
  if (rol === 'Almacenero') return 'inventory';
  if (rol === 'Cajera') return 'tpv';
  return 'dashboard';
}

export default function App() {
  const [authState, setAuthState] = useState({
    loading: true,
    needsSetup: false,
    user: null
  });
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [period, setPeriod] = useState('weekly');

  const [config, setConfig] = useState({
    businessName: 'La Guajira',
    subtitle: 'Punto de Venta Local',
    currencySymbol: 'CUP',
    currencyPosition: 'after',
    ticketFormat: 'ticket80',
    allowNegativeStock: false
  });
  const [networkUrls, setNetworkUrls] = useState([]);
  const [paths, setPaths] = useState({});

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [users, setUsers] = useState([]);
  const [sales, setSales] = useState([]);
  const [shiftSales, setShiftSales] = useState([]);
  const [movements, setMovements] = useState([]);
  const [shiftState, setShiftState] = useState({ activeShift: null, history: [] });
  const [cart, setCart] = useState(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [toast, setToast] = useState(null);

  const notify = useCallback((message, isError = false) => {
    setToast({ message, isError });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const persistCart = (nextCart) => {
    setCart(nextCart);
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(nextCart));
    } catch {
      // Ignorar si localStorage no está disponible
    }
  };

  const loadForUser = useCallback(
    async (user) => {
      if (!user) return;
      try {
        const rol = user.rol;
        const [info, prods] = await Promise.all([
          apiFetch('/api/info'),
          apiFetch('/api/products')
        ]);
        setConfig(info.config);
        setNetworkUrls(info.networkUrls || []);
        setPaths(info.paths || {});
        setProducts(prods);
        document.title = `${info.config?.businessName || 'La Guajira'} — TPV Local`;

        if (rol === 'Administrador') {
          const [cats, usersList, salesList, movs, shifts, currentShiftData] = await Promise.all([
            apiFetch('/api/categories'),
            apiFetch('/api/users'),
            apiFetch('/api/sales'),
            apiFetch('/api/inventory/movements'),
            apiFetch('/api/shifts/status'),
            apiFetch('/api/shifts/current-sales')
          ]);
          setCategories(cats);
          setUsers(usersList);
          setSales(salesList);
          setMovements(movs);
          setShiftState(shifts);
          setShiftSales(currentShiftData?.sales || []);
        } else if (rol === 'Almacenero') {
          const movs = await apiFetch('/api/inventory/movements');
          setMovements(movs);
          setCategories([]);
          setUsers([]);
          setSales([]);
          setShiftSales([]);
          setShiftState({ activeShift: null, history: [] });
        } else if (rol === 'Cajera') {
          const [cats, shifts, currentShiftData] = await Promise.all([
            apiFetch('/api/categories'),
            apiFetch('/api/shifts/status'),
            apiFetch('/api/shifts/current-sales')
          ]);
          setCategories(cats);
          setShiftState(shifts);
          setShiftSales(currentShiftData?.sales || []);
          setUsers([]);
          setSales([]);
          setMovements([]);
        }
      } catch (err) {
        notify(`Error al cargar datos: ${err.message}`, true);
      }
    },
    [notify]
  );

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const status = await apiFetch('/api/auth/status');
        if (!mounted) return;
        if (status.authenticated && status.user) {
          if (status.shiftState) {
            setShiftState(status.shiftState);
          }
          const allowed = ROLE_TABS[status.user.rol] || ['tpv'];
          const hashTab = window.location.hash.replace(/^#/, '');
          const initialTab = allowed.includes(hashTab) ? hashTab : defaultTabForRole(status.user.rol);
          setActiveTab(initialTab);
          if (window.location.hash !== `#${initialTab}`) {
            window.history.replaceState(null, '', `#${initialTab}`);
          }
          await loadForUser(status.user);
          if (!mounted) return;
          setAuthState({
            loading: false,
            needsSetup: Boolean(status.needsSetup),
            user: status.user
          });
        } else {
          setAuthState({
            loading: false,
            needsSetup: Boolean(status.needsSetup),
            user: null
          });
        }
      } catch (err) {
        if (!mounted) return;
        setAuthState({ loading: false, needsSetup: false, user: null });
        notify(`Error al verificar sesión: ${err.message}`, true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadForUser, notify]);

  const handleLoginSuccess = async (user, payload = null) => {
    setAuthState((prev) => ({ ...prev, loading: true }));
    if (payload?.shiftState) {
      setShiftState(payload.shiftState);
    }
    const allowed = ROLE_TABS[user.rol] || ['tpv'];
    const hashTab = window.location.hash.replace(/^#/, '');
    const initialTab = allowed.includes(hashTab) ? hashTab : defaultTabForRole(user.rol);
    setActiveTab(initialTab);
    window.history.replaceState(null, '', `#${initialTab}`);
    await loadForUser(user);
    setAuthState({ loading: false, needsSetup: false, user });
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignorar error de red al cerrar sesión
    }
    setAuthState({ loading: false, needsSetup: false, user: null });
    setProducts([]);
    setCategories([]);
    setUsers([]);
    setSales([]);
    setShiftSales([]);
    setMovements([]);
    setShiftState({ activeShift: null, history: [] });
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  const handleRefreshShift = async () => {
    try {
      const [shifts, prods, currentShiftData] = await Promise.all([
        apiFetch('/api/shifts/status'),
        apiFetch('/api/products'),
        apiFetch('/api/shifts/current-sales')
      ]);
      setShiftState(shifts);
      setProducts(prods);
      setShiftSales(currentShiftData?.sales || []);
      return shifts;
    } catch (err) {
      notify(err.message, true);
      return null;
    }
  };

  const handleStartShift = async (payload) => {
    try {
      const res = await apiFetch('/api/shifts/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      setShiftState({ activeShift: res.activeShift, history: res.history || [] });
      setShiftSales([]);
      notify('Turno iniciado correctamente');
      return res.activeShift;
    } catch (err) {
      notify(err.message, true);
      throw err;
    }
  };

  const handleRecountShift = async (payload) => {
    try {
      const res = await apiFetch('/api/shifts/recount', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload || {})
      });
      await loadForUser(authState.user);
      notify(
        res.recountSale
          ? `Reconteo guardado · Venta ${res.recountSale.numeroTicket} generada`
          : 'Reconteo de inventario guardado sin diferencias'
      );
      return res;
    } catch (err) {
      notify(err.message, true);
      throw err;
    }
  };

  const handleEndShift = async (payload) => {
    try {
      const res = await apiFetch('/api/shifts/end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload || {})
      });
      setShiftState({ activeShift: null, history: res.history || [] });
      await loadForUser(authState.user);
      notify(
        res.recountSale
          ? `Turno finalizado · Venta ${res.recountSale.numeroTicket} generada por reconteo`
          : 'Turno finalizado'
      );
      return res;
    } catch (err) {
      notify(err.message, true);
      throw err;
    }
  };

  const handleNavigate = useCallback((tab) => {
    const allowed = ROLE_TABS[authState.user?.rol] || [];
    if (allowed.includes(tab)) {
      setActiveTab(tab);
      const nextHash = `#${tab}`;
      if (window.location.hash !== nextHash) {
        window.history.pushState(null, '', nextHash);
      }
    }
  }, [authState.user]);

  useEffect(() => {
    const user = authState.user;
    if (!user) return undefined;

    const syncFromHistory = () => {
      const allowed = ROLE_TABS[user.rol] || [];
      const hashTab = window.location.hash.replace(/^#/, '');
      if (allowed.includes(hashTab)) {
        setActiveTab(hashTab);
      } else {
        const fallback = defaultTabForRole(user.rol);
        setActiveTab(fallback);
        window.history.replaceState(null, '', `#${fallback}`);
      }
      if (user.rol === 'Cajera' || user.rol === 'Administrador') {
        Promise.all([apiFetch('/api/shifts/status'), apiFetch('/api/shifts/current-sales')])
          .then(([shifts, cur]) => {
            setShiftState(shifts);
            setShiftSales(cur?.sales || []);
          })
          .catch(() => {});
      }
    };

    const syncOnShow = (event) => {
      if (event?.type === 'visibilitychange' && document.visibilityState !== 'visible') return;
      apiFetch('/api/auth/status')
        .then((status) => {
          if (!status.authenticated) {
            setAuthState({ loading: false, needsSetup: Boolean(status.needsSetup), user: null });
            setShiftState({ activeShift: null, history: [] });
            return;
          }
          if (status.shiftState) {
            setShiftState(status.shiftState);
          }
          if (user.rol === 'Cajera' || user.rol === 'Administrador') {
            apiFetch('/api/shifts/current-sales')
              .then((cur) => setShiftSales(cur?.sales || []))
              .catch(() => {});
          }
        })
        .catch(() => {});
    };

    window.addEventListener('popstate', syncFromHistory);
    window.addEventListener('hashchange', syncFromHistory);
    window.addEventListener('pageshow', syncOnShow);
    document.addEventListener('visibilitychange', syncOnShow);
    return () => {
      window.removeEventListener('popstate', syncFromHistory);
      window.removeEventListener('hashchange', syncFromHistory);
      window.removeEventListener('pageshow', syncOnShow);
      document.removeEventListener('visibilitychange', syncOnShow);
    };
  }, [authState.user]);

  // TPV Cart actions
  const handleAddToCart = (product) => {
    const existing = cart.find((i) => i.id === product.id);
    const nextQty = existing ? existing.cantidad + 1 : 1;

    if (product.controlarStock && !config.allowNegativeStock && nextQty > product.stock) {
      notify(
        product.stock <= 0
          ? `"${product.producto}" está agotado. Repón stock en Inventario.`
          : `Solo quedan ${product.stock} ${product.unidad || 'ud.'} disponibles de "${product.producto}".`,
        true
      );
      return;
    }

    if (existing) {
      persistCart(cart.map((i) => (i.id === product.id ? { ...i, cantidad: nextQty } : i)));
    } else {
      persistCart([
        ...cart,
        {
          id: product.id,
          producto: product.producto,
          descripcion: product.descripcion || '',
          precio: Number(product.precio),
          cantidad: 1
        }
      ]);
    }
  };

  const handleUpdateQty = (productId, newQty) => {
    const qty = Math.floor(Number(newQty));
    if (!Number.isFinite(qty) || qty <= 0) {
      persistCart(cart.filter((i) => i.id !== productId));
      return;
    }
    const product = products.find((p) => p.id === productId);
    if (product && product.controlarStock && !config.allowNegativeStock && qty > product.stock) {
      notify(
        `Solo quedan ${product.stock} ${product.unidad || 'ud.'} disponibles de "${product.producto}".`,
        true
      );
      return;
    }
    persistCart(cart.map((i) => (i.id === productId ? { ...i, cantidad: qty } : i)));
  };

  const handleCompleteSale = async (payload) => {
    try {
      const result = await apiFetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      persistCart([]);
      await loadForUser(authState.user);
      notify(`Ticket ${result.sale.numeroTicket} guardado en disco`);
      return result;
    } catch (err) {
      notify(err.message || 'No se pudo guardar la venta', true);
      throw err;
    }
  };

  const handleEditSale = async (saleId, payload) => {
    try {
      const result = await apiFetch(`/api/sales/${encodeURIComponent(saleId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      await loadForUser(authState.user);
      notify(`Venta ${result.sale.numeroTicket} actualizada`);
      return result;
    } catch (err) {
      notify(err.message || 'No se pudo actualizar la venta', true);
      throw err;
    }
  };

  const handleLoadSamples = async () => {
    try {
      await apiFetch('/api/products/sample', { method: 'POST' });
      await loadForUser(authState.user);
      notify('4 artículos de ejemplo cargados');
    } catch (err) {
      notify(err.message, true);
    }
  };

  // Products & Categories
  const handleUploadImage = async (filename, dataUrl) => {
    const res = await apiFetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, dataUrl })
    });
    notify('Imagen guardada en disco');
    return res.url;
  };

  const handleSaveProduct = async (editingId, payload) => {
    try {
      if (editingId) {
        await apiFetch(`/api/products/${encodeURIComponent(editingId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        notify('Artículo actualizado');
      } else {
        await apiFetch('/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        notify('Artículo creado');
      }
      await loadForUser(authState.user);
      return true;
    } catch (err) {
      notify(err.message, true);
      return false;
    }
  };

  const handleDeleteProduct = async (product) => {
    if (!window.confirm(`¿Eliminar el artículo "${product.producto}"?`)) return;
    try {
      await apiFetch(`/api/products/${encodeURIComponent(product.id)}`, { method: 'DELETE' });
      persistCart(cart.filter((i) => i.id !== product.id));
      await loadForUser(authState.user);
      notify('Artículo eliminado');
    } catch (err) {
      notify(err.message, true);
    }
  };

  const handleImportProducts = async (file) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed.products;
      const res = await apiFetch('/api/products/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ products: list })
      });
      await loadForUser(authState.user);
      notify(`Importados ${res.imported} artículos`);
    } catch (err) {
      notify(`Error al importar: ${err.message}`, true);
    }
  };

  const handleCreateCategory = async (nombre) => {
    try {
      const created = await apiFetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre })
      });
      await loadForUser(authState.user);
      notify(`Categoría "${created.nombre}" creada`);
      return created;
    } catch (err) {
      notify(err.message, true);
      return null;
    }
  };

  const handleRenameCategory = async (id, nombre) => {
    try {
      await apiFetch(`/api/categories/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre })
      });
      await loadForUser(authState.user);
      notify('Categoría renombrada');
      return true;
    } catch (err) {
      notify(err.message, true);
      return false;
    }
  };

  const handleDeleteCategory = async (cat) => {
    if (
      !window.confirm(
        `¿Eliminar la categoría "${cat.nombre}"? Los artículos no se borrarán, solo quedarán sin categoría.`
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/api/categories/${encodeURIComponent(cat.id)}`, { method: 'DELETE' });
      await loadForUser(authState.user);
      notify('Categoría eliminada');
    } catch (err) {
      notify(err.message, true);
    }
  };

  // Inventory
  const handleAdjustStock = async (productId, payload) => {
    try {
      await apiFetch(`/api/inventory/${encodeURIComponent(productId)}/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      await loadForUser(authState.user);
      notify('Inventario actualizado');
      return true;
    } catch (err) {
      notify(err.message, true);
      return false;
    }
  };

  // Users
  const handleSaveUser = async (editingId, payload) => {
    try {
      if (editingId) {
        await apiFetch(`/api/users/${encodeURIComponent(editingId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        notify('Usuario actualizado');
      } else {
        await apiFetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        notify('Usuario creado');
      }
      await loadForUser(authState.user);
      return true;
    } catch (err) {
      notify(err.message, true);
      return false;
    }
  };

  const handleDeleteUser = async (user) => {
    if (!window.confirm(`¿Eliminar al usuario "${user.nombre} ${user.apellido}" (@${user.usuario})?`)) {
      return;
    }
    try {
      await apiFetch(`/api/users/${encodeURIComponent(user.id)}`, { method: 'DELETE' });
      await loadForUser(authState.user);
      notify('Usuario eliminado');
    } catch (err) {
      notify(err.message, true);
    }
  };

  // Config
  const handleSaveConfig = async (payload) => {
    try {
      const updated = await apiFetch('/api/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      setConfig(updated);
      document.title = `${updated.businessName || 'La Guajira'} — TPV Local`;
      notify('Configuración guardada');
    } catch (err) {
      notify(err.message, true);
    }
  };

  if (authState.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1221] text-sm font-semibold text-slate-300">
        Cargando La Guajira TPV...
      </div>
    );
  }

  if (!authState.user) {
    return <LoginPage needsSetup={authState.needsSetup} onSuccess={handleLoginSuccess} />;
  }

  const currentUser = authState.user;
  const allowedTabs = ROLE_TABS[currentUser.rol] || ['tpv'];
  const effectiveTab = allowedTabs.includes(activeTab) ? activeTab : defaultTabForRole(currentUser.rol);

  const lowStockCount = products.filter(
    (p) => p.controlarStock && p.stock <= (p.stockMinimo ?? 5)
  ).length;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={effectiveTab}
        onSelectTab={handleNavigate}
        onLogout={handleLogout}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        lowStockCount={lowStockCount}
        shiftSalesCount={shiftSales.length}
        businessName={config?.businessName}
        currentUser={currentUser}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          title={PAGE_TITLES[effectiveTab] || 'La Guajira'}
          onOpenMobile={() => setMobileOpen(true)}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          sales={sales}
          products={products}
          users={users}
          config={config}
          currentUser={currentUser}
          onNavigate={handleNavigate}
          onLogout={handleLogout}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {effectiveTab === 'dashboard' && (
            <DashboardPage
              period={period}
              onPeriodChange={setPeriod}
              sales={sales}
              products={products}
              movements={movements}
              config={config}
              onNavigate={handleNavigate}
            />
          )}
          {effectiveTab === 'tpv' && (
            <TpvPage
              products={products}
              config={config}
              cart={cart}
              onAddToCart={handleAddToCart}
              onUpdateQty={handleUpdateQty}
              onClearCart={() => persistCart([])}
              onCompleteSale={handleCompleteSale}
              onLoadSamples={handleLoadSamples}
              onNavigate={handleNavigate}
              canConfigure={currentUser.rol === 'Administrador'}
              currentUser={currentUser}
              activeShift={shiftState.activeShift}
              onStartShift={handleStartShift}
              onRecountShift={handleRecountShift}
              onEndShift={handleEndShift}
              onRefreshShift={handleRefreshShift}
            />
          )}
          {effectiveTab === 'shift-sales' && (
            <ShiftSalesPage
              activeShift={
                shiftState.activeShift &&
                (currentUser.rol !== 'Cajera' || shiftState.activeShift.userId === currentUser.id)
                  ? shiftState.activeShift
                  : null
              }
              sales={shiftSales}
              config={config}
              currentUser={currentUser}
              onRefresh={handleRefreshShift}
              onGoToTpv={() => handleNavigate('tpv')}
            />
          )}
          {effectiveTab === 'analytics' && (
            <AnalyticsPage
              period={period}
              onPeriodChange={setPeriod}
              sales={sales}
              products={products}
              config={config}
            />
          )}
          {effectiveTab === 'products' && (
            <ProductsPage
              products={products}
              categories={categories}
              config={config}
              onSaveProduct={handleSaveProduct}
              onDeleteProduct={handleDeleteProduct}
              onUploadImage={handleUploadImage}
              onQuickCreateCategory={handleCreateCategory}
              onImportProducts={handleImportProducts}
              onNotify={notify}
            />
          )}
          {effectiveTab === 'categories' && (
            <CategoriesPage
              categories={categories}
              products={products}
              onCreateCategory={handleCreateCategory}
              onRenameCategory={handleRenameCategory}
              onDeleteCategory={handleDeleteCategory}
            />
          )}
          {effectiveTab === 'orders' && (
            <OrdersPage
              sales={sales}
              products={products}
              config={config}
              shiftState={shiftState}
              onEndShift={handleEndShift}
              onEditSale={handleEditSale}
              onRefresh={() => loadForUser(currentUser)}
            />
          )}
          {effectiveTab === 'inventory' && (
            <InventoryPage
              products={products}
              movements={movements}
              config={config}
              onAdjustStock={handleAdjustStock}
              onRefresh={() => loadForUser(currentUser)}
            />
          )}
          {effectiveTab === 'users' && (
            <UsersPage
              users={users}
              onSaveUser={handleSaveUser}
              onDeleteUser={handleDeleteUser}
            />
          )}
          {effectiveTab === 'settings' && (
            <SettingsPage
              config={config}
              networkUrls={networkUrls}
              paths={paths}
              onSaveConfig={handleSaveConfig}
            />
          )}
        </main>
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-xl ${
            toast.isError ? 'bg-rose-600' : 'bg-slate-900'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
