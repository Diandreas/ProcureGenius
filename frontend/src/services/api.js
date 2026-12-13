import axios from 'axios';

// Détecte si l'app tourne dans le conteneur natif Capacitor (iOS/Android).
// En natif, l'app est servie depuis capacitor://localhost (Android) ou
// https://localhost (iOS) : il n'y a pas de proxy Nginx, donc les URLs
// relatives /api/v1 ne pointent vers rien. Il faut une URL absolue.
const isNativePlatform = () => {
  if (typeof window === 'undefined') return false;
  const cap = window.Capacitor;
  // isNativePlatform() existe dès @capacitor/core ; fallback sur le flag global.
  if (cap && typeof cap.isNativePlatform === 'function') {
    return cap.isNativePlatform();
  }
  return Boolean(cap && cap.isNative);
};

// Configuration de l'URL de base de l'API
// - Natif (Capacitor) : URL absolue du backend en ligne (VITE_MOBILE_API_URL)
// - Web prod : URL relative /api/v1 (Nginx/CloudPanel proxifie vers Django)
// - Web dev : URL via VITE_BACKEND_URL (proxy Vite)
const getApiBaseUrl = () => {
  // En natif, on vise toujours le backend en ligne via une URL absolue.
  if (isNativePlatform()) {
    const mobileUrl = import.meta.env.VITE_MOBILE_API_URL || 'https://procura.mirlab.cloud';
    return `${mobileUrl.replace(/\/$/, '')}/api/v1`;
  }

  // Utiliser l'URL du backend définie dans vite.config.js (web)
  const backendUrl = import.meta.env.VITE_BACKEND_URL;

  if (backendUrl) {
    // Si une URL complète est fournie, l'utiliser avec /api/v1
    return `${backendUrl}/api/v1`;
  }

  // Sinon, utiliser l'URL relative (pour le proxy nginx/CloudPanel ou Vite)
  return '/api/v1';
};

const API_BASE_URL = getApiBaseUrl();

// Racine du backend (sans le /api/v1) pour reconstruire des URLs absolues
// quand du code utilise window.fetch('/api/...') directement.
const getBackendRoot = () => {
  if (isNativePlatform()) {
    const mobileUrl = import.meta.env.VITE_MOBILE_API_URL || 'https://procura.mirlab.cloud';
    return mobileUrl.replace(/\/$/, '');
  }
  const backendUrl = import.meta.env.VITE_BACKEND_URL;
  return backendUrl ? backendUrl.replace(/\/$/, '') : '';
};

export const BACKEND_ROOT = getBackendRoot();

// Reecrit une URL d'API relative (/api/...) en URL absolue quand on est en
// natif (Capacitor) ou en dev avec backend distinct. En web prod, laisse tel
// quel (Nginx proxifie). A utiliser pour tous les appels window.fetch directs.
export const apiUrl = (path) => {
  if (typeof path !== 'string') return path;
  if (/^https?:\/\//i.test(path)) return path; // deja absolue
  if (path.startsWith('/api') && BACKEND_ROOT) {
    return `${BACKEND_ROOT}${path}`;
  }
  return path;
};

// Remplacant direct de window.fetch pour les appels API : reecrit l'URL.
export const apiFetch = (input, init) => {
  if (typeof input === 'string') return fetch(apiUrl(input), init);
  return fetch(input, init);
};

// Create axios instance
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Le module hors ligne s'abonne ici pour savoir, a chaque requete, si le
// serveur repond (evite un import circulaire api <-> offline).
const networkWatchers = new Set();
export const onApiNetworkResult = (cb) => { networkWatchers.add(cb); return () => networkWatchers.delete(cb); };
const reportNetwork = (ok) => networkWatchers.forEach((cb) => { try { cb(ok); } catch { /* ignore */ } });

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('authToken');
    if (token) {
      config.headers.Authorization = `Token ${token}`;
    }
    // Langue active de l'app (inscription, messages du serveur)
    const langue = localStorage.getItem('appLanguage');
    if (langue && !config.headers['Accept-Language']) {
      config.headers['Accept-Language'] = langue;
    }
    // Wifi sans internet, 3G saturee : sans delai maximal, une requete peut
    // tourner indefiniment et le formulaire ne bascule jamais en mode hors
    // ligne. Delai de 20 s pour les echanges courants ; les traitements longs
    // (IA, PDF, imports, rapports, fichiers) gardent leur propre duree.
    const long = /\/(ai|ai-|assistant|import|export|pdf|report|migration|ocr|scan|analy|generate|email|send)/i.test(config.url || '');
    if (!config.timeout && !long && !(config.data instanceof FormData) && config.responseType !== 'blob') {
      config.timeout = 20000;
    }
    // Pour FormData, ne pas définir Content-Type - le navigateur le fera automatiquement avec la boundary
    if (config.data instanceof FormData) {
      // Supprimer Content-Type pour laisser le navigateur le définir avec la boundary
      delete config.headers['Content-Type'];
    } else if (!config.headers['Content-Type']) {
      // Si pas de Content-Type défini et que ce n'est pas FormData, utiliser JSON par défaut
      config.headers['Content-Type'] = 'application/json';
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor to handle errors
api.interceptors.response.use(
  (response) => {
    reportNetwork(true);
    // Réglages de l'organisation enregistrés : la devise affichée partout se met à jour
    const { method, url = '' } = response.config || {};
    if (method && method !== 'get' && /organization\/settings|settings\/all/.test(url)) {
      window.dispatchEvent(new Event('currency-changed'));
    }
    return response;
  },
  (error) => {
    // Pas de reponse (reseau coupe, delai depasse) : le serveur est peut-etre
    // injoignable -> verification immediate de la connexion.
    if (!error.response && !axios.isCancel(error)) reportNetwork(false);
    else if (error.response) reportNetwork(true);
    if (error.response?.status === 401) {
      // Redirect to login if unauthorized. Les donnees hors ligne (et les envois
      // en attente) restent rangees sous l'utilisateur, pour son retour.
      localStorage.removeItem('authToken');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

// Auth API
export const authAPI = {
  login: (credentials) => api.post('/auth/token/', credentials),
  logout: () => {
    localStorage.removeItem('authToken');
    // Les donnees hors ligne restent rangees sous l'utilisateur, pour son retour.
    // La cle d'utilisateur est reecrite a chaque connexion (rememberOfflineUser).
    localStorage.removeItem('procura_offline_scope');
    return Promise.resolve();
  },
  getProfile: () => api.get('/auth/profile/'),
  forgotPassword: (email) => api.post('/auth/forgot-password/', { email }),
  resetPassword: ({ email, token, new_password }) =>
    api.post('/auth/reset-password/', { email, token, new_password }),
  // Web : `arg` est l'access_token (string).
  // Natif : `arg` est { idToken, accessToken } (idToken privilégié par le backend).
  googleLogin: (arg) => {
    if (arg && typeof arg === 'object') {
      return api.post('/auth/google/', {
        token: arg.accessToken || undefined,
        id_token: arg.idToken || undefined,
      });
    }
    return api.post('/auth/google/', { token: arg });
  },
};

// Suppliers API
export const suppliersAPI = {
  list: (params) => api.get('/suppliers/', { params }),
  get: (id) => api.get(`/suppliers/${id}/`),
  create: (data, config) => api.post('/suppliers/', data, config),
  update: (id, data) => api.patch(`/suppliers/${id}/`, data),
  delete: (id) => api.delete(`/suppliers/${id}/`),
  toggleStatus: (id) => api.post(`/suppliers/${id}/toggle_status/`),
  getStatistics: (id) => api.get(`/suppliers/${id}/statistics/`),
  exportCSV: () => api.get('/suppliers/export_csv/', { responseType: 'blob' }),
  quickCreate: (data) => api.post('/quick-create/supplier/', data),
};

// Purchase Orders API
export const purchaseOrdersAPI = {
  list: (params) => api.get('/purchase-orders/', { params }),
  get: (id) => api.get(`/purchase-orders/${id}/`),
  create: (data, config) => api.post('/purchase-orders/', data, config),
  update: (id, data) => api.patch(`/purchase-orders/${id}/`, data),
  delete: (id) => api.delete(`/purchase-orders/${id}/`),
  addItem: (id, item) => api.post(`/purchase-orders/${id}/add_item/`, item),
  approve: (id) => api.post(`/purchase-orders/${id}/approve/`),
  receive: (id) => api.post(`/purchase-orders/${id}/receive/`),
  convertToInvoice: (id) => api.post(`/purchase-orders/${id}/convert_to_invoice/`),
  sendEmail: (id, data) => api.post(`/purchase-orders/${id}/send/`, data),
  printPDF: (id) => api.get(`/purchase-orders/${id}/print_pdf/`, { responseType: 'blob' }),
};

// Invoices API
export const invoicesAPI = {
  list: (params) => api.get('/invoices/', { params }),
  get: (id) => api.get(`/invoices/${id}/`),
  create: (data, config) => api.post('/invoices/', data, config),
  update: (id, data) => api.patch(`/invoices/${id}/`, data),
  delete: (id) => api.delete(`/invoices/${id}/`),
  addItem: (id, item) => api.post(`/invoices/${id}/add_item/`, item),
  // Change seulement le statut (aucun e-mail) ; l'envoi par e-mail = sendEmail
  markSent: (id) => api.post(`/invoices/${id}/send/`, { mark_only: true }),
  send: (id, data) => api.post(`/invoices/${id}/send/`, data),
  sendEmail: (id, data) => api.post(`/invoices/${id}/send/`, data),
  markPaid: (id, data) => api.post(`/invoices/${id}/mark_paid/`, data),
  convertQuote: (id) => api.post(`/invoices/${id}/convert-to-invoice/`),
  getPayments: (id) => api.get(`/invoices/${id}/payments/`),
  addPayment: (id, data, config) => api.post(`/invoices/${id}/payments/`, data, config),
  deletePayment: (invoiceId, paymentId) => api.delete(`/invoices/${invoiceId}/payments/${paymentId}/`),
};

// Products API
// Outils de stock : scan, inventaires physiques, réception (apps/api/views_stock.py)
export const stockAPI = {
  scan: (code) => api.get('/stock/scan/', { params: { code } }),
  assignBarcode: (productId, barcode) => api.post('/stock/assign-barcode/', { product_id: productId, barcode }),
  inventories: () => api.get('/stock/inventories/'),
  startInventory: (data = {}) => api.post('/stock/inventories/', data),
  inventory: (id) => api.get(`/stock/inventories/${id}/`),
  count: (id, counts) => api.post(`/stock/inventories/${id}/count/`, { counts }),
  applyInventory: (id) => api.post(`/stock/inventories/${id}/apply/`),
  cancelInventory: (id) => api.post(`/stock/inventories/${id}/cancel/`),
  receive: (data) => api.post('/stock/receive/', data),
};

export const productsAPI = {
  list: (params) => api.get('/products/', { params }),
  get: (id) => api.get(`/products/${id}/`),
  create: (data, config) => api.post('/products/', data, config),
  update: (id, data) => api.patch(`/products/${id}/`, data),
  delete: (id) => api.delete(`/products/${id}/`),
  lowStock: () => api.get('/products/low_stock/'),
  stockAlerts: () => api.get('/products/stock_alerts/'),
  stockMovements: (id, params) => api.get(`/products/${id}/stock_movements/`, { params }),
  adjustStock: (id, data) => api.post(`/products/${id}/adjust_stock/`, data),
  reportLoss: (id, data) => api.post(`/products/${id}/report_loss/`, data),
  getStatistics: (id) => api.get(`/products/${id}/statistics/`),
  exportCSV: () => api.get('/products/export_csv/', { responseType: 'blob' }),
  quickCreate: (data) => api.post('/quick-create/product/', data),
};

// Product Batches API
export const productBatchesAPI = {
  list: (params) => api.get('/product-batches/', { params }),
  get: (id) => api.get(`/product-batches/${id}/`),
  create: (data) => api.post('/product-batches/', data),
  update: (id, data) => api.patch(`/product-batches/${id}/`, data),
  delete: (id) => api.delete(`/product-batches/${id}/`),
};

// Product Categories API
export const productCategoriesAPI = {
  list: (params) => api.get('/product-categories/', { params }),
  get: (id) => api.get(`/product-categories/${id}/`),
  create: (data) => api.post('/product-categories/', data),
  update: (id, data) => api.patch(`/product-categories/${id}/`, data),
  delete: (id) => api.delete(`/product-categories/${id}/`),
};

// Warehouses API
export const warehousesAPI = {
  list: (params) => api.get('/warehouses/', { params }),
  get: (id) => api.get(`/warehouses/${id}/`),
  create: (data) => api.post('/warehouses/', data),
  update: (id, data) => api.patch(`/warehouses/${id}/`, data),
  delete: (id) => api.delete(`/warehouses/${id}/`),
};

// Clients API
export const clientsAPI = {
  list: (params) => api.get('/clients/', { params }),
  get: (id) => api.get(`/clients/${id}/`),
  create: (data, config) => api.post('/clients/', data, config),
  update: (id, data) => api.patch(`/clients/${id}/`, data),
  delete: (id) => api.delete(`/clients/${id}/`),
  getStatistics: (id) => api.get(`/clients/${id}/statistics/`),
  exportCSV: () => api.get('/clients/export_csv/', { responseType: 'blob' }),
  quickCreate: (data) => api.post('/quick-create/client/', data),
};

// Dashboard API
export const dashboardAPI = {
  getStats: () => api.get('/dashboard/stats/'),
  getRecentActivity: () => api.get('/dashboard/recent/'),
};

// AI Chat API
// Purchase Orders Price History
export const getPriceHistory = (params) => api.get('/purchase-orders/items/price-history/', { params });

export const aiChatAPI = {
  sendMessage: (data) => api.post('/ai/chat/', data),
  // Chat streaming (SSE sur POST) : la boucle agentique émet des événements
  // JSON (status / text_delta / thought / tool_start / tool_result / chart /
  // done / error) consommés au fil de l'eau via fetch + ReadableStream
  // (EventSource ne supporte ni POST ni le header Authorization).
  // Résout avec l'événement 'done' ; rejette si le flux échoue avant.
  streamMessage: async (data, { onEvent, signal } = {}) => {
    const token = localStorage.getItem('authToken');
    const response = await fetch(`${API_BASE_URL}/ai/chat/stream/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Token ${token}` } : {}),
      },
      body: JSON.stringify(data),
      signal,
    });

    if (!response.ok) {
      let payload = null;
      try { payload = await response.json(); } catch { /* flux non-JSON */ }
      const error = new Error(payload?.message || `HTTP ${response.status}`);
      error.status = response.status;
      error.payload = payload;
      throw error;
    }
    if (!response.body) throw new Error('Streaming non supporté par ce navigateur');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let doneEvent = null;

    const dispatch = (rawBlock) => {
      const dataLines = rawBlock
        .split('\n')
        .filter((l) => l.startsWith('data: '))
        .map((l) => l.slice(6));
      if (!dataLines.length) return;
      try {
        const event = JSON.parse(dataLines.join('\n'));
        if (event.type === 'done') doneEvent = event;
        onEvent?.(event);
      } catch { /* bloc partiel/corrompu : ignoré */ }
    };

    // Les événements SSE sont séparés par une ligne vide (\n\n).
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop();
      blocks.forEach(dispatch);
    }
    if (buffer.trim()) dispatch(buffer);

    if (!doneEvent) throw new Error('Flux interrompu avant la fin de la réponse');
    return doneEvent;
  },
  generateText: (prompt, maxTokens = 4000) => api.post('/ai/generate/', { prompt, max_tokens: maxTokens }),
  getHistory: () => api.get('/ai/conversations/'),
  getConversation: (id) => api.get(`/ai/conversations/${id}/`),
  deleteConversation: (id) => api.delete(`/ai/conversations/${id}/`),
  sendMessageFeedback: (messageId, rating, comment = '') =>
    api.post(`/ai/messages/${messageId}/feedback/`, { rating, comment }),
  removeMessageFeedback: (messageId) => api.delete(`/ai/messages/${messageId}/feedback/`),
  analyzeDocument: (data) => api.post('/ai/analyze-document/', data),
  getQuickActions: (category = null) => {
    const params = category ? { category } : {};
    return api.get('/ai/quick-actions/', { params });
  },
  // Generic get method for AI endpoints
  get: (url) => api.get(`/ai${url}`),
  post: (url, data) => api.post(`/ai${url}`, data),
  patch: (url, data) => api.patch(`/ai${url}`, data),
  // Specific methods
  getUsageSummary: () => api.get('/ai/usage/summary/'),
  getSuggestions: () => api.get('/ai/suggestions/'),
  getNotifications: (unreadOnly = true) => api.get(`/ai/notifications/?unread_only=${unreadOnly}`),
  getNotificationsCount: () => api.get('/ai/notifications/count/'),
  markNotificationRead: (id) => api.post(`/ai/notifications/${id}/mark-read/`),
  getPushVapidKey: () => api.get('/ai/push/vapid-key/'),
  subscribePush: (data) => api.post('/ai/push/subscribe/', data),
  unsubscribePush: (endpoint) => api.post('/ai/push/unsubscribe/', { endpoint }),
  getPushPreferences: () => api.get('/ai/push/preferences/'),
  updatePushPreferences: (prefs) => api.put('/ai/push/preferences/', prefs),
  getSmartAlerts: () => api.get('/ai/smart-alerts/'),
  getImportReviews: (status = 'pending') => api.get(`/ai/import-reviews/?status=${status}`),
  getImportReview: (id) => api.get(`/ai/import-reviews/${id}/`),
  approveImportReview: (id) => api.post(`/ai/import-reviews/${id}/approve/`),
  rejectImportReview: (id) => api.post(`/ai/import-reviews/${id}/reject/`),
  updateImportReview: (id, data) => api.patch(`/ai/import-reviews/${id}/`, data),
  // Proactive Conversations
  getProactiveConversations: () => api.get('/ai/proactive-conversations/'),
  acceptProactiveConversation: (id) => api.post(`/ai/proactive-conversations/${id}/accept/`),
  dismissProactiveConversation: (id) => api.post(`/ai/proactive-conversations/${id}/dismiss/`),
};

// Contracts API
export const contractsAPI = {
  list: (params) => api.get('/contracts/', { params }),
  get: (id) => api.get(`/contracts/${id}/`),
  create: (data) => api.post('/contracts/', data),
  update: (id, data) => api.patch(`/contracts/${id}/`, data),
  delete: (id) => api.delete(`/contracts/${id}/`),
  approve: (id, notes) => api.post(`/contracts/${id}/approve/`, { notes }),
  activate: (id) => api.post(`/contracts/${id}/activate/`),
  terminate: (id) => api.post(`/contracts/${id}/terminate/`),
  generateInvoice: (id) => api.post(`/contracts/${id}/generate-invoice/`),
  analyzeExternal: (data) => api.post('/contracts/analyze-external/', data),
  renew: (id, data) => api.post(`/contracts/${id}/renew/`, data),
  exportPDF: (id, data) => api.post(`/contracts/${id}/pdf-report/`, data, { responseType: 'blob' }),
  exportWord: (id, data) => api.post(`/contracts/${id}/word-report/`, data, { responseType: 'blob' }),
  sendEmail: (id, data) => api.post(`/contracts/${id}/send-email/`, data),
  uploadSignedPdf: (id, file) => {
    const formData = new FormData();
    formData.append('signed_pdf', file);
    return api.post(`/contracts/${id}/upload-signed-pdf/`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  updateSignatures: (id, data) => api.patch(`/contracts/${id}/update-signatures/`, data),
  extractClauses: (id, contractText, language = 'fr') =>
    api.post(`/contracts/${id}/extract_clauses/`, {
      contract_text: contractText,
      language,
    }),
  statistics: () => api.get('/contracts/statistics/'),

  // Sections (génération IA section par section)
  sectionDefinitions: (contractType, context = {}) => api.get('/contracts/section-definitions/', { params: { contract_type: contractType, ...context } }),
  generateSection: (data) => api.post('/contracts/generate-section/', data),
  generateAllSections: (data) => api.post('/contracts/generate-all-sections/', data),
  sections: {
    list: (params) => api.get('/contracts/sections/', { params }),
    get: (id) => api.get(`/contracts/sections/${id}/`),
    create: (data) => api.post('/contracts/sections/', data),
    update: (id, data) => api.patch(`/contracts/sections/${id}/`, data),
    delete: (id) => api.delete(`/contracts/sections/${id}/`),
  },

  // Clauses
  clauses: {
    list: (params) => api.get('/contracts/clauses/', { params }),
    get: (id) => api.get(`/contracts/clauses/${id}/`),
    create: (data) => api.post('/contracts/clauses/', data),
    update: (id, data) => api.patch(`/contracts/clauses/${id}/`, data),
    delete: (id) => api.delete(`/contracts/clauses/${id}/`),
    verify: (id) => api.post(`/contracts/clauses/${id}/verify/`),
    analyzeRisk: (id, language = 'fr') =>
      api.post(`/contracts/clauses/${id}/analyze_risk/`, { language }),
  },

  // Milestones
  milestones: {
    list: (params) => api.get('/contracts/milestones/', { params }),
    get: (id) => api.get(`/contracts/milestones/${id}/`),
    create: (data) => api.post('/contracts/milestones/', data),
    update: (id, data) => api.patch(`/contracts/milestones/${id}/`, data),
    delete: (id) => api.delete(`/contracts/milestones/${id}/`),
    complete: (id) => api.post(`/contracts/milestones/${id}/complete/`),
  },

  // Documents
  documents: {
    list: (params) => api.get('/contracts/documents/', { params }),
    get: (id) => api.get(`/contracts/documents/${id}/`),
    create: (data) => {
      const formData = new FormData();
      Object.keys(data).forEach((key) => {
        formData.append(key, data[key]);
      });
      return api.post('/contracts/documents/', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    delete: (id) => api.delete(`/contracts/documents/${id}/`),
  },

  // Templates
  templates: {
    list: (params) => api.get('/contracts/templates/', { params }),
    get: (id) => api.get(`/contracts/templates/${id}/`),
    create: (data) => api.post('/contracts/templates/', data),
    update: (id, data) => api.patch(`/contracts/templates/${id}/`, data),
    delete: (id) => api.delete(`/contracts/templates/${id}/`),
    generateDocument: (id, data) => api.post(`/contracts/templates/${id}/generate_document/`, data),
  },
};

// E-Sourcing API
export const eSourcingAPI = {
  // Sourcing Events
  events: {
    list: (params) => api.get('/e-sourcing/events/', { params }),
    get: (id) => api.get(`/e-sourcing/events/${id}/`),
    create: (data) => api.post('/e-sourcing/events/', data),
    update: (id, data) => api.patch(`/e-sourcing/events/${id}/`, data),
    delete: (id) => api.delete(`/e-sourcing/events/${id}/`),
    publish: (id) => api.post(`/e-sourcing/events/${id}/publish/`),
    close: (id) => api.post(`/e-sourcing/events/${id}/close/`),
    cancel: (id) => api.post(`/e-sourcing/events/${id}/cancel/`),
    compareBids: (id) => api.get(`/e-sourcing/events/${id}/compare_bids/`),
    statistics: (id) => api.get(`/e-sourcing/events/${id}/statistics/`),
  },

  // Supplier Bids
  bids: {
    list: (params) => api.get('/e-sourcing/bids/', { params }),
    get: (id) => api.get(`/e-sourcing/bids/${id}/`),
    create: (data) => api.post('/e-sourcing/bids/', data),
    update: (id, data) => api.patch(`/e-sourcing/bids/${id}/`, data),
    delete: (id) => api.delete(`/e-sourcing/bids/${id}/`),
    submit: (id) => api.post(`/e-sourcing/bids/${id}/submit/`),
    withdraw: (id) => api.post(`/e-sourcing/bids/${id}/withdraw/`),
    evaluate: (id, data) => api.post(`/e-sourcing/bids/${id}/evaluate/`, data),
    award: (id) => api.post(`/e-sourcing/bids/${id}/award/`),
  },

  // Supplier Invitations
  invitations: {
    list: (params) => api.get('/e-sourcing/invitations/', { params }),
    get: (id) => api.get(`/e-sourcing/invitations/${id}/`),
    create: (data) => api.post('/e-sourcing/invitations/', data),
    delete: (id) => api.delete(`/e-sourcing/invitations/${id}/`),
    send: (id) => api.post(`/e-sourcing/invitations/${id}/send/`),
    markViewed: (id) => api.post(`/e-sourcing/invitations/${id}/mark_viewed/`),
    decline: (id, reason) => api.post(`/e-sourcing/invitations/${id}/decline/`, { decline_reason: reason }),
  },

  // Bid Items
  bidItems: {
    list: (params) => api.get('/e-sourcing/bid-items/', { params }),
    get: (id) => api.get(`/e-sourcing/bid-items/${id}/`),
    create: (data) => api.post('/e-sourcing/bid-items/', data),
    update: (id, data) => api.patch(`/e-sourcing/bid-items/${id}/`, data),
    delete: (id) => api.delete(`/e-sourcing/bid-items/${id}/`),
  },
};

// Data Migration API
export const migrationAPI = {
  list: (params) => {
    console.log(' Liste des jobs - URL:', `${api.defaults.baseURL}/migration/jobs/`);
    return api.get('/migration/jobs/', { params });
  },
  get: (id) => {
    console.log(' Get job - URL:', `${api.defaults.baseURL}/migration/jobs/${id}/`);
    return api.get(`/migration/jobs/${id}/`);
  },
  create: (data) => {
    const formData = new FormData();
    Object.keys(data).forEach((key) => {
      const value = data[key];
      // Ne pas ajouter les valeurs null ou undefined
      if (value !== null && value !== undefined) {
        // Convertir les booléens en strings pour FormData
        if (typeof value === 'boolean') {
          formData.append(key, value ? 'true' : 'false');
        } else {
          formData.append(key, value);
        }
      }
    });

    // Log pour debug
    console.log(' Création job - URL:', `${api.defaults.baseURL}/migration/jobs/`);
    console.log(' FormData keys:', Array.from(formData.keys()));

    return api.post('/migration/jobs/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).catch((error) => {
      console.error(' Erreur API create:', {
        url: error.config?.url,
        method: error.config?.method,
        status: error.response?.status,
        statusText: error.response?.statusText,
        data: error.response?.data,
        message: error.message,
      });
      throw error;
    });
  },
  preview: (id) => {
    console.log(' Preview job - URL:', `${api.defaults.baseURL}/migration/jobs/${id}/preview/`);
    return api.post(`/migration/jobs/${id}/preview/`, {}, {
      headers: { 'Content-Type': 'application/json' }
    });
  },
  configure: (id, config) => {
    console.log(' Configure job - URL:', `${api.defaults.baseURL}/migration/jobs/${id}/configure/`);
    console.log(' Config data:', config);
    return api.post(`/migration/jobs/${id}/configure/`, config, {
      headers: { 'Content-Type': 'application/json' }
    }).catch((error) => {
      console.error(' Erreur API configure:', {
        url: error.config?.url,
        method: error.config?.method,
        status: error.response?.status,
        statusText: error.response?.statusText,
        data: error.response?.data,
        headers: error.config?.headers,
      });
      throw error;
    });
  },
  start: (id) => {
    console.log(' Start job - URL:', `${api.defaults.baseURL}/migration/jobs/${id}/start/`);
    return api.post(`/migration/jobs/${id}/start/`, {}, {
      headers: { 'Content-Type': 'application/json' }
    });
  },
  cancel: (id) => api.post(`/migration/jobs/${id}/cancel/`, {}, {
    headers: { 'Content-Type': 'application/json' }
  }),
  logs: (id) => api.get(`/migration/jobs/${id}/logs/`),
};

// QuickBooks API
export const quickbooksAPI = {
  getAuthUrl: () => api.get('/migration/quickbooks/auth-url/'),
  getStatus: () => api.get('/migration/quickbooks/status/'),
  disconnect: () => api.post('/migration/quickbooks/disconnect/'),
  testConnection: () => api.post('/migration/quickbooks/test/'),
  previewData: (entityType) => api.get('/migration/quickbooks/preview/', {
    params: { entity_type: entityType }
  }),
};

export default api;