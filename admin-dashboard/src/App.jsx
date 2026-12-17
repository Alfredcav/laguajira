import { useState, useEffect, useCallback, useRef } from 'react';
import {
  MonitorSmartphone,
  UtensilsCrossed,
  ClipboardList,
  ChefHat,
  Wine,
  ClipboardCheck,
  Power,
  Hourglass
} from 'lucide-react';
import Sidebar from './components/layout/Sidebar';
import Topbar from './components/layout/Topbar';
import WaiterShell from './components/layout/WaiterShell';
import BilliardRentalPanel from './components/tpv/BilliardRentalPanel';
import { formatMoney } from './utils/format';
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
import ElaborationOverviewPage from './pages/ElaborationOverviewPage';
import ElaborationProductsPage from './pages/ElaborationProductsPage';
import ElaborationInventoryPage from './pages/ElaborationInventoryPage';
import ElaborationCategoriesPage from './pages/ElaborationCategoriesPage';
import RestaurantTablesPage from './pages/RestaurantTablesPage';
import KitchenDisplayPage from './pages/KitchenDisplayPage';
import WaiterHomeView from './components/restaurant/WaiterHomeView';
import WaiterOrdersView from './components/restaurant/WaiterOrdersView';
import WaiterHistoryView from './components/restaurant/WaiterHistoryView';
import ReadyOrderAlertModal from './components/restaurant/ReadyOrderAlertModal';
import NewKdsOrderAlertModal from './components/restaurant/NewKdsOrderAlertModal';
import BillRequestAlertModal from './components/restaurant/BillRequestAlertModal';
import AccountPaidAlertModal from './components/restaurant/AccountPaidAlertModal';
import ShiftRequestAlertModal from './components/shifts/ShiftRequestAlertModal';
import CashierShiftResponseAlertModal from './components/shifts/CashierShiftResponseAlertModal';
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
  elaboration: 'Elaboración',
  'elaboration-products': 'Elaboración · Productos y Recetas',
  'elaboration-recipe-categories': 'Cat. Recetas',
  'elaboration-inventory': 'Inventario de Elaboración',
  'restaurant-tables': 'Restaurante · Mesas y Cuentas',
  'waiter-home': 'Inicio · Mesera',
  'waiter-orders': 'Seguimiento de Pedidos',
  'waiter-history': 'Historial de Servicio',
  kds: 'Pantalla de Cocina (KDS)',
  'kds-bar': 'Pantalla de Bar (KDS)',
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
    'elaboration',
    'elaboration-products',
    'elaboration-recipe-categories',
    'elaboration-inventory',
    'restaurant-tables',
    'kds',
    'kds-bar',
    'users',
    'settings'
  ],
  Almacenero: ['inventory', 'elaboration', 'elaboration-inventory'],
  Cajera: ['tpv', 'restaurant-tables', 'shift-sales'],
  Camarero: ['waiter-home', 'restaurant-tables', 'waiter-orders', 'kds', 'kds-bar', 'waiter-history'],
  Cocinero: ['kds'],
  Bartender: ['kds-bar']
};

function defaultTabForRole(rol) {
  if (rol === 'Almacenero') return 'inventory';
  if (rol === 'Cajera') return 'tpv';
  if (rol === 'Camarero') return 'waiter-home';
  if (rol === 'Cocinero') return 'kds';
  if (rol === 'Bartender') return 'kds-bar';
  return 'dashboard';
}

function playReadyAlertSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones = [880, 1174.66];
    tones.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.16);
      gain.gain.setValueAtTime(0.001, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.19);
    });
    window.setTimeout(() => ctx.close?.().catch?.(() => {}), 600);
  } catch {
    // Ignorar si el navegador bloquea reproducción automática de audio
  }
}

export default function App() {
  const [authState, setAuthState] = useState({
    loading: true,
    needsSetup: false,
    user: null
  });
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(
    () =>
      typeof document !== 'undefined' &&
      Boolean(document.fullscreenElement || document.webkitFullscreenElement)
  );
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const syncFullscreen = () => {
      const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      setIsFullscreen(active);
      if (active) setMobileOpen(false);
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);
  const [period, setPeriod] = useState('weekly');

  const [config, setConfig] = useState({
    businessName: 'La Guajira',
    subtitle: 'Punto de Venta Local',
    currencySymbol: 'CUP',
    currencyPosition: 'after',
    ticketFormat: 'ticket80',
    allowNegativeStock: false,
    billiardHourlyRate: 0
  });
  const [networkUrls, setNetworkUrls] = useState([]);
  const [paths, setPaths] = useState({});

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [users, setUsers] = useState([]);
  const [sales, setSales] = useState([]);
  const [shiftSales, setShiftSales] = useState([]);
  const [movements, setMovements] = useState([]);
  const [elaboratedProducts, setElaboratedProducts] = useState([]);
  const [recipeCategories, setRecipeCategories] = useState([]);
  const [elaborationIngredients, setElaborationIngredients] = useState([]);
  const [elaborationMovements, setElaborationMovements] = useState([]);
  const [soldElaboratedProducts, setSoldElaboratedProducts] = useState([]);
  const [restaurantOverview, setRestaurantOverview] = useState({ areas: [], tables: [] });
  const [kdsOrders, setKdsOrders] = useState([]);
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
  const [readyOrderAlerts, setReadyOrderAlerts] = useState([]);
  const [newKdsOrderAlerts, setNewKdsOrderAlerts] = useState([]);
  const [billRequestAlerts, setBillRequestAlerts] = useState([]);
  const [paidAccountAlerts, setPaidAccountAlerts] = useState([]);
  const [shiftRequestAlerts, setShiftRequestAlerts] = useState([]);
  const [cashierResponseAlerts, setCashierResponseAlerts] = useState([]);
  const [focusRestaurantAccountId, setFocusRestaurantAccountId] = useState(null);
  const [quickOpenTableTarget, setQuickOpenTableTarget] = useState(null);
  const [resetTablesViewSeq, setResetTablesViewSeq] = useState(0);
  const [closedAccountId, setClosedAccountId] = useState(null);

  const eventSourceRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const syncDebounceTimerRef = useRef(null);
  const pendingSyncEventsRef = useRef(new Set());
  const hadSseErrorRef = useRef(false);
  const activeUserRef = useRef(null);
  const seenPendingRequestIdsRef = useRef(null);
  const seenPendingCloseIdsRef = useRef(null);
  const seenReadyKdsOrderIdsRef = useRef(null);
  const seenPendingKdsOrderIdsRef = useRef(null);
  const seenPendingBillAccountIdsRef = useRef(null);
  const seenCashierRequestStateRef = useRef(null);
  const seenCashierCloseStateRef = useRef(null);
  const tpvActionsRef = useRef(null);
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

  const syncKdsOrdersForUser = useCallback((list, user, { alertIfNewlyReady = true } = {}) => {
    const safeList = Array.isArray(list) ? list : [];
    const readyOrders = safeList.filter((o) => {
      if (user?.rol === 'Camarero') {
        return !o.entregadoMesera && (o.estado === 'listo' || o.estado === 'entregado');
      }
      return o.estado === 'listo';
    });
    const readyIds = new Set(readyOrders.map((o) => o.id));
    const prevSeenReady = seenReadyKdsOrderIdsRef.current;

    if (
      alertIfNewlyReady &&
      prevSeenReady instanceof Set &&
      (user?.rol === 'Camarero' || user?.rol === 'Cajera')
    ) {
      const newlyReady = readyOrders.filter((o) => {
        if (prevSeenReady.has(o.id)) return false;
        if (user.rol === 'Cajera') {
          return o.enviadoPorId ? o.enviadoPorId === user.id : o.origen === 'tpv';
        }
        return o.enviadoPorId ? o.enviadoPorId === user.id : o.origen !== 'tpv';
      });
      if (newlyReady.length > 0) {
        playReadyAlertSound();
        setReadyOrderAlerts((prev) => {
          const existingIds = new Set(prev.map((a) => a.id));
          const toAdd = newlyReady.filter((o) => !existingIds.has(o.id));
          return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
        });
        notify(
          newlyReady.length === 1
            ? `¡Elaboración lista (${newlyReady[0].numeroComanda})! Ya puedes entregar el pedido.`
            : `¡${newlyReady.length} elaboraciones listas para entregar!`
        );
      }
    }

    setReadyOrderAlerts((prev) => prev.filter((a) => readyIds.has(a.id)));
    seenReadyKdsOrderIdsRef.current = readyIds;

    // Alertar a Cocinero (Cocina KDS) o Bartender (Bar KDS) cuando llega una nueva comanda pendiente
    const pendingForRole = safeList.filter((o) => {
      if (o.estado !== 'pendiente') return false;
      if (user?.rol === 'Cocinero') return o.destinoKds !== 'bar';
      if (user?.rol === 'Bartender') return o.destinoKds === 'bar';
      return false;
    });
    const pendingIds = new Set(pendingForRole.map((o) => o.id));
    const prevSeenPending = seenPendingKdsOrderIdsRef.current;

    if (
      alertIfNewlyReady &&
      prevSeenPending instanceof Set &&
      (user?.rol === 'Cocinero' || user?.rol === 'Bartender')
    ) {
      const newlyPending = pendingForRole.filter((o) => !prevSeenPending.has(o.id));
      if (newlyPending.length > 0) {
        playReadyAlertSound();
        setNewKdsOrderAlerts((prev) => {
          const existingIds = new Set(prev.map((a) => a.id));
          const toAdd = newlyPending.filter((o) => !existingIds.has(o.id));
          return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
        });
      }
    }

    setNewKdsOrderAlerts((prev) => prev.filter((a) => pendingIds.has(a.id)));
    seenPendingKdsOrderIdsRef.current = pendingIds;
    setKdsOrders(safeList);
  }, [notify]);

  const syncCashierShiftResponses = useCallback(
    (shifts, user, { alertOnChange = true } = {}) => {
      if (user?.rol !== 'Cajera') return;
      const reqs = Array.isArray(shifts?.requests) ? shifts.requests : [];
      const closeReqs = Array.isArray(shifts?.closeRequests) ? shifts.closeRequests : [];

      const nextReqMap = new Map(reqs.map((r) => [r.id, r.estado]));
      const nextCloseMap = new Map(closeReqs.map((r) => [r.id, r.estado]));
      const prevReqMap = seenCashierRequestStateRef.current;
      const prevCloseMap = seenCashierCloseStateRef.current;

      const newAlerts = [];
      if (alertOnChange && prevReqMap instanceof Map) {
        for (const r of reqs) {
          const prevEstado = prevReqMap.get(r.id);
          if (r.estado === 'approved' && prevEstado !== 'approved') {
            newAlerts.push({ ...r, type: 'start_approved' });
          } else if (r.estado === 'rejected' && prevEstado !== 'rejected') {
            newAlerts.push({ ...r, type: 'start_rejected' });
          }
        }
      }
      if (alertOnChange && prevCloseMap instanceof Map) {
        for (const r of closeReqs) {
          const prevEstado = prevCloseMap.get(r.id);
          if (r.estado === 'approved' && prevEstado !== 'approved') {
            newAlerts.push({ ...r, type: 'close_approved' });
          } else if (r.estado === 'rejected' && prevEstado !== 'rejected') {
            newAlerts.push({ ...r, type: 'close_rejected' });
          }
        }
      }

      seenCashierRequestStateRef.current = nextReqMap;
      seenCashierCloseStateRef.current = nextCloseMap;

      if (newAlerts.length > 0) {
        playReadyAlertSound();
        setCashierResponseAlerts((prev) => {
          const existingKeys = new Set(prev.map((a) => `${a.type}:${a.id}`));
          const toAdd = newAlerts.filter((a) => !existingKeys.has(`${a.type}:${a.id}`));
          return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
        });
      }
    },
    []
  );

  const syncRestaurantOverviewForUser = useCallback(
    (ov, user, { alertIfNewlyPending = true } = {}) => {
      const safeOv = ov && typeof ov === 'object' ? ov : { areas: [], tables: [] };
      const pendingBills = [];
      for (const tbl of Array.isArray(safeOv.tables) ? safeOv.tables : []) {
        for (const acc of Array.isArray(tbl.openAccounts) ? tbl.openAccounts : []) {
          if (acc.estado === 'pendiente_cobro') {
            pendingBills.push({
              ...acc,
              mesaNombre: acc.mesaNombre || tbl.nombre,
              areaNombre: acc.areaNombre || tbl.areaNombre
            });
          }
        }
      }
      const pendingIds = new Set(pendingBills.map((a) => a.id));
      const prevSeen = seenPendingBillAccountIdsRef.current;

      if (alertIfNewlyPending && prevSeen instanceof Set && user?.rol === 'Cajera') {
        const newlyPending = pendingBills.filter((a) => !prevSeen.has(a.id));
        if (newlyPending.length > 0) {
          playReadyAlertSound();
          setBillRequestAlerts((prev) => {
            const existingIds = new Set(prev.map((a) => a.id));
            const toAdd = newlyPending.filter((a) => !existingIds.has(a.id));
            return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
          });
        }
      }

      setBillRequestAlerts((prev) => prev.filter((a) => pendingIds.has(a.id)));
      seenPendingBillAccountIdsRef.current = pendingIds;
      setRestaurantOverview(safeOv);
    },
    []
  );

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
          const [
            cats,
            usersList,
            salesList,
            movs,
            shifts,
            currentShiftData,
            elabProds,
            recCats,
            elabIngs,
            elabMovs,
            soldElab,
            restOv,
            kdsList
          ] = await Promise.all([
            apiFetch('/api/categories'),
            apiFetch('/api/users'),
            apiFetch('/api/sales'),
            apiFetch('/api/inventory/movements'),
            apiFetch('/api/shifts/status'),
            apiFetch('/api/shifts/current-sales'),
            apiFetch('/api/elaboration/products'),
            apiFetch('/api/elaboration/recipe-categories'),
            apiFetch('/api/elaboration/ingredients'),
            apiFetch('/api/elaboration/movements'),
            apiFetch('/api/elaboration/sold-products'),
            apiFetch('/api/restaurant/overview'),
            apiFetch('/api/kds/orders')
          ]);
          setCategories(cats);
          setUsers(usersList);
          setSales(salesList);
          setMovements(movs);
          setShiftState(shifts);
          setElaboratedProducts(elabProds);
          setRecipeCategories(recCats);
          setElaborationIngredients(elabIngs);
          setElaborationMovements(elabMovs);
          setSoldElaboratedProducts(soldElab);
          setRestaurantOverview(restOv);
          setKdsOrders(kdsList);
          seenPendingRequestIdsRef.current = new Set(
            (shifts?.pendingRequests || []).map((r) => r.id)
          );
          seenPendingCloseIdsRef.current = new Set(
            (shifts?.pendingCloseRequests || []).map((r) => r.id)
          );
          setShiftSales(currentShiftData?.sales || []);
        } else if (rol === 'Almacenero') {
          const [movs, elabProds, recCats, elabIngs, elabMovs, soldElab] =
            await Promise.all([
              apiFetch('/api/inventory/movements'),
              apiFetch('/api/elaboration/products'),
              apiFetch('/api/elaboration/recipe-categories'),
              apiFetch('/api/elaboration/ingredients'),
              apiFetch('/api/elaboration/movements'),
              apiFetch('/api/elaboration/sold-products')
            ]);
          setMovements(movs);
          setElaboratedProducts(elabProds);
          setRecipeCategories(recCats);
          setElaborationIngredients(elabIngs);
          setElaborationMovements(elabMovs);
          setSoldElaboratedProducts(soldElab);
          setRestaurantOverview({ areas: [], tables: [] });
          setKdsOrders([]);
          setCategories([]);
          setUsers([]);
          setSales([]);
          setShiftSales([]);
          setShiftState({ activeShift: null, history: [] });
        } else if (rol === 'Cajera') {
          const [cats, shifts, currentShiftData, elabProds, recCats, restOv, kdsList] =
            await Promise.all([
              apiFetch('/api/categories'),
              apiFetch('/api/shifts/status'),
              apiFetch('/api/shifts/current-sales'),
              apiFetch('/api/elaboration/products?active=1'),
              apiFetch('/api/elaboration/recipe-categories'),
              apiFetch('/api/restaurant/overview'),
              apiFetch('/api/kds/orders')
            ]);
          setCategories(cats);
          setShiftState(shifts);
          syncCashierShiftResponses(shifts, user, {
            alertOnChange: seenCashierRequestStateRef.current instanceof Map
          });
          setElaboratedProducts(elabProds);
          setRecipeCategories(recCats);
          syncRestaurantOverviewForUser(restOv, user, {
            alertIfNewlyPending: seenPendingBillAccountIdsRef.current instanceof Set
          });
          syncKdsOrdersForUser(kdsList, user, {
            alertIfNewlyReady: seenReadyKdsOrderIdsRef.current instanceof Set
          });
          setElaborationIngredients([]);
          setElaborationMovements([]);
          setSoldElaboratedProducts([]);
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
        } else if (rol === 'Camarero') {
          const [cats, elabProds, recCats, restOv, kdsList] = await Promise.all([
            apiFetch('/api/categories'),
            apiFetch('/api/elaboration/products?active=1'),
            apiFetch('/api/elaboration/recipe-categories'),
            apiFetch('/api/restaurant/overview'),
            apiFetch('/api/kds/orders')
          ]);
          setCategories(cats);
          setElaboratedProducts(elabProds);
          setRecipeCategories(recCats);
          setRestaurantOverview(restOv);
          syncKdsOrdersForUser(kdsList, user, {
            alertIfNewlyReady: seenReadyKdsOrderIdsRef.current instanceof Set
          });
          setElaborationIngredients([]);
          setElaborationMovements([]);
          setSoldElaboratedProducts([]);
          setUsers([]);
          setSales([]);
          setMovements([]);
          setShiftSales([]);
          setShiftState({ activeShift: null, history: [] });
        } else if (rol === 'Cocinero' || rol === 'Bartender') {
          const kdsList = await apiFetch('/api/kds/orders');
          syncKdsOrdersForUser(kdsList, user, {
            alertIfNewlyReady: seenPendingKdsOrderIdsRef.current instanceof Set
          });
          setElaboratedProducts([]);
          setRecipeCategories([]);
          setElaborationIngredients([]);
          setElaborationMovements([]);
          setSoldElaboratedProducts([]);
          setRestaurantOverview({ areas: [], tables: [] });
          setCategories([]);
          setUsers([]);
          setSales([]);
          setMovements([]);
          setShiftSales([]);
          setShiftState({ activeShift: null, history: [] });
        }
      } catch (err) {
        notify(`Error al cargar datos: ${err.message}`, true);
      }
    },
    [notify, syncKdsOrdersForUser, syncRestaurantOverviewForUser, syncCashierShiftResponses]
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
    const hasElaboration = eventSet.has('elaboration:changed');
    const hasTables = eventSet.has('tables:changed');
    const hasKds = eventSet.has('kds:changed');
    const hasConfig = eventSet.has('config:changed');

    const tasks = [];
    if (hasConfig) {
      tasks.push(
        apiFetch('/api/info').then((info) => {
          if (info?.config) setConfig(info.config);
        })
      );
    }
    if (hasProducts || hasInventory || (rol === 'Administrador' && hasCategories) || (rol === 'Cajera' && hasShift)) {
      tasks.push(
        apiFetch('/api/products').then((prods) => {
          setProducts(prods);
        })
      );
    }
    if (hasCategories && (rol === 'Administrador' || rol === 'Cajera' || rol === 'Camarero')) {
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
            const nextPendingIds = new Set(nextPending.map((r) => r.id));
            const prevSeen = seenPendingRequestIdsRef.current;
            const newAlerts = [];
            if (prevSeen instanceof Set) {
              const newlyArrived = nextPending.filter((r) => !prevSeen.has(r.id));
              if (newlyArrived.length > 0) {
                for (const r of newlyArrived) {
                  newAlerts.push({ ...r, kind: 'start' });
                }
              }
            }
            seenPendingRequestIdsRef.current = nextPendingIds;

            const nextClosePending = Array.isArray(shifts?.pendingCloseRequests)
              ? shifts.pendingCloseRequests
              : [];
            const nextCloseIds = new Set(nextClosePending.map((r) => r.id));
            const prevSeenClose = seenPendingCloseIdsRef.current;
            if (prevSeenClose instanceof Set) {
              const newlyClose = nextClosePending.filter((r) => !prevSeenClose.has(r.id));
              if (newlyClose.length > 0) {
                for (const r of newlyClose) {
                  newAlerts.push({ ...r, kind: 'close' });
                }
              }
            }
            seenPendingCloseIdsRef.current = nextCloseIds;

            if (newAlerts.length > 0) {
              playReadyAlertSound();
              setShiftRequestAlerts((prev) => {
                const kept = prev.filter((a) =>
                  a.kind === 'close' ? nextCloseIds.has(a.id) : nextPendingIds.has(a.id)
                );
                const existingKeys = new Set(kept.map((a) => `${a.kind}:${a.id}`));
                const toAdd = newAlerts.filter((a) => !existingKeys.has(`${a.kind}:${a.id}`));
                return toAdd.length > 0 ? [...kept, ...toAdd] : kept;
              });
            } else {
              setShiftRequestAlerts((prev) =>
                prev.filter((a) =>
                  a.kind === 'close' ? nextCloseIds.has(a.id) : nextPendingIds.has(a.id)
                )
              );
            }
          } else if (rol === 'Cajera') {
            syncCashierShiftResponses(shifts, user, { alertOnChange: true });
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
    if (hasElaboration && rol !== 'Cocinero' && rol !== 'Bartender') {
      tasks.push(
        apiFetch('/api/elaboration/products').then((list) => {
          setElaboratedProducts(list);
        }),
        apiFetch('/api/elaboration/recipe-categories').then((list) => {
          setRecipeCategories(list);
        })
      );
      if (rol === 'Administrador' || rol === 'Almacenero') {
        tasks.push(
          apiFetch('/api/elaboration/ingredients').then((list) => setElaborationIngredients(list)),
          apiFetch('/api/elaboration/movements').then((list) => setElaborationMovements(list)),
          apiFetch('/api/elaboration/sold-products').then((list) => setSoldElaboratedProducts(list))
        );
      }
    } else if (hasSales && (rol === 'Administrador' || rol === 'Almacenero')) {
      tasks.push(
        apiFetch('/api/elaboration/sold-products').then((list) => setSoldElaboratedProducts(list))
      );
    }
    if ((hasTables || hasShift) && (rol === 'Administrador' || rol === 'Cajera' || rol === 'Camarero')) {
      tasks.push(
        apiFetch('/api/restaurant/overview').then((ov) =>
          syncRestaurantOverviewForUser(ov, user, { alertIfNewlyPending: true })
        )
      );
    }
    if (
      hasKds &&
      (rol === 'Administrador' ||
        rol === 'Cajera' ||
        rol === 'Camarero' ||
        rol === 'Cocinero' ||
        rol === 'Bartender')
    ) {
      tasks.push(
        apiFetch('/api/kds/orders').then((list) =>
          syncKdsOrdersForUser(list, user, { alertIfNewlyReady: true })
        )
      );
    }

    if (tasks.length === 0) return;
    await Promise.all(tasks);
  }, [notify, syncKdsOrdersForUser, syncRestaurantOverviewForUser, syncCashierShiftResponses]);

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
        'categories:changed',
        'elaboration:changed',
        'tables:changed',
        'kds:changed',
        'config:changed'
      ];
      for (const evt of eventNames) {
        es.addEventListener(evt, (event) => {
          if (evt === 'tables:changed' && event?.data) {
            try {
              const payload = JSON.parse(event.data);
              const user = activeUserRef.current;
              if (payload?.action === 'account-checked-out' && user?.rol === 'Camarero') {
                const paidId = String(payload.id || `paid-${Date.now()}`);
                setClosedAccountId(paidId);
                playReadyAlertSound();
                setPaidAccountAlerts((prev) => {
                  if (prev.some((a) => a.id === paidId)) return prev;
                  return [
                    ...prev,
                    {
                      id: paidId,
                      mesaNombre: payload.mesaNombre || 'Mesa',
                      areaNombre: payload.areaNombre || '',
                      numeroCuenta: payload.numeroCuenta || '',
                      etiqueta: payload.etiqueta || '',
                      numeroTicket: payload.numeroTicket || '',
                      total: Number(payload.total || 0),
                      cobradoPor: payload.cobradoPor || 'Cajera'
                    }
                  ];
                });
              }
            } catch {
              // Ignorar payload malformado
            }
          }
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
    seenReadyKdsOrderIdsRef.current = null;
    seenPendingKdsOrderIdsRef.current = null;
    seenPendingBillAccountIdsRef.current = null;
    seenCashierRequestStateRef.current = null;
    seenCashierCloseStateRef.current = null;
    setReadyOrderAlerts([]);
    setNewKdsOrderAlerts([]);
    setBillRequestAlerts([]);
    setPaidAccountAlerts([]);
    setShiftRequestAlerts([]);
    setCashierResponseAlerts([]);
    setFocusRestaurantAccountId(null);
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
    setKdsOrders([]);
    setReadyOrderAlerts([]);
    setNewKdsOrderAlerts([]);
    setBillRequestAlerts([]);
    setPaidAccountAlerts([]);
    setShiftRequestAlerts([]);
    setCashierResponseAlerts([]);
    setFocusRestaurantAccountId(null);
    seenReadyKdsOrderIdsRef.current = null;
    seenPendingKdsOrderIdsRef.current = null;
    seenPendingBillAccountIdsRef.current = null;
    seenPendingRequestIdsRef.current = null;
    seenPendingCloseIdsRef.current = null;
    seenCashierRequestStateRef.current = null;
    seenCashierCloseStateRef.current = null;
    setShiftState({ activeShift: null, history: [] });
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  const handleRefreshShift = async () => {
    try {
      const [shifts, prods, currentShiftData, restOv] = await Promise.all([
        apiFetch('/api/shifts/status'),
        apiFetch('/api/products'),
        apiFetch('/api/shifts/current-sales'),
        apiFetch('/api/restaurant/overview').catch(() => null)
      ]);
      setShiftState(shifts);
      setProducts(prods);
      setShiftSales(currentShiftData?.sales || []);
      if (restOv) {
        syncRestaurantOverviewForUser(restOv, authState.user, {
          alertIfNewlyPending: true
        });
      }
      return { ...shifts, restaurantOverview: restOv };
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
      persistCart(
        cart.map((i) =>
          i.id === product.id
            ? { ...i, cantidad: nextQty, imagen: i.imagen || product.imagen || '' }
            : i
        )
      );
    } else {
      persistCart([
        ...cart,
        {
          id: product.id,
          itemType: product.itemType || 'physical',
          elaboratedProductId: product.elaboratedProductId || null,
          ...(product.itemType === 'elaborated'
            ? {
                requiereCocina: Boolean(product.requiereCocina),
                destinoKds: product.destinoKds === 'bar' ? 'bar' : 'cocina'
              }
            : {}),
          producto: product.producto,
          descripcion: product.descripcion || '',
          imagen: product.imagen || '',
          precio: Number(product.precio),
          cantidad: 1
        }
      ]);
    }
  };

  const handleAddCustomToCart = ({ producto, descripcion = '', precio }) => {
    const cleanName = String(producto || '').trim();
    const numericPrice = Number(precio);
    if (!cleanName || !Number.isFinite(numericPrice) || numericPrice <= 0) {
      notify('Indica un monto válido mayor a 0.', true);
      return;
    }
    const serviceId = `service:billiard:${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    persistCart([
      ...cart,
      {
        id: serviceId,
        isService: true,
        producto: cleanName,
        descripcion: String(descripcion || '').trim(),
        precio: numericPrice,
        cantidad: 1
      }
    ]);
    notify(`${cleanName} añadida a la cesta`);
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
      const cmdList = Array.isArray(result.kitchenOrders)
        ? result.kitchenOrders.map((k) => k.numeroComanda).filter(Boolean)
        : [];
      notify(
        cmdList.length > 0
          ? `Ticket ${result.sale.numeroTicket} guardado · Enviado a elaborar (${cmdList.join(', ')})`
          : `Ticket ${result.sale.numeroTicket} guardado en disco`
      );
      return result;
    } catch (err) {
      notify(err.message || 'No se pudo guardar la venta', true);
      throw err;
    }
  };

  const handleCompleteBilliardSale = async (payload) => {
    try {
      const result = await apiFetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (result?.activeShift) {
        setShiftState((prev) => ({ ...prev, activeShift: result.activeShift }));
      }
      await loadForUser(authState.user);
      notify(`Billar cobrado · Ticket ${result.sale.numeroTicket} sumado al turno`);
      return result;
    } catch (err) {
      notify(err.message || 'No se pudo cobrar la renta de billar', true);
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

  // Elaboración
  const handleSaveElaborated = async (editingId, payload) => {
    try {
      if (editingId) {
        await apiFetch(`/api/elaboration/products/${encodeURIComponent(editingId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        notify('Producto elaborado actualizado');
      } else {
        await apiFetch('/api/elaboration/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        notify('Producto elaborado creado');
      }
      await loadForUser(authState.user);
      return true;
    } catch (err) {
      notify(err.message, true);
      return false;
    }
  };

  const handleDeleteElaborated = async (item) => {
    if (!window.confirm(`¿Eliminar el producto elaborado "${item.nombre}"?`)) return;
    try {
      await apiFetch(`/api/elaboration/products/${encodeURIComponent(item.id)}`, {
        method: 'DELETE'
      });
      await loadForUser(authState.user);
      notify('Producto elaborado eliminado');
    } catch (err) {
      notify(err.message, true);
    }
  };

  const handleCreateRecipeCategory = async (payload) => {
    try {
      const body =
        typeof payload === 'string'
          ? { nombre: payload }
          : { nombre: payload?.nombre, imagen: payload?.imagen || '' };
      const created = await apiFetch('/api/elaboration/recipe-categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      await loadForUser(authState.user);
      notify(`Categoría de recetas "${created.nombre}" creada`);
      return created;
    } catch (err) {
      notify(err.message, true);
      return null;
    }
  };

  const handleUpdateRecipeCategory = async (id, payload) => {
    try {
      const body =
        typeof payload === 'string'
          ? { nombre: payload }
          : { nombre: payload?.nombre, imagen: payload?.imagen ?? '' };
      await apiFetch(`/api/elaboration/recipe-categories/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      await loadForUser(authState.user);
      notify('Categoría de recetas actualizada');
      return true;
    } catch (err) {
      notify(err.message, true);
      return false;
    }
  };

  const handleDeleteRecipeCategory = async (cat) => {
    if (
      !window.confirm(
        `¿Eliminar la categoría de recetas "${cat.nombre}"? Las recetas asignadas quedarán sin categoría.`
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/api/elaboration/recipe-categories/${encodeURIComponent(cat.id)}`, {
        method: 'DELETE'
      });
      await loadForUser(authState.user);
      notify('Categoría de recetas eliminada');
    } catch (err) {
      notify(err.message, true);
    }
  };

  const handleSaveElaborationIngredient = async (editingId, payload) => {
    try {
      if (editingId) {
        await apiFetch(`/api/elaboration/ingredients/${encodeURIComponent(editingId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        notify('Insumo de elaboración actualizado');
      } else {
        await apiFetch('/api/elaboration/ingredients', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        notify('Insumo de elaboración creado');
      }
      await loadForUser(authState.user);
      return true;
    } catch (err) {
      notify(err.message, true);
      return false;
    }
  };

  const handleDeleteElaborationIngredient = async (item) => {
    if (!window.confirm(`¿Eliminar el insumo "${item.nombre}" del Inventario de Elaboración?`)) {
      return;
    }
    try {
      await apiFetch(`/api/elaboration/ingredients/${encodeURIComponent(item.id)}`, {
        method: 'DELETE'
      });
      await loadForUser(authState.user);
      notify('Insumo de elaboración eliminado');
    } catch (err) {
      notify(err.message, true);
    }
  };

  const handleAdjustElaborationIngredient = async (id, payload) => {
    try {
      await apiFetch(`/api/elaboration/ingredients/${encodeURIComponent(id)}/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      await loadForUser(authState.user);
      notify('Inventario de elaboración actualizado');
      return true;
    } catch (err) {
      notify(err.message, true);
      return false;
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
      if (updated && typeof updated === 'object') {
        if (updated.billiardHourlyRate === undefined && payload?.billiardHourlyRate !== undefined) {
          notify(
            'El servidor aún no cargó el campo de tarifa de billar. Reinicia el servidor (Iniciar-TPV.bat) y vuelve a guardar.',
            true
          );
          return null;
        }
        setConfig(updated);
        document.title = `${updated.businessName || 'La Guajira'} — TPV Local`;
      }
      notify('Configuración guardada');
      return updated;
    } catch (err) {
      notify(err.message, true);
      return null;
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

  const isWaiterRole = currentUser.rol === 'Camarero';
  const isCashierRole = currentUser.rol === 'Cajera';
  const isCookRole = currentUser.rol === 'Cocinero';
  const isBartenderRole = currentUser.rol === 'Bartender';
  const isSoftUiRole = isWaiterRole || isCashierRole || isCookRole || isBartenderRole;

  const openTablesCount = (restaurantOverview.tables || []).filter(
    (t) => t.estado !== 'libre'
  ).length;
  const pendingBillAccounts = (restaurantOverview.tables || []).flatMap((t) =>
    (t.openAccounts || [])
      .filter((acc) => acc.estado === 'pendiente_cobro')
      .map((acc) => ({
        ...acc,
        mesaNombre: acc.mesaNombre || t.nombre,
        areaNombre: acc.areaNombre || t.areaNombre
      }))
  );
  const pendingBillRequestsCount = pendingBillAccounts.length;
  const pendingKdsCount = (kdsOrders || []).filter(
    (o) =>
      o.destinoKds !== 'bar' && (o.estado === 'pendiente' || o.estado === 'en_preparacion')
  ).length;
  const pendingBarKdsCount = (kdsOrders || []).filter(
    (o) =>
      o.destinoKds === 'bar' && (o.estado === 'pendiente' || o.estado === 'en_preparacion')
  ).length;
  const deliveredKdsOrdersCount = (kdsOrders || []).filter((o) => Boolean(o.entregadoMesera)).length;
  const ownReadyKdsOrders = isWaiterRole
    ? (kdsOrders || []).filter(
        (o) =>
          !o.entregadoMesera &&
          (o.estado === 'listo' || o.estado === 'entregado') &&
          (o.enviadoPorId ? o.enviadoPorId === currentUser.id : o.origen !== 'tpv')
      )
    : [];
  const cashierReadyKdsOrders = isCashierRole
    ? (kdsOrders || []).filter(
        (o) =>
          o.estado === 'listo' &&
          (o.enviadoPorId ? o.enviadoPorId === currentUser.id : o.origen === 'tpv')
      )
    : [];
  const pendingKitchenOnlyOrders = (kdsOrders || []).filter(
    (o) => o.destinoKds !== 'bar' && o.estado === 'pendiente'
  );
  const pendingBarOnlyOrders = (kdsOrders || []).filter(
    (o) => o.destinoKds === 'bar' && o.estado === 'pendiente'
  );

  const handleToggleFullscreen = () => {
    if (typeof document === 'undefined') return;
    const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (!active) {
      const req =
        document.documentElement.requestFullscreen ||
        document.documentElement.webkitRequestFullscreen;
      req?.call(document.documentElement)?.catch?.(() => {});
    } else {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      exit?.call(document)?.catch?.(() => {});
    }
  };

  if (isSoftUiRole) {
    const activeCashierShift =
      isCashierRole &&
      shiftState?.activeShift &&
      shiftState.activeShift.userId === currentUser.id
        ? shiftState.activeShift
        : null;
    const cashierHasPendingClose = Boolean(
      activeCashierShift &&
        shiftState?.activeCloseRequest &&
        shiftState.activeCloseRequest.turnoId === activeCashierShift.id &&
        shiftState.activeCloseRequest.estado === 'pending'
    );

    const softRoleLabel = isWaiterRole
      ? 'Mesera'
      : isCashierRole
        ? 'Cajera'
        : isCookRole
          ? 'Cocina'
          : 'Bartender';

    const softNavItems = isWaiterRole
      ? null
      : isCashierRole
        ? [
            {
              id: 'tpv',
              label: 'Caja (TPV)',
              icon: MonitorSmartphone,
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
              id: 'shift-sales',
              label: 'Ventas del Turno',
              icon: ClipboardList,
              badge: shiftSales.length,
              badgeTone: 'bg-white/20 text-white'
            }
          ]
        : isCookRole
          ? [
              {
                id: 'kds',
                label: 'Cocina (KDS)',
                icon: ChefHat,
                badge: pendingKdsCount,
                badgeTone: 'bg-[var(--lg-gold)] text-[var(--lg-ink)]'
              }
            ]
          : [
              {
                id: 'kds-bar',
                label: 'Bar (KDS)',
                icon: Wine,
                badge: pendingBarKdsCount,
                badgeTone: 'bg-[var(--lg-gold)] text-[var(--lg-ink)]'
              }
            ];

    const softHasActiveShift = isWaiterRole
      ? Boolean(restaurantOverview?.activeShift)
      : isCashierRole
        ? Boolean(activeCashierShift)
        : true;
    const softShiftLabel = isCookRole
      ? 'Cocina en vivo'
      : isBartenderRole
        ? 'Bar en vivo'
        : null;

    const softNotifications = isWaiterRole
      ? null
      : isCashierRole
        ? [
            ...cashierReadyKdsOrders.map((ord) => ({
              id: `kds-${ord.id}`,
              tone: 'sage',
              title: `Pedido listo · ${ord.numeroComanda}`,
              subtitle: `${ord.destinoKds === 'bar' ? 'Bar' : 'Cocina'} · ${(ord.items || [])
                .map((i) => `${i.cantidad}× ${i.productoNombre}`)
                .join(', ')}`,
              onClick: () => setReadyOrderAlerts(cashierReadyKdsOrders)
            })),
            ...pendingBillAccounts.map((acc) => ({
              id: `bill-${acc.id}`,
              tone: 'gold',
              title: `Cobro solicitado · ${acc.mesaNombre}`,
              subtitle: `${acc.numeroCuenta} · ${formatMoney(acc.total || 0, config)}`,
              onClick: () => {
                setFocusRestaurantAccountId(acc.id);
                handleNavigate('restaurant-tables');
              }
            }))
          ]
        : (isCookRole ? pendingKitchenOnlyOrders : pendingBarOnlyOrders).map((ord) => ({
            id: `pending-${ord.id}`,
            tone: 'gold',
            title: `Nueva comanda · ${ord.mesaNombre}`,
            subtitle: `${ord.numeroComanda} · ${(ord.items || [])
              .map((i) => `${i.cantidad}× ${i.productoNombre}`)
              .join(', ')}`,
            onClick: () => setNewKdsOrderAlerts(isCookRole ? pendingKitchenOnlyOrders : pendingBarOnlyOrders)
          }));

    const cashierHeaderActions =
      isCashierRole && activeCashierShift ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex min-h-[40px] items-center rounded-[14px] border border-[var(--lg-border)] bg-[var(--lg-cream)] px-3 text-xs font-extrabold text-[var(--lg-petrol)]">
            V/T: {activeCashierShift.ventasCount || 0} ({formatMoney(activeCashierShift.totalVendido || 0, config)})
          </span>
          {effectiveTab === 'tpv' && (
            <>
              <button
                type="button"
                onClick={() => tpvActionsRef.current?.openRecountModal?.()}
                className="inline-flex min-h-[44px] touch-manipulation items-center gap-1.5 rounded-[16px] lg-btn-petrol px-3.5 py-2 text-xs font-bold"
              >
                <ClipboardCheck className="h-4 w-4" />
                <span className="hidden sm:inline">Reconteo</span>
              </button>
              {cashierHasPendingClose ? (
                <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[16px] bg-[var(--lg-gold-soft)] px-3 py-2 text-xs font-bold text-[var(--lg-gold-dark)]">
                  <Hourglass className="h-4 w-4" />
                  <span className="hidden sm:inline">Cierre pendiente</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => tpvActionsRef.current?.openEndShiftModal?.()}
                  className="inline-flex min-h-[44px] touch-manipulation items-center gap-1.5 rounded-[16px] lg-btn-coral px-3.5 py-2 text-xs font-bold"
                >
                  <Power className="h-4 w-4" />
                  <span className="hidden sm:inline">Finalizar turno</span>
                </button>
              )}
            </>
          )}
        </div>
      ) : null;

    const cashierSidebarExtra =
      isCashierRole && activeCashierShift
        ? ({ closeMobile, collapsed, expandSidebar }) => (
            <BilliardRentalPanel
              variant="sidebar"
              theme="sage"
              collapsed={collapsed}
              onExpandSidebar={expandSidebar}
              config={config}
              onCompleteSale={handleCompleteBilliardSale}
              onAddToCart={(item) => {
                handleAddCustomToCart(item);
                if (effectiveTab !== 'tpv') {
                  handleNavigate('tpv');
                }
              }}
              onActionComplete={closeMobile}
            />
          )
        : null;

    return (
      <>
        <WaiterShell
          activeTab={effectiveTab}
          onSelectTab={handleNavigate}
          onLogout={handleLogout}
          businessName={config?.businessName}
          businessLogo={config?.businessLogo}
          currentUser={currentUser}
          roleLabel={softRoleLabel}
          navItems={softNavItems}
          hasActiveShift={softHasActiveShift}
          shiftStatusLabel={softShiftLabel}
          showShiftStatus={!(isCashierRole && Boolean(activeCashierShift))}
          openTablesCount={openTablesCount}
          pendingBillRequestsCount={pendingBillRequestsCount}
          pendingOrdersCount={pendingKdsCount + pendingBarKdsCount}
          pendingKitchenKdsCount={pendingKdsCount}
          pendingBarKdsCount={pendingBarKdsCount}
          readyOrdersCount={ownReadyKdsOrders.length}
          deliveredOrdersCount={deliveredKdsOrdersCount}
          readyOrders={ownReadyKdsOrders}
          customNotifications={softNotifications}
          headerActions={cashierHeaderActions}
          sidebarExtra={cashierSidebarExtra}
          onOpenReadyModal={() => setReadyOrderAlerts(ownReadyKdsOrders)}
          onOpenAccountFromNotif={(accId) => {
            setFocusRestaurantAccountId(accId);
            handleNavigate('restaurant-tables');
          }}
          isFullscreen={isFullscreen}
          onToggleFullscreen={isCashierRole ? null : handleToggleFullscreen}
          lockViewport={effectiveTab === 'tpv' && Boolean(shiftState.activeShift)}
        >
          {effectiveTab === 'waiter-home' && (
            <WaiterHomeView
              overview={restaurantOverview}
              kdsOrders={kdsOrders}
              currentUser={currentUser}
              config={config}
              onNavigate={handleNavigate}
              onSelectAccount={(accId) => {
                setFocusRestaurantAccountId(accId);
                handleNavigate('restaurant-tables');
              }}
              onQuickOpenFreeTable={(table) => {
                setQuickOpenTableTarget(table);
                handleNavigate('restaurant-tables');
              }}
            />
          )}
          {effectiveTab === 'tpv' && (
            <TpvPage
              actionsRef={tpvActionsRef}
              products={products}
              elaboratedProducts={elaboratedProducts}
              restaurantOverview={restaurantOverview}
              categoryList={[...categories, ...recipeCategories]}
              config={config}
              cart={cart}
              onAddToCart={handleAddToCart}
              onAddCustomToCart={handleAddCustomToCart}
              onUpdateQty={handleUpdateQty}
              onClearCart={() => persistCart([])}
              onCompleteSale={handleCompleteSale}
              onLoadSamples={handleLoadSamples}
              onNavigate={handleNavigate}
              canConfigure={false}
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
              theme="sage"
            />
          )}
          {effectiveTab === 'shift-sales' && (
            <ShiftSalesPage
              activeShift={activeCashierShift}
              sales={shiftSales}
              config={config}
              currentUser={currentUser}
              onRefresh={handleRefreshShift}
              onGoToTpv={() => handleNavigate('tpv')}
              theme="sage"
            />
          )}
          {effectiveTab === 'restaurant-tables' && (
            <RestaurantTablesPage
              overview={restaurantOverview}
              physicalProducts={products}
              elaboratedProducts={elaboratedProducts}
              categoryList={[...categories, ...recipeCategories]}
              config={config}
              currentUser={currentUser}
              focusAccountId={focusRestaurantAccountId}
              onClearFocusAccount={() => setFocusRestaurantAccountId(null)}
              quickOpenTable={quickOpenTableTarget}
              onClearQuickOpenTable={() => setQuickOpenTableTarget(null)}
              resetViewSignal={resetTablesViewSeq}
              closedAccountId={closedAccountId}
              onRefresh={() => loadForUser(currentUser)}
              onNotify={notify}
            />
          )}
          {effectiveTab === 'waiter-orders' && (
            <WaiterOrdersView
              orders={kdsOrders}
              currentUser={currentUser}
              onOpenAccount={(accId) => {
                setFocusRestaurantAccountId(accId);
                handleNavigate('restaurant-tables');
              }}
              onRefresh={() => loadForUser(currentUser)}
              onNotify={notify}
            />
          )}
          {effectiveTab === 'kds' && (
            <KitchenDisplayPage
              station="cocina"
              orders={kdsOrders}
              currentUser={currentUser}
              onRefresh={() => loadForUser(currentUser)}
              onNotify={notify}
              onSelectStation={isWaiterRole ? (st) => handleNavigate(st === 'bar' ? 'kds-bar' : 'kds') : null}
              theme="sage"
            />
          )}
          {effectiveTab === 'kds-bar' && (
            <KitchenDisplayPage
              station="bar"
              orders={kdsOrders}
              currentUser={currentUser}
              onRefresh={() => loadForUser(currentUser)}
              onNotify={notify}
              onSelectStation={isWaiterRole ? (st) => handleNavigate(st === 'bar' ? 'kds-bar' : 'kds') : null}
              theme="sage"
            />
          )}
          {effectiveTab === 'waiter-history' && (
            <WaiterHistoryView
              orders={kdsOrders}
              currentUser={currentUser}
              onRefresh={() => loadForUser(currentUser)}
            />
          )}
        </WaiterShell>

        <ReadyOrderAlertModal
          alerts={readyOrderAlerts}
          theme="sage"
          onDismiss={() => setReadyOrderAlerts([])}
          onOpenKds={
            isCashierRole
              ? null
              : (station) => {
                  setReadyOrderAlerts([]);
                  handleNavigate(station === 'bar' ? 'kds-bar' : 'kds');
                }
          }
        />

        <NewKdsOrderAlertModal
          alerts={newKdsOrderAlerts}
          theme="sage"
          onDismiss={() => setNewKdsOrderAlerts([])}
          onOpenKds={(station) => {
            setNewKdsOrderAlerts([]);
            handleNavigate(station === 'bar' ? 'kds-bar' : 'kds');
          }}
        />

        <BillRequestAlertModal
          alerts={billRequestAlerts}
          config={config}
          theme="sage"
          onDismiss={() => setBillRequestAlerts([])}
          onOpenAccount={(accountId) => {
            setBillRequestAlerts([]);
            setFocusRestaurantAccountId(accountId);
            handleNavigate('restaurant-tables');
          }}
        />

        <AccountPaidAlertModal
          alerts={paidAccountAlerts}
          config={config}
          onDismiss={() => {
            setPaidAccountAlerts([]);
            setResetTablesViewSeq((n) => n + 1);
            handleNavigate('restaurant-tables');
          }}
          onGoToTables={() => {
            setPaidAccountAlerts([]);
            setResetTablesViewSeq((n) => n + 1);
            handleNavigate('restaurant-tables');
          }}
        />

        <CashierShiftResponseAlertModal
          alerts={cashierResponseAlerts}
          config={config}
          theme="sage"
          onDismiss={() => setCashierResponseAlerts((prev) => prev.slice(1))}
          onOpenTpv={() => {
            setCashierResponseAlerts((prev) => prev.slice(1));
            handleNavigate('tpv');
          }}
        />

        {toast && (
          <div
            role="status"
            className={`fixed bottom-24 right-4 z-50 rounded-2xl px-4 py-2.5 text-xs font-bold text-white shadow-xl md:bottom-5 md:right-5 ${
              toast.isError ? 'bg-[var(--lg-coral-dark)]' : 'bg-[var(--lg-petrol)]'
            }`}
          >
            {toast.message}
          </div>
        )}
      </>
    );
  }

  const lockTpvViewport = effectiveTab === 'tpv' && Boolean(shiftState.activeShift);

  return (
    <div
      className={`flex min-h-screen bg-slate-50 text-slate-900 ${
        lockTpvViewport ? 'md:h-dvh md:overflow-hidden' : ''
      }`}
    >
      {!isFullscreen && (
        <Sidebar
          activeTab={effectiveTab}
          onSelectTab={handleNavigate}
          onLogout={handleLogout}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
          lowStockCount={lowStockCount}
          shiftSalesCount={shiftSales.length}
          openTablesCount={openTablesCount}
          pendingBillRequestsCount={pendingBillRequestsCount}
          pendingKdsCount={pendingKdsCount}
          pendingBarKdsCount={pendingBarKdsCount}
          pendingShiftRequestsCount={
            (Array.isArray(shiftState.pendingRequests) ? shiftState.pendingRequests.length : 0) +
            (Array.isArray(shiftState.pendingCloseRequests)
              ? shiftState.pendingCloseRequests.length
              : 0)
          }
          businessName={config?.businessName}
          currentUser={currentUser}
          config={config}
          hasActiveCashierShift={Boolean(
            currentUser.rol === 'Cajera' &&
              shiftState.activeShift &&
              shiftState.activeShift.userId === currentUser.id
          )}
          onCompleteBilliardSale={handleCompleteBilliardSale}
          onAddBilliardToCart={(item) => {
            handleAddCustomToCart(item);
            if (effectiveTab !== 'tpv') {
              handleNavigate('tpv');
            }
          }}
        />
      )}

      <div className={`flex min-w-0 flex-1 flex-col ${lockTpvViewport ? 'md:min-h-0' : ''}`}>
        <Topbar
          title={PAGE_TITLES[effectiveTab] || 'La Guajira'}
          isTpvView={effectiveTab === 'tpv'}
          activeShift={shiftState.activeShift}
          hasPendingCloseRequest={Boolean(
            shiftState.activeShift &&
              shiftState.activeCloseRequest &&
              shiftState.activeCloseRequest.turnoId === shiftState.activeShift.id &&
              shiftState.activeCloseRequest.estado === 'pending'
          )}
          onOpenRecount={() => tpvActionsRef.current?.openRecountModal?.()}
          onOpenEndShift={() => tpvActionsRef.current?.openEndShiftModal?.()}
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

        <main
          className={`mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 ${
            lockTpvViewport ? 'md:flex md:min-h-0 md:flex-col md:overflow-hidden md:py-4' : ''
          }`}
        >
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
              actionsRef={tpvActionsRef}
              products={products}
              elaboratedProducts={elaboratedProducts}
              restaurantOverview={restaurantOverview}
              categoryList={[...categories, ...recipeCategories]}
              config={config}
              cart={cart}
              onAddToCart={handleAddToCart}
              onAddCustomToCart={handleAddCustomToCart}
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
          {effectiveTab === 'elaboration' && (
            <ElaborationOverviewPage
              ingredients={elaborationIngredients}
              soldProducts={soldElaboratedProducts}
              config={config}
              onRefresh={() => loadForUser(currentUser)}
            />
          )}
          {effectiveTab === 'elaboration-products' && (
            <ElaborationProductsPage
              elaboratedProducts={elaboratedProducts}
              elaborationIngredients={elaborationIngredients}
              categories={recipeCategories}
              config={config}
              canEdit={currentUser.rol === 'Administrador'}
              onSaveElaborated={handleSaveElaborated}
              onDeleteElaborated={handleDeleteElaborated}
              onUploadImage={handleUploadImage}
              onNotify={notify}
            />
          )}
          {effectiveTab === 'elaboration-recipe-categories' && (
            <ElaborationCategoriesPage
              categories={recipeCategories}
              ingredients={elaboratedProducts}
              title="Categorías de Recetas"
              subtitle="Categorías exclusivas para clasificar los productos elaborados y recetas"
              placeholder="Nueva categoría (ej: Pizzas, Platos fuertes)..."
              emptyText="Aún no has creado categorías de recetas. Crea la primera para poder seleccionarla en Productos y Recetas."
              itemLabelSingular="receta"
              itemLabelPlural="recetas"
              onCreateCategory={handleCreateRecipeCategory}
              onUpdateCategory={handleUpdateRecipeCategory}
              onDeleteCategory={handleDeleteRecipeCategory}
              onUploadImage={handleUploadImage}
              onNotify={notify}
            />
          )}
          {effectiveTab === 'elaboration-inventory' && (
            <ElaborationInventoryPage
              ingredients={elaborationIngredients}
              movements={elaborationMovements}
              config={config}
              canManageCatalog={currentUser.rol === 'Administrador' || currentUser.rol === 'Almacenero'}
              onSaveIngredient={handleSaveElaborationIngredient}
              onDeleteIngredient={handleDeleteElaborationIngredient}
              onAdjustIngredient={handleAdjustElaborationIngredient}
              onRefresh={() => loadForUser(currentUser)}
            />
          )}
          {effectiveTab === 'restaurant-tables' && (
            <RestaurantTablesPage
              overview={restaurantOverview}
              physicalProducts={products}
              elaboratedProducts={elaboratedProducts}
              categoryList={[...categories, ...recipeCategories]}
              config={config}
              currentUser={currentUser}
              focusAccountId={focusRestaurantAccountId}
              onClearFocusAccount={() => setFocusRestaurantAccountId(null)}
              resetViewSignal={resetTablesViewSeq}
              closedAccountId={closedAccountId}
              onRefresh={() => loadForUser(currentUser)}
              onNotify={notify}
            />
          )}
          {effectiveTab === 'kds' && (
            <KitchenDisplayPage
              station="cocina"
              orders={kdsOrders}
              currentUser={currentUser}
              onRefresh={() => loadForUser(currentUser)}
              onNotify={notify}
            />
          )}
          {effectiveTab === 'kds-bar' && (
            <KitchenDisplayPage
              station="bar"
              orders={kdsOrders}
              currentUser={currentUser}
              onRefresh={() => loadForUser(currentUser)}
              onNotify={notify}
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
              onUploadImage={handleUploadImage}
            />
          )}
        </main>
      </div>

      <ReadyOrderAlertModal
        alerts={readyOrderAlerts}
        onDismiss={() => setReadyOrderAlerts([])}
        onOpenKds={
          currentUser?.rol === 'Cajera'
            ? null
            : (station) => {
                setReadyOrderAlerts([]);
                handleNavigate(station === 'bar' ? 'kds-bar' : 'kds');
              }
        }
      />

      <NewKdsOrderAlertModal
        alerts={newKdsOrderAlerts}
        onDismiss={() => setNewKdsOrderAlerts([])}
        onOpenKds={(station) => {
          setNewKdsOrderAlerts([]);
          handleNavigate(station === 'bar' ? 'kds-bar' : 'kds');
        }}
      />

      <BillRequestAlertModal
        alerts={billRequestAlerts}
        config={config}
        onDismiss={() => setBillRequestAlerts([])}
        onOpenAccount={(accountId) => {
          setBillRequestAlerts([]);
          setFocusRestaurantAccountId(accountId);
          handleNavigate('restaurant-tables');
        }}
      />

      <AccountPaidAlertModal
        alerts={paidAccountAlerts}
        config={config}
        onDismiss={() => {
          setPaidAccountAlerts([]);
          setResetTablesViewSeq((n) => n + 1);
          handleNavigate('restaurant-tables');
        }}
        onGoToTables={() => {
          setPaidAccountAlerts([]);
          setResetTablesViewSeq((n) => n + 1);
          handleNavigate('restaurant-tables');
        }}
      />

      <ShiftRequestAlertModal
        alerts={shiftRequestAlerts}
        config={config}
        onDismiss={() => setShiftRequestAlerts([])}
        onOpenRequests={() => {
          setShiftRequestAlerts([]);
          handleNavigate('shift-requests');
        }}
      />

      <CashierShiftResponseAlertModal
        alerts={cashierResponseAlerts}
        config={config}
        onDismiss={() => setCashierResponseAlerts((prev) => prev.slice(1))}
        onOpenTpv={() => {
          setCashierResponseAlerts((prev) => prev.slice(1));
          handleNavigate('tpv');
        }}
      />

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
