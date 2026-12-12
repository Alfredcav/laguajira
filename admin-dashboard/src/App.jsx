import { useState, useEffect, useCallback, useRef } from 'react';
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
import ShiftRequestsPage from './pages/ShiftRequestsPage';
import InventoryPage from './pages/InventoryPage';
import UsersPage from './pages/UsersPage';
import SettingsPage from './pages/SettingsPage';
import { apiFetch } from './utils/api';

const CART_STORAGE_KEY = 'laguajira_tpv_cart_v1';

const PAGE_TITLES = {
  dashboard: 'Dashboard',
  'shift-requests': 'Solicitudes de Turno',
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
    'shift-requests',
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
  const [shiftState, setShiftState] = useState({
    activeShift: null,
    history: [],
    requests: [],
    pendingRequests: [],
    activeRequest: null,
    latestRequest: null,
    closeRequests: [],
    pendingCloseRequests: [],
    activeCloseRequest: null,
    latestCloseRequest: null
  });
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

  const eventSourceRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const syncDebounceTimerRef = useRef(null);
  const pendingSyncEventsRef = useRef(new Set());
  const hadSseErrorRef = useRef(false);
  const activeUserRef = useRef(null);
  const seenPendingRequestIdsRef = useRef(null);
  const seenPendingCloseIdsRef = useRef(null);
  activeUserRef.current = authState.user;

  const closeEventStream = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (syncDebounceTimerRef.current) {
      clearTimeout(syncDebounceTimerRef.current);
      syncDebounceTimerRef.current = null;
    }
    pendingSyncEventsRef.current.clear();
    hadSseErrorRef.current = false;
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
  }, []);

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
          seenPendingRequestIdsRef.current = new Set(
            (shifts?.pendingRequests || []).map((r) => r.id)
          );
          seenPendingCloseIdsRef.current = new Set(
            (shifts?.pendingCloseRequests || []).map((r) => r.id)
          );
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
          seenPendingRequestIdsRef.current = new Set(
            (shifts?.pendingRequests || []).map((r) => r.id)
          );
          seenPendingCloseIdsRef.current = new Set(
            (shifts?.pendingCloseRequests || []).map((r) => r.id)
          );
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

  const refreshByEvents = useCallback(async (eventSet, user) => {
    if (!user || !eventSet || eventSet.size === 0) return;
    const rol = user.rol;
    const hasProducts = eventSet.has('products:changed');
    const hasCategories = eventSet.has('categories:changed');
    const hasSales = eventSet.has('sales:changed');
    const hasInventory = eventSet.has('inventory:changed');
    const hasShift = eventSet.has('shift:changed');

    const tasks = [];
    if (hasProducts || hasInventory || (rol === 'Administrador' && hasCategories) || (rol === 'Cajera' && hasShift)) {
      tasks.push(
        apiFetch('/api/products').then((prods) => {
          setProducts(prods);
        })
      );
    }
    if (hasCategories && (rol === 'Administrador' || rol === 'Cajera')) {
      tasks.push(
        apiFetch('/api/categories').then((cats) => {
          setCategories(cats);
        })
      );
    }
    if (hasInventory && (rol === 'Administrador' || rol === 'Almacenero')) {
      tasks.push(
        apiFetch('/api/inventory/movements').then((movs) => {
          setMovements(movs);
        })
      );
    }
    if (hasSales && rol === 'Administrador') {
      tasks.push(
        apiFetch('/api/sales').then((salesList) => {
          setSales(salesList);
        })
      );
    }
    if (hasShift && (rol === 'Administrador' || rol === 'Cajera')) {
      tasks.push(
        apiFetch('/api/shifts/status').then((shifts) => {
          if (rol === 'Administrador') {
            const nextPending = Array.isArray(shifts?.pendingRequests) ? shifts.pendingRequests : [];
            const prevSeen = seenPendingRequestIdsRef.current;
            if (prevSeen instanceof Set) {
              const newlyArrived = nextPending.filter((r) => !prevSeen.has(r.id));
              if (newlyArrived.length > 0) {
                const first = newlyArrived[0];
                if (newlyArrived.length === 1 && first.rechazoCajera) {
                  notify(
                    `${first.nombreCompleto} rechazó el inventario asignado`,
                    true
                  );
                } else {
                  notify(
                    newlyArrived.length === 1
                      ? `Nueva solicitud de inicio de turno de ${first.nombreCompleto}`
                      : `${newlyArrived.length} nuevas solicitudes de inicio de turno`
                  );
                }
              }
            }
            seenPendingRequestIdsRef.current = new Set(nextPending.map((r) => r.id));

            const nextClosePending = Array.isArray(shifts?.pendingCloseRequests)
              ? shifts.pendingCloseRequests
              : [];
            const prevSeenClose = seenPendingCloseIdsRef.current;
            if (prevSeenClose instanceof Set) {
              const newlyClose = nextClosePending.filter((r) => !prevSeenClose.has(r.id));
              if (newlyClose.length > 0) {
                notify(
                  newlyClose.length === 1
                    ? `Nueva solicitud de cierre de turno de ${newlyClose[0].nombreCompleto}`
                    : `${newlyClose.length} nuevas solicitudes de cierre de turno`
                );
              }
            }
            seenPendingCloseIdsRef.current = new Set(nextClosePending.map((r) => r.id));
          }
          setShiftState(shifts);
        })
      );
    }
    if ((hasShift || hasSales) && (rol === 'Administrador' || rol === 'Cajera')) {
      tasks.push(
        apiFetch('/api/shifts/current-sales').then((currentShiftData) => {
          setShiftSales(currentShiftData?.sales || []);
        })
      );
    }

    if (tasks.length === 0) return;
    await Promise.all(tasks);
  }, [notify]);

  const authUserId = authState.user?.id || null;
  const authUserRol = authState.user?.rol || null;

  useEffect(() => {
    if (!authUserId || typeof window === 'undefined' || typeof window.EventSource !== 'function') {
      closeEventStream();
      return undefined;
    }

    let disposed = false;

    const scheduleSync = (eventName) => {
      pendingSyncEventsRef.current.add(eventName);
      if (syncDebounceTimerRef.current) {
        clearTimeout(syncDebounceTimerRef.current);
      }
      syncDebounceTimerRef.current = setTimeout(() => {
        syncDebounceTimerRef.current = null;
        const batch = new Set(pendingSyncEventsRef.current);
        pendingSyncEventsRef.current.clear();
        const user = activeUserRef.current;
        if (!disposed && user && batch.size > 0) {
          refreshByEvents(batch, user).catch(() => {});
        }
      }, 100);
    };

    const connect = () => {
      if (disposed || !activeUserRef.current) return;
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      const es = new window.EventSource('/api/events', { withCredentials: true });
      eventSourceRef.current = es;

      es.addEventListener('open', () => {
        if (disposed) return;
        if (hadSseErrorRef.current) {
          hadSseErrorRef.current = false;
          const user = activeUserRef.current;
          if (user) {
            loadForUser(user).catch(() => {});
          }
        }
      });

      const eventNames = [
        'products:changed',
        'sales:changed',
        'inventory:changed',
        'shift:changed',
        'categories:changed'
      ];
      for (const evt of eventNames) {
        es.addEventListener(evt, () => {
          scheduleSync(evt);
        });
      }

      es.onerror = () => {
        if (disposed) return;
        hadSseErrorRef.current = true;
        if (es.readyState === window.EventSource.CLOSED) {
          if (eventSourceRef.current === es) {
            eventSourceRef.current.close();
            eventSourceRef.current = null;
          }
          if (!reconnectTimerRef.current && activeUserRef.current) {
            reconnectTimerRef.current = setTimeout(() => {
              reconnectTimerRef.current = null;
              connect();
            }, 3000);
          }
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      closeEventStream();
    };
  }, [authUserId, authUserRol, closeEventStream, loadForUser, refreshByEvents]);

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
    closeEventStream();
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
      setShiftState({
        activeShift: res.activeShift,
        history: res.history || [],
        requests: res.requests || [],
        pendingRequests: res.pendingRequests || [],
        activeRequest: res.activeRequest || null,
        latestRequest: res.latestRequest || null,
        closeRequests: res.closeRequests || [],
        pendingCloseRequests: res.pendingCloseRequests || [],
        activeCloseRequest: res.activeCloseRequest || null,
        latestCloseRequest: res.latestCloseRequest || null
      });
      setShiftSales([]);
      notify('Turno iniciado correctamente');
      return res.activeShift;
    } catch (err) {
      notify(err.message, true);
      throw err;
    }
  };

  const handleCreateShiftRequest = async (payload = {}) => {
    try {
      const res = await apiFetch('/api/shifts/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      setShiftState({
        activeShift: res.activeShift || null,
        history: res.history || [],
        requests: res.requests || [],
        pendingRequests: res.pendingRequests || [],
        activeRequest: res.activeRequest || null,
        latestRequest: res.latestRequest || null,
        closeRequests: res.closeRequests || [],
        pendingCloseRequests: res.pendingCloseRequests || [],
        activeCloseRequest: res.activeCloseRequest || null,
        latestCloseRequest: res.latestCloseRequest || null
      });
      notify(
        res.created === false
          ? 'Ya tienes una solicitud de inicio de turno activa'
          : 'Solicitud de inicio de turno enviada al Administrador'
      );
      return res;
    } catch (err) {
      notify(err.message, true);
      throw err;
    }
  };

  const handleAssignShiftInventory = async (requestId, payload = {}) => {
    try {
      const res = await apiFetch(
        `/api/shifts/requests/${encodeURIComponent(requestId)}/assign-inventory`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }
      );
      setShiftState({
        activeShift: res.activeShift || null,
        history: res.history || [],
        requests: res.requests || [],
        pendingRequests: res.pendingRequests || [],
        activeRequest: res.activeRequest || null,
        latestRequest: res.latestRequest || null,
        closeRequests: res.closeRequests || [],
        pendingCloseRequests: res.pendingCloseRequests || [],
        activeCloseRequest: res.activeCloseRequest || null,
        latestCloseRequest: res.latestCloseRequest || null
      });
      seenPendingRequestIdsRef.current = new Set((res.pendingRequests || []).map((r) => r.id));
      notify(`Inventario asignado a ${res.request?.nombreCompleto || 'la cajera'}`);
      return res;
    } catch (err) {
      notify(err.message, true);
      throw err;
    }
  };

  const handleAcceptAssignedInventory = async (requestId) => {
    try {
      const res = await apiFetch(
        `/api/shifts/requests/${encodeURIComponent(requestId)}/accept`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        }
      );
      setShiftState({
        activeShift: res.activeShift || null,
        history: res.history || [],
        requests: res.requests || [],
        pendingRequests: res.pendingRequests || [],
        activeRequest: res.activeRequest || null,
        latestRequest: res.latestRequest || null,
        closeRequests: res.closeRequests || [],
        pendingCloseRequests: res.pendingCloseRequests || [],
        activeCloseRequest: res.activeCloseRequest || null,
        latestCloseRequest: res.latestCloseRequest || null
      });
      setShiftSales([]);
      if (res.stockAdjusted) {
        await loadForUser(authState.user);
      }
      notify('Inventario aceptado · Turno iniciado correctamente');
      return res;
    } catch (err) {
      notify(err.message, true);
      throw err;
    }
  };

  const handleRejectAssignedInventory = async (requestId, payload = {}) => {
    try {
      const res = await apiFetch(
        `/api/shifts/requests/${encodeURIComponent(requestId)}/reject-inventory`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }
      );
      setShiftState({
        activeShift: res.activeShift || null,
        history: res.history || [],
        requests: res.requests || [],
        pendingRequests: res.pendingRequests || [],
        activeRequest: res.activeRequest || null,
        latestRequest: res.latestRequest || null,
        closeRequests: res.closeRequests || [],
        pendingCloseRequests: res.pendingCloseRequests || [],
        activeCloseRequest: res.activeCloseRequest || null,
        latestCloseRequest: res.latestCloseRequest || null
      });
      notify('Inventario rechazado · Se notificó al Administrador');
      return res;
    } catch (err) {
      notify(err.message, true);
      throw err;
    }
  };

  const handleRejectShiftRequest = async (requestId, payload = {}) => {
    try {
      const res = await apiFetch(`/api/shifts/requests/${encodeURIComponent(requestId)}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      setShiftState({
        activeShift: res.activeShift || null,
        history: res.history || [],
        requests: res.requests || [],
        pendingRequests: res.pendingRequests || [],
        activeRequest: res.activeRequest || null,
        latestRequest: res.latestRequest || null,
        closeRequests: res.closeRequests || [],
        pendingCloseRequests: res.pendingCloseRequests || [],
        activeCloseRequest: res.activeCloseRequest || null,
        latestCloseRequest: res.latestCloseRequest || null
      });
      seenPendingRequestIdsRef.current = new Set((res.pendingRequests || []).map((r) => r.id));
      notify('Solicitud rechazada');
      return res;
    } catch (err) {
      notify(err.message, true);
      throw err;
    }
  };

  const handleCancelShiftRequest = async (requestId) => {
    try {
      const res = await apiFetch(`/api/shifts/requests/${encodeURIComponent(requestId)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      setShiftState({
        activeShift: res.activeShift || null,
        history: res.history || [],
        requests: res.requests || [],
        pendingRequests: res.pendingRequests || [],
        activeRequest: res.activeRequest || null,
        latestRequest: res.latestRequest || null,
        closeRequests: res.closeRequests || [],
        pendingCloseRequests: res.pendingCloseRequests || [],
        activeCloseRequest: res.activeCloseRequest || null,
        latestCloseRequest: res.latestCloseRequest || null
      });
      notify('Solicitud de inicio de turno cancelada');
      return res;
    } catch (err) {
      notify(err.message, true);
      throw err;
    }
  };

  const applyShiftStateResponse = (res) => {
    setShiftState({
      activeShift: res.activeShift || null,
      history: res.history || [],
      requests: res.requests || [],
      pendingRequests: res.pendingRequests || [],
      activeRequest: res.activeRequest || null,
      latestRequest: res.latestRequest || null,
      closeRequests: res.closeRequests || [],
      pendingCloseRequests: res.pendingCloseRequests || [],
      activeCloseRequest: res.activeCloseRequest || null,
      latestCloseRequest: res.latestCloseRequest || null
    });
  };

  const handleCreateShiftCloseRequest = async (payload = {}) => {
    try {
      const res = await apiFetch('/api/shifts/close-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      applyShiftStateResponse(res);
      notify('Solicitud de cierre enviada al Administrador con el cuadre de caja');
      return res;
    } catch (err) {
      notify(err.message, true);
      throw err;
    }
  };

  const handleApproveShiftCloseRequest = async (requestId, payload = {}) => {
    try {
      const res = await apiFetch(
        `/api/shifts/close-requests/${encodeURIComponent(requestId)}/approve`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }
      );
      applyShiftStateResponse(res);
      seenPendingCloseIdsRef.current = new Set(
        (res.pendingCloseRequests || []).map((r) => r.id)
      );
      await loadForUser(authState.user);
      notify(`Cierre de turno aprobado para ${res.closeRequest?.nombreCompleto || 'la cajera'}`);
      return res;
    } catch (err) {
      notify(err.message, true);
      throw err;
    }
  };

  const handleRejectShiftCloseRequest = async (requestId, payload = {}) => {
    try {
      const res = await apiFetch(
        `/api/shifts/close-requests/${encodeURIComponent(requestId)}/reject`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }
      );
      applyShiftStateResponse(res);
      seenPendingCloseIdsRef.current = new Set(
        (res.pendingCloseRequests || []).map((r) => r.id)
      );
      notify('Solicitud de cierre rechazada');
      return res;
    } catch (err) {
      notify(err.message, true);
      throw err;
    }
  };

  const handleCancelShiftCloseRequest = async (requestId) => {
    try {
      const res = await apiFetch(
        `/api/shifts/close-requests/${encodeURIComponent(requestId)}/cancel`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        }
      );
      applyShiftStateResponse(res);
      notify('Solicitud de cierre cancelada');
      return res;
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
      setShiftState({
        activeShift: null,
        history: res.history || [],
        requests: res.requests || [],
        pendingRequests: res.pendingRequests || [],
        activeRequest: res.activeRequest || null,
        latestRequest: res.latestRequest || null,
        closeRequests: res.closeRequests || [],
        pendingCloseRequests: res.pendingCloseRequests || [],
        activeCloseRequest: res.activeCloseRequest || null,
        latestCloseRequest: res.latestCloseRequest || null
      });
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
      return { ok: true };
    } catch (err) {
      if (err.status === 409) {
        const currentProduct = err.data?.currentProduct || null;
        if (currentProduct) {
          setProducts((prev) =>
            prev.map((item) => (item.id === currentProduct.id ? currentProduct : item))
          );
        }
        const msg =
          err.message ||
          'Este producto fue modificado por otro usuario. Actualiza la información antes de guardar';
        notify(msg, true);
        return {
          ok: false,
          conflict: true,
          message: msg,
          currentProduct
        };
      }
      notify(err.message, true);
      return { ok: false, conflict: false, message: err.message };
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

  const handleCreateCategory = async (nombreOrPayload, imagenArg = '') => {
    const isObj = nombreOrPayload && typeof nombreOrPayload === 'object';
    const payload = isObj
      ? { nombre: nombreOrPayload.nombre, imagen: nombreOrPayload.imagen || '' }
      : { nombre: nombreOrPayload, imagen: imagenArg || '' };
    try {
      const created = await apiFetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      await loadForUser(authState.user);
      notify(`Categoría "${created.nombre}" creada`);
      return created;
    } catch (err) {
      notify(err.message, true);
      return null;
    }
  };

  const handleRenameCategory = async (id, nombreOrPayload, imagenArg = undefined) => {
    const isObj = nombreOrPayload && typeof nombreOrPayload === 'object';
    const payload = isObj
      ? {
          nombre: nombreOrPayload.nombre,
          ...(nombreOrPayload.imagen !== undefined ? { imagen: nombreOrPayload.imagen } : {})
        }
      : {
          nombre: nombreOrPayload,
          ...(imagenArg !== undefined ? { imagen: imagenArg } : {})
        };
    try {
      await apiFetch(`/api/categories/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      await loadForUser(authState.user);
      notify('Categoría actualizada');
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
        pendingShiftRequestsCount={
          (Array.isArray(shiftState.pendingRequests) ? shiftState.pendingRequests.length : 0) +
          (Array.isArray(shiftState.pendingCloseRequests)
            ? shiftState.pendingCloseRequests.length
            : 0)
        }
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
          pendingShiftRequests={shiftState.pendingRequests || []}
          pendingCloseRequests={shiftState.pendingCloseRequests || []}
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
          {effectiveTab === 'shift-requests' && (
            <ShiftRequestsPage
              shiftState={shiftState}
              products={products}
              config={config}
              onAssignInventory={handleAssignShiftInventory}
              onRejectRequest={handleRejectShiftRequest}
              onApproveCloseRequest={handleApproveShiftCloseRequest}
              onRejectCloseRequest={handleRejectShiftCloseRequest}
              onRefresh={handleRefreshShift}
            />
          )}
          {effectiveTab === 'tpv' && (
            <TpvPage
              products={products}
              categoryList={categories}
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
              shiftState={shiftState}
              onRequestStartShift={handleCreateShiftRequest}
              onCancelShiftRequest={handleCancelShiftRequest}
              onAcceptAssignedInventory={handleAcceptAssignedInventory}
              onRejectAssignedInventory={handleRejectAssignedInventory}
              onRequestEndShift={handleCreateShiftCloseRequest}
              onCancelEndShiftRequest={handleCancelShiftCloseRequest}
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
              onUploadImage={handleUploadImage}
              onNotify={notify}
            />
          )}
          {effectiveTab === 'orders' && (
            <OrdersPage
              sales={sales}
              products={products}
              config={config}
              shiftState={shiftState}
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
