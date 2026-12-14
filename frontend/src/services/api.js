import axios from 'axios';
import { storeReadCache } from '../db/offlineDb';

// TTL du cache par préfixe d'URL (en secondes)
const CACHE_TTL_MAP = [
  { prefix: '/healthcare/patients', ttl: 7200 },
  { prefix: '/pharmacy/medications', ttl: 7200 },
  { prefix: '/laboratory/tests', ttl: 7200 },
  { prefix: '/laboratory/orders', ttl: 300 },
  { prefix: '/laboratory/categories', ttl: 7200 },
  { prefix: '/healthcare/consultations', ttl: 300 },
  { prefix: '/invoices', ttl: 300 },
  { prefix: '/clients', ttl: 3600 },
];

function getCacheTTL(url) {
  for (const { prefix, ttl } of CACHE_TTL_MAP) {
    if (url.includes(prefix)) return ttl;
  }
  return null; // ne pas mettre en cache
}

// Configuration de l'URL de base de l'API
// L'URL du backend est définie dans vite.config.js (VITE_BACKEND_URL)
// En production: utilise l'URL complète du backend
// En développement: utilise l'URL relative (le proxy Vite s'en charge)
const getApiBaseUrl = () => {
  // Utiliser l'URL du backend définie dans vite.config.js
  const backendUrl = import.meta.env.VITE_BACKEND_URL;

  if (backendUrl) {
    // Si une URL complète est fournie, l'utiliser avec /api/v1
    return `${backendUrl}/api/v1`;
  }

  // Sinon, utiliser l'URL relative (pour le proxy nginx/CloudPanel ou Vite)
  return '/api/v1';
};

const API_BASE_URL = getApiBaseUrl();

// Create axios instance
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('authToken');
    if (token) {
      config.headers.Authorization = `Token ${token}`;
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
    // Mise en cache des réponses GET pour les modules prioritaires
    if (response.config.method === 'get') {
      const url = response.config.url || '';
      const ttl = getCacheTTL(url);
      if (ttl) {
        const params = response.config.params
          ? '?' + new URLSearchParams(response.config.params).toString()
          : '';
        const cacheKey = url + params;
        storeReadCache(cacheKey, response.data, ttl).catch(() => {});
      }
    }
    return response;
  },
  (error) => {
    if (error.response?.status === 401) {
      // Redirect to login if unauthorized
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
    return Promise.resolve();
  },
  getProfile: () => api.get('/accounts/profile/'),
  googleLogin: (token) => api.post('/auth/google/', { token }),
  // User & Permission Management
  getUsers: () => api.get('/accounts/organization/users/'),
  createUser: (data) => api.post('/accounts/organization/users/', data),
  updateUser: (id, data) => api.put(`/accounts/organization/users/${id}/`, data),
  deleteUser: (id) => api.delete(`/accounts/organization/users/${id}/`),
  getUserPermissions: (id) => api.get(`/accounts/organization/users/${id}/permissions/`),
  getPermissionCatalog: () => api.get('/accounts/permission-catalog/'),
  updateUserPermissions: (id, data) => api.put(`/accounts/organization/users/${id}/permissions/`, data),
  // Preferences
  updatePreferences: (data) => api.put('/accounts/preferences/', data),
  // Email Configuration
  getEmailConfig: () => api.get('/accounts/email-config/'),
  saveEmailConfig: (data, isNew = false) => isNew ? api.post('/accounts/email-config/', data) : api.patch('/accounts/email-config/', data),
  testEmailConfig: (data) => api.post('/accounts/email-config/test/', data),
  verifyEmailConfig: () => api.post('/accounts/email-config/verify/'),
  // Organization Settings
  getOrganizationSettings: () => api.get('/accounts/organization/settings/'),
  updateOrganizationSettings: (data) => {
    // Check if it's FormData for logo upload
    if (data instanceof FormData) {
      return api.post('/accounts/organization/settings/', data);
    }
    return api.put('/accounts/organization/settings/', data);
  },
};

// Suppliers API
export const suppliersAPI = {
  list: (params) => api.get('/suppliers/', { params }),
  get: (id) => api.get(`/suppliers/${id}/`),
  create: (data) => api.post('/suppliers/', data),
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
  create: (data) => api.post('/purchase-orders/', data),
  update: (id, data) => api.patch(`/purchase-orders/${id}/`, data),
  delete: (id) => api.delete(`/purchase-orders/${id}/`),
  addItem: (id, item) => api.post(`/purchase-orders/${id}/add_item/`, item),
  approve: (id) => api.post(`/purchase-orders/${id}/approve/`),
  receive: (id) => api.post(`/purchase-orders/${id}/receive/`),
  sendEmail: (id, data) => api.post(`/purchase-orders/${id}/send/`, data),
  printPDF: (id) => api.get(`/purchase-orders/${id}/print_pdf/`, { responseType: 'blob' }),
};

// Analytics API — journal d'audit généraliste (achats, fournisseurs, ...)
export const analyticsAPI = {
  getActivityLogs: (params) => api.get('/analytics/activity-logs/', { params }),
};

// Invoices API
export const invoicesAPI = {
  list: (params) => api.get('/invoices/', { params }),
  get: (id) => api.get(`/invoices/${id}/`),
  create: (data) => api.post('/invoices/', data),
  update: (id, data) => api.patch(`/invoices/${id}/`, data),
  delete: (id) => api.delete(`/invoices/${id}/`),
  addItem: (id, item) => api.post(`/invoices/${id}/add_item/`, item),
  send: (id, data) => api.post(`/invoices/${id}/send/`, data),
  sendEmail: (id, data) => api.post(`/invoices/${id}/send/`, data),
  markPaid: (id, data) => api.post(`/invoices/${id}/mark_paid/`, data),
  deletePayment: (id, paymentId) => api.post(`/invoices/${id}/delete_payment/`, { payment_id: paymentId }),
  getReceiptPDF: (id) => api.get(`/invoices/${id}/receipt/`, { responseType: 'blob' }),
  getPDF: (id) => api.get(`/invoices/${id}/pdf/`, { responseType: 'blob' }),
  togglePrivilegeCard: (id, data) => api.post(`/invoices/${id}/toggle_privilege_card/`, data),
  // Factures voisines, pour les boutons precedent / suivant du detail
  neighbors: (id) => api.get(`/invoices/${id}/neighbors/`),
};

// Products API
export const productsAPI = {
  list: (params) => api.get('/products/', { params }),
  get: (id) => api.get(`/products/${id}/`),
  create: (data) => api.post('/products/', data),
  update: (id, data) => api.patch(`/products/${id}/`, data),
  delete: (id) => api.delete(`/products/${id}/`),
  lowStock: () => api.get('/products/low_stock/'),
  stockAlerts: () => api.get('/products/stock_alerts/'),
  stockMovements: (id, params) => api.get(`/products/${id}/stock_movements/`, { params }),
  adjustStock: (id, data) => api.post(`/products/${id}/adjust_stock/`, data),
  reportLoss: (id, data) => api.post(`/products/${id}/report_loss/`, data),
  applyInventory: (data) => api.post('/products/apply-inventory/', data),
  getInventoryBatches: () => api.get('/products/inventory-batches/'),
  receiveGoods: (data) => api.post('/products/receive-goods/', data),
  scanCode: (code) => api.get('/products/scan/', { params: { code } }),
  printLabels: (data) => api.post('/products/labels/', data, { responseType: 'blob' }),
  cancelMovement: (movementId) => api.delete(`/stock-movements/${movementId}/cancel/`),
  getBatchStats: () => api.get('/products/batch_stats/'),
  getStockSummary: () => api.get('/products/stock_summary/'),
  getExpiredReport: () => api.get('/products/expired_report/'),
  getStatistics: (id) => api.get(`/products/${id}/statistics/`),
  exportCSV: () => api.get('/products/export_csv/', { responseType: 'blob' }),
  exportExcel: () => api.get('/products/export_csv/', { responseType: 'blob' }),
  quickCreate: (data) => api.post('/quick-create/product/', data),
  createBatch: (productId, data) => api.post(`/products/${productId}/batches/`, data),
  getBatches: (productId) => api.get(`/products/${productId}/batches/`),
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
  create: (data) => api.post('/clients/', data),
  update: (id, data) => api.patch(`/clients/${id}/`, data),
  delete: (id) => api.delete(`/clients/${id}/`),
  balances: () => api.get('/clients/balances/'),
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
export const aiChatAPI = {
  sendMessage: (data) => api.post('/ai/chat/', data),
  getHistory: () => api.get('/ai/conversations/'),
  getConversation: (id) => api.get(`/ai/conversations/${id}/`),
  deleteConversation: (id) => api.delete(`/ai/conversations/${id}/`),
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

// Core API
export const coreAPI = {
  getModuleCounts: () => api.get('/core/module-counts/'),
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
  renew: (id, data) => api.post(`/contracts/${id}/renew/`, data),
  extractClauses: (id, contractText, language = 'fr') =>
    api.post(`/contracts/${id}/extract_clauses/`, {
      contract_text: contractText,
      language,
    }),
  statistics: () => api.get('/contracts/statistics/'),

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
    console.log('📋 Liste des jobs - URL:', `${api.defaults.baseURL}/migration/jobs/`);
    return api.get('/migration/jobs/', { params });
  },
  get: (id) => {
    console.log('📄 Get job - URL:', `${api.defaults.baseURL}/migration/jobs/${id}/`);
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
    console.log('📤 Création job - URL:', `${api.defaults.baseURL}/migration/jobs/`);
    console.log('📤 FormData keys:', Array.from(formData.keys()));

    return api.post('/migration/jobs/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).catch((error) => {
      console.error('❌ Erreur API create:', {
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
    console.log('📊 Preview job - URL:', `${api.defaults.baseURL}/migration/jobs/${id}/preview/`);
    return api.post(`/migration/jobs/${id}/preview/`, {}, {
      headers: { 'Content-Type': 'application/json' }
    });
  },
  configure: (id, config) => {
    console.log('⚙️ Configure job - URL:', `${api.defaults.baseURL}/migration/jobs/${id}/configure/`);
    console.log('⚙️ Config data:', config);
    return api.post(`/migration/jobs/${id}/configure/`, config, {
      headers: { 'Content-Type': 'application/json' }
    }).catch((error) => {
      console.error('❌ Erreur API configure:', {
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
    console.log('🚀 Start job - URL:', `${api.defaults.baseURL}/migration/jobs/${id}/start/`);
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