import React, { useMemo, createContext, useContext, useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider, createTheme, CssBaseline } from '@mui/material';
import { SnackbarProvider } from 'notistack';
import { Provider, useDispatch } from 'react-redux';
import { store } from './store/store';
import { ModuleProvider } from './contexts/ModuleContext';
import { SharedElementProvider } from './contexts/SharedElementContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { I18nextProvider } from 'react-i18next';
import i18n from './i18n/config';
import { fetchSettings } from './store/slices/settingsSlice';
import { authAPI } from './services/api';

// Layouts
import MainLayout from './layouts/MainLayout';
import AuthLayout from './layouts/AuthLayout';

// Pages
import Login from './pages/auth/Login';
import Dashboard from './pages/Dashboard';

// Healthcare Analytics (kept pages - have unique content)
import ExamStatusAnalytics from './pages/healthcare/analytics/ExamStatusAnalytics';
import ExamTypesAnalytics from './pages/healthcare/analytics/ExamTypesAnalytics';
import RevenueAnalyticsDashboard from './pages/healthcare/analytics/RevenueAnalyticsDashboard';
import PrescriberAnalyticsPage from './pages/healthcare/analytics/PrescriberAnalyticsPage';
import PrescriberList from './pages/healthcare/laboratory/PrescriberList';
import SubcontractorList from './pages/healthcare/laboratory/SubcontractorList';
import SubcontractorDetail from './pages/healthcare/laboratory/SubcontractorDetail';
import SubcontractorPrices from './pages/healthcare/laboratory/SubcontractorPrices';
import SubcontractorStats from './pages/healthcare/laboratory/SubcontractorStats';
import SubcontractorOrderBatch from './pages/healthcare/laboratory/SubcontractorOrderBatch';
import SubcontractorPatients from './pages/healthcare/laboratory/SubcontractorPatients';
import SubcontractorDefaultPrices from './pages/healthcare/laboratory/SubcontractorDefaultPrices';
import LabAuditLog from './pages/healthcare/laboratory/LabAuditLog';
import LabExamStats from './pages/healthcare/laboratory/LabExamStats';

// Inventory Analytics
import ReorderAnalytics from './pages/inventory/analytics/ReorderAnalytics';
import StockoutRiskAnalytics from './pages/inventory/analytics/StockoutRiskAnalytics';
import RiskProductsAnalytics from './pages/inventory/analytics/RiskProductsAnalytics';
import MovementAnalytics from './pages/inventory/analytics/MovementAnalytics';
import ExpiredInventoryReport from './pages/inventory/analytics/ExpiredInventoryReport';
import StockAnalytics from './pages/analytics/StockAnalytics';
import Suppliers from './pages/suppliers/Suppliers';
import SupplierDetail from './pages/suppliers/SupplierDetail';
import SupplierForm from './pages/suppliers/SupplierForm';
import PurchaseOrders from './pages/purchase-orders/PurchaseOrders';
import PurchaseOrderDetail from './pages/purchase-orders/PurchaseOrderDetail';
import PurchaseOrderForm from './pages/purchase-orders/PurchaseOrderForm';
import PurchaseOrderAuditLog from './pages/purchase-orders/PurchaseOrderAuditLog';
import Invoices from './pages/invoices/Invoices';
import InvoiceDetail from './pages/invoices/InvoiceDetail';
import InvoiceForm from './pages/invoices/InvoiceForm';
import Products from './pages/products/Products';
import ProductDetail from './pages/products/ProductDetail';
import ProductBatches from './pages/products/ProductBatches';
import ProductForm from './pages/products/ProductForm';
import StockInventory from './pages/products/StockInventory';
import StockReception from './pages/products/StockReception';
import StockLabels from './pages/products/StockLabels';
import StockScan from './pages/products/StockScan';

// New Analytics Pages
import WilsonEOQAnalytics from './pages/inventory/analytics/WilsonEOQAnalytics';
import PredictiveRestockPage from './pages/inventory/analytics/PredictiveRestockPage';
import ConsumptionStatsPage from './pages/inventory/analytics/ConsumptionStatsPage';
import MarginAnalytics from './pages/inventory/analytics/MarginAnalytics';
import Clients from './pages/clients/Clients';
import ClientDetail from './pages/clients/ClientDetail';
import ClientForm from './pages/clients/ClientForm';
import AIChat from './pages/ai-chat/AIChat';
import ImportReviews from './pages/ai-chat/ImportReviews';
import DocumentImport from './pages/ai-chat/DocumentImport';
import Settings from './pages/settings/Settings';
import UserManagement from './pages/settings/UserManagement';
import SupportTicketsAdmin from './pages/settings/SupportTicketsAdmin';
import MyTickets from './pages/support/MyTickets';
import WeeklyReportSettings from './pages/settings/WeeklyReportSettings';
import MigrationJobs from './pages/migration/MigrationJobs';
import MigrationWizard from './pages/migration/MigrationWizard';
import DataImportPage from './pages/settings/DataImportPage';
import ErpNextExport from './pages/settings/ErpNextExport';
import Pricing from './pages/Pricing';
import Register from './pages/auth/Register';
import LoginEnhanced from './pages/auth/LoginEnhanced';
import OnboardingSetup from './pages/auth/OnboardingSetup';
import Help from './pages/Help';
import FAQ from './pages/FAQ';
import KeyboardShortcuts from './pages/KeyboardShortcuts';
import Support from './pages/Support';

// Accounting Pages
import AccountingDashboard from './pages/accounting/AccountingDashboard';
import ChartOfAccounts from './pages/accounting/ChartOfAccounts';
import Journals from './pages/accounting/Journals';
import JournalEntries from './pages/accounting/JournalEntries';
import JournalEntryForm from './pages/accounting/JournalEntryForm';
import JournalEntryDetail from './pages/accounting/JournalEntryDetail';
import TrialBalance from './pages/accounting/TrialBalance';
import GeneralLedger from './pages/accounting/GeneralLedger';
import IncomeStatement from './pages/accounting/IncomeStatement';
import BalanceSheet from './pages/accounting/BalanceSheet';
import SIG from './pages/accounting/SIG';

// Healthcare Pages
import PatientList from './pages/healthcare/patients/PatientList';
import PatientForm from './pages/healthcare/patients/PatientForm';
import PatientDetail from './pages/healthcare/patients/PatientDetail';
import PrivilegeCardUsageHistory from './pages/healthcare/patients/PrivilegeCardUsageHistory';
import VisitForm from './pages/healthcare/patients/VisitForm';
import VisitsDashboard from './pages/healthcare/reception/ReceptionDashboard';
import LabOrderList from './pages/healthcare/laboratory/LabOrderList';
import LabOrderDetail from './pages/healthcare/laboratory/LabOrderDetail';
import LabOrderForm from './pages/healthcare/laboratory/LabOrderForm';
import LabOrderDispatch from './pages/healthcare/laboratory/LabOrderDispatch';
import LabTestCatalog from './pages/healthcare/laboratory/LabTestCatalog';
import LabPanelCatalog from './pages/healthcare/laboratory/LabPanelCatalog';
import LabQueueDashboard from './pages/healthcare/laboratory/LabQueueDashboard';
import OpenedReagents from './pages/healthcare/laboratory/OpenedReagents';
import ImagingOrderList from './pages/healthcare/imaging/ImagingOrderList';
import ImagingOrderForm from './pages/healthcare/imaging/ImagingOrderForm';
import ImagingOrderDetail from './pages/healthcare/imaging/ImagingOrderDetail';
import ImagingExamCatalog from './pages/healthcare/imaging/ImagingExamCatalog';
import ImagingSubcontractorBatchOrder from './pages/healthcare/imaging/ImagingSubcontractorBatchOrder';
import PregnancyList from './pages/healthcare/maternity/PregnancyList';
import PregnancyForm from './pages/healthcare/maternity/PregnancyForm';
import PregnancyDetail from './pages/healthcare/maternity/PregnancyDetail';
import VaccineTypeCatalog from './pages/healthcare/vaccination/VaccineTypeCatalog';
import VaccinationHome from './pages/healthcare/vaccination/VaccinationHome';
import SuiviPatients from './pages/crm/SuiviPatients';
import DispensingList from './pages/healthcare/pharmacy/DispensingList';
import DispensingForm from './pages/healthcare/pharmacy/DispensingForm';
import DispensingDetail from './pages/healthcare/pharmacy/DispensingDetail';
import ConsultationList from './pages/healthcare/consultations/ConsultationList';
import ConsultationForm from './pages/healthcare/consultations/ConsultationForm';
import ConsultationDetail from './pages/healthcare/consultations/ConsultationDetail';
import HospitalizationList from './pages/healthcare/hospitalizations/HospitalizationList';
import HospitalizationForm from './pages/healthcare/hospitalizations/HospitalizationForm';
import HospitalizationDetail from './pages/healthcare/hospitalizations/HospitalizationDetail';
import MedicalDocumentList from './pages/healthcare/medical-documents/MedicalDocumentList';
import MedicalDocumentForm from './pages/healthcare/medical-documents/MedicalDocumentForm';
import DocumentManager from './pages/admin/DocumentManager';
import CouponManager from './pages/admin/CouponManager';

// Guards
import PrivateRoute from './components/guards/PrivateRoute';
import ModuleRoute from './components/guards/ModuleRoute';
import AnalyticsRoute from './components/guards/AnalyticsRoute';
import AccountingRoute from './components/guards/AccountingRoute';
import BootShell from './components/BootShell';
import NotFound from './pages/NotFound';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { frFR } from '@mui/x-date-pickers/locales';
import 'dayjs/locale/fr';
import BorisRoute from './components/guards/BorisRoute';
import HomeRedirect from './components/HomeRedirect';

// PWA
import PWAInstallPrompt from './components/PWAInstallPrompt';

// AdSense
import { AdSenseScript } from './components/AdSense';

// Theme Context for dark mode
export const ColorModeContext = createContext({
  toggleColorMode: () => { },
  mode: 'light'
});

export const useColorMode = () => useContext(ColorModeContext);

// Get design tokens based on mode
// Langage visuel Procura Santé : sobre et compact.
// - un seul bleu d'action (#2563eb), le reste en gris ardoise (slate)
// - surfaces plates : filet 1px #e2e8f0, pas d'ombre portée, pas de dégradé
// - rayons courts : unité 4px (cartes 6px maximum)
// - densité serrée pour les tableaux, champs et boutons
const SLATE = {
  50: '#f8fafc', 100: '#f1f5f9', 200: '#e2e8f0', 300: '#cbd5e1', 400: '#94a3b8',
  500: '#64748b', 600: '#475569', 700: '#334155', 800: '#1e293b', 900: '#0f172a',
};

const getDesignTokens = (mode) => {
  const light = mode === 'light';
  const border = light ? SLATE[200] : 'rgba(255, 255, 255, 0.08)';
  const borderStrong = light ? SLATE[300] : 'rgba(255, 255, 255, 0.16)';
  const surface = light ? '#ffffff' : '#111827';
  const subtle = light ? SLATE[50] : '#0b1220';
  const primary = light ? '#2563eb' : '#3b82f6';
  const primaryTint = light ? 'rgba(37, 99, 235, 0.08)' : 'rgba(59, 130, 246, 0.16)';
  const hover = light ? 'rgba(15, 23, 42, 0.04)' : 'rgba(255, 255, 255, 0.05)';
  // Ombre réservée aux éléments réellement flottants (menus, dialogues).
  const floating = light
    ? '0 8px 24px rgba(15, 23, 42, 0.10), 0 0 0 1px rgba(15, 23, 42, 0.06)'
    : '0 8px 24px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.08)';
  // Les « élévations » des surfaces posées deviennent un simple filet.
  const outline = `0 0 0 1px ${border}`;

  return {
    palette: {
      mode,
      primary: light
        ? { main: '#2563eb', light: '#3b82f6', dark: '#1d4ed8', contrastText: '#ffffff' }
        : { main: '#3b82f6', light: '#60a5fa', dark: '#2563eb', contrastText: '#ffffff' },
      secondary: light
        ? { main: SLATE[500], light: SLATE[400], dark: SLATE[600], contrastText: '#ffffff' }
        : { main: SLATE[400], light: SLATE[300], dark: SLATE[500], contrastText: SLATE[900] },
      // Conservé pour compatibilité (certaines pages lisent palette.accent)
      accent: light
        ? { main: '#d97706', light: '#f59e0b', dark: '#b45309' }
        : { main: '#f59e0b', light: '#fbbf24', dark: '#d97706' },
      error: light
        ? { main: '#dc2626', light: '#ef4444', dark: '#b91c1c' }
        : { main: '#f87171', light: '#fca5a5', dark: '#ef4444' },
      warning: light
        ? { main: '#d97706', light: '#f59e0b', dark: '#b45309' }
        : { main: '#fbbf24', light: '#fcd34d', dark: '#f59e0b' },
      info: light
        ? { main: '#2563eb', light: '#3b82f6', dark: '#1d4ed8' }
        : { main: '#60a5fa', light: '#93c5fd', dark: '#3b82f6' },
      success: light
        ? { main: '#16a34a', light: '#22c55e', dark: '#15803d' }
        : { main: '#4ade80', light: '#86efac', dark: '#22c55e' },
      grey: SLATE,
      background: light
        ? { default: SLATE[50], paper: '#ffffff', subtle: SLATE[100] }
        : { default: '#0b1220', paper: '#111827', subtle: '#162032' },
      text: light
        ? { primary: SLATE[900], secondary: SLATE[500], disabled: SLATE[400] }
        : { primary: SLATE[100], secondary: SLATE[400], disabled: SLATE[500] },
      divider: border,
      action: {
        hover,
        selected: primaryTint,
        selectedOpacity: light ? 0.08 : 0.16,
      },
    },
    typography: {
      fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Roboto", sans-serif',
      fontSize: 14,
      fontWeightLight: 300,
      fontWeightRegular: 400,
      fontWeightMedium: 500,
      fontWeightBold: 600,
      h1: { fontWeight: 600, fontSize: '1.75rem', lineHeight: 1.25, letterSpacing: '-0.02em' },
      h2: { fontWeight: 600, fontSize: '1.5rem', lineHeight: 1.3, letterSpacing: '-0.01em' },
      h3: { fontWeight: 600, fontSize: '1.25rem', lineHeight: 1.35, letterSpacing: '-0.01em' },
      h4: { fontWeight: 600, fontSize: '1.125rem', lineHeight: 1.4, letterSpacing: '-0.01em' },
      h5: { fontWeight: 600, fontSize: '1rem', lineHeight: 1.45 },
      h6: { fontWeight: 600, fontSize: '0.9375rem', lineHeight: 1.45 },
      subtitle1: { fontSize: '0.9375rem', lineHeight: 1.5, fontWeight: 500 },
      subtitle2: { fontSize: '0.8125rem', lineHeight: 1.5, fontWeight: 500 },
      body1: { fontSize: '0.875rem', lineHeight: 1.5 },
      body2: { fontSize: '0.8125rem', lineHeight: 1.45 },
      button: { fontWeight: 500, fontSize: '0.8125rem', lineHeight: 1.5, letterSpacing: 0 },
      caption: { fontSize: '0.75rem', lineHeight: 1.45 },
      overline: { fontSize: '0.6875rem', fontWeight: 600, letterSpacing: '0.06em', lineHeight: 1.6 },
    },
    shape: {
      // Unité de base : sx borderRadius 1 = 4px, 1.5 = 6px
      borderRadius: 4,
    },
    spacing: 8,
    shadows: [
      'none',
      outline, outline, outline,
      ...Array(21).fill(floating),
    ],
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            scrollbarWidth: 'thin',
            scrollbarColor: light ? `${SLATE[300]} transparent` : '#475569 transparent',
            '&::-webkit-scrollbar': { width: '8px', height: '8px' },
            '&::-webkit-scrollbar-track': { background: 'transparent' },
            '&::-webkit-scrollbar-thumb': {
              background: light ? SLATE[300] : '#475569',
              borderRadius: '4px',
              '&:hover': { background: light ? SLATE[400] : '#64748b' },
            },
          },
        },
      },
      MuiButtonBase: {
        defaultProps: { disableRipple: false },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            textTransform: 'none',
            fontWeight: 500,
            borderRadius: 4,
            padding: '5px 12px',
            minHeight: 32,
            boxShadow: 'none',
            backgroundImage: 'none',
            transition: 'background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease',
            '&:hover': { boxShadow: 'none' },
            '&:active': { boxShadow: 'none' },
          },
          contained: { boxShadow: 'none', '&:hover': { boxShadow: 'none' } },
          outlined: {
            borderColor: borderStrong,
            '&:hover': { borderColor: light ? SLATE[400] : 'rgba(255,255,255,0.3)', backgroundColor: hover },
          },
          outlinedPrimary: {
            borderColor: light ? 'rgba(37, 99, 235, 0.4)' : 'rgba(59, 130, 246, 0.5)',
            '&:hover': { borderColor: primary, backgroundColor: primaryTint },
          },
          text: { '&:hover': { backgroundColor: hover } },
          sizeSmall: { padding: '3px 10px', minHeight: 28, fontSize: '0.75rem' },
          sizeLarge: { padding: '8px 18px', minHeight: 40, fontSize: '0.875rem' },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: { borderRadius: 4 },
        },
      },
      MuiFab: {
        styleOverrides: {
          root: { boxShadow: floating, '&:active': { boxShadow: floating } },
        },
      },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            borderRadius: 6,
            backgroundImage: 'none',
            backgroundColor: surface,
            border: `1px solid ${border}`,
            boxShadow: 'none',
            transition: 'border-color 0.15s ease',
          },
        },
      },
      MuiCardContent: {
        styleOverrides: {
          root: {
            padding: '14px 16px',
            '&:last-child': { paddingBottom: '14px' },
            '@media (max-width:599.95px)': {
              padding: '12px',
              '&:last-child': { paddingBottom: '12px' },
            },
          },
        },
      },
      MuiCardHeader: {
        styleOverrides: {
          root: { padding: '12px 16px' },
          title: { fontSize: '0.9375rem', fontWeight: 600 },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: 'none',
          },
          rounded: { borderRadius: 6 },
          outlined: { borderColor: border },
          elevation0: { boxShadow: 'none' },
        },
      },
      MuiAppBar: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: { boxShadow: 'none', backgroundImage: 'none', borderRadius: 0 },
        },
      },
      MuiDrawer: {
        styleOverrides: {
          paper: { borderRadius: 0, boxShadow: 'none', backgroundImage: 'none' },
        },
      },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            borderRadius: 4,
            transition: 'background-color 0.15s ease',
            '&.Mui-selected': {
              backgroundColor: primaryTint,
              '&:hover': { backgroundColor: light ? 'rgba(37, 99, 235, 0.12)' : 'rgba(59, 130, 246, 0.22)' },
            },
            '&:hover': { backgroundColor: hover },
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: { fontWeight: 500, borderRadius: 4, height: 24, fontSize: '0.75rem' },
          sizeSmall: { height: 20, fontSize: '0.7rem' },
          label: { paddingLeft: 8, paddingRight: 8 },
          labelSmall: { paddingLeft: 6, paddingRight: 6 },
        },
      },
      MuiTextField: {
        defaultProps: { size: 'small' },
      },
      MuiFormControl: { defaultProps: { size: 'small' } },
      MuiSelect: { defaultProps: { size: 'small' } },
      MuiAutocomplete: {
        defaultProps: { size: 'small' },
        styleOverrides: {
          paper: { boxShadow: floating, borderRadius: 6 },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 4,
            backgroundColor: surface,
            '& .MuiOutlinedInput-notchedOutline': { borderColor: borderStrong },
            '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: light ? SLATE[400] : 'rgba(255,255,255,0.3)' },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: primary, borderWidth: 1 },
            '&.Mui-focused': { boxShadow: `0 0 0 3px ${light ? 'rgba(37, 99, 235, 0.12)' : 'rgba(59, 130, 246, 0.2)'}` },
            '&.Mui-error.Mui-focused': { boxShadow: 'none' },
          },
        },
      },
      MuiInputBase: {
        styleOverrides: {
          // 16px sur mobile : évite le zoom automatique d'iOS au focus
          input: { '@media (max-width:599.95px)': { fontSize: 16 } },
        },
      },
      MuiInputLabel: {
        styleOverrides: {
          root: { fontSize: '0.8125rem' },
        },
      },
      MuiTableContainer: {
        styleOverrides: {
          root: { borderRadius: 6 },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: {
            borderBottom: `1px solid ${light ? SLATE[100] : 'rgba(255,255,255,0.06)'}`,
            padding: '8px 12px',
            fontSize: '0.8125rem',
          },
          sizeSmall: { padding: '6px 10px' },
          head: {
            fontWeight: 600,
            fontSize: '0.75rem',
            color: light ? SLATE[600] : SLATE[400],
            backgroundColor: subtle,
            borderBottom: `1px solid ${border}`,
            whiteSpace: 'nowrap',
          },
        },
      },
      MuiTableRow: {
        styleOverrides: {
          root: {
            '&.MuiTableRow-hover:hover': { backgroundColor: hover },
          },
        },
      },
      MuiDivider: {
        styleOverrides: {
          root: { borderColor: border },
        },
      },
      MuiAvatar: {
        styleOverrides: {
          root: { fontWeight: 600, fontSize: '0.875rem' },
          rounded: { borderRadius: 6 },
        },
      },
      MuiLinearProgress: {
        styleOverrides: {
          root: { borderRadius: 2, height: 4 },
          bar: { borderRadius: 2 },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: { borderRadius: 6, boxShadow: floating },
        },
      },
      MuiPopover: {
        styleOverrides: {
          paper: { borderRadius: 6, boxShadow: floating },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: { fontSize: '0.8125rem', minHeight: 34 },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            backgroundColor: light ? SLATE[800] : SLATE[100],
            color: light ? SLATE[50] : SLATE[800],
            fontSize: '0.75rem',
            fontWeight: 500,
            borderRadius: 4,
            padding: '4px 8px',
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: { borderRadius: 8, boxShadow: floating },
        },
      },
      MuiDialogTitle: {
        styleOverrides: {
          root: { fontSize: '1rem', fontWeight: 600, padding: '14px 20px' },
        },
      },
      MuiDialogActions: {
        styleOverrides: {
          root: { padding: '10px 20px 14px' },
        },
      },
      MuiTabs: {
        styleOverrides: {
          root: { minHeight: 40 },
          indicator: { height: 2, borderRadius: 0 },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            textTransform: 'none',
            fontWeight: 500,
            fontSize: '0.8125rem',
            minHeight: 40,
            paddingTop: 6,
            paddingBottom: 6,
            '&.Mui-selected': { fontWeight: 600 },
          },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: { borderRadius: 4, textTransform: 'none', borderColor: borderStrong },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: { borderRadius: 6, fontSize: '0.8125rem' },
        },
      },
      MuiSnackbarContent: {
        styleOverrides: {
          root: { borderRadius: 6 },
        },
      },
      MuiBadge: {
        styleOverrides: {
          badge: { fontWeight: 600 },
        },
      },
      MuiAccordion: {
        defaultProps: { elevation: 0, disableGutters: true },
        styleOverrides: {
          root: {
            border: `1px solid ${border}`,
            '&:before': { display: 'none' },
          },
        },
      },
    },
  };
};

// App Initializer component
function AppInitializer({ children }) {
  const dispatch = useDispatch();
  const [initialized, setInitialized] = React.useState(false);

  React.useEffect(() => {
    const initializeApp = async () => {
      const authToken = localStorage.getItem('authToken');
      if (authToken) {
        try {
          await dispatch(fetchSettings()).unwrap();
        } catch (error) {
          console.error('Error loading settings:', error);
        }
      }
      setInitialized(true);
    };
    initializeApp();
  }, [dispatch]);

  if (!initialized) return <BootShell />;
  return children;
}

function App() {
  // Theme mode state - persisted to localStorage
  const [mode, setMode] = useState(() => {
    const savedMode = localStorage.getItem('themeMode');
    if (savedMode) return savedMode;
    // Check system preference
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  });

  // Apply theme to document body for CSS variables
  useEffect(() => {
    document.body.setAttribute('data-theme', mode);
    document.documentElement.setAttribute('data-theme', mode);
    if (mode === 'dark') {
      document.body.classList.add('dark');
      document.body.classList.remove('light');
    } else {
      document.body.classList.add('light');
      document.body.classList.remove('dark');
    }
  }, [mode]);

  // Listen for system theme changes
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e) => {
      if (!localStorage.getItem('themeMode')) {
        setMode(e.matches ? 'dark' : 'light');
      }
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const colorMode = useMemo(
    () => ({
      toggleColorMode: () => {
        setMode((prevMode) => {
          const newMode = prevMode === 'light' ? 'dark' : 'light';
          localStorage.setItem('themeMode', newMode);
          return newMode;
        });
      },
      mode,
    }),
    [mode]
  );

  const theme = useMemo(() => createTheme(getDesignTokens(mode)), [mode]);

  const [onboardingChecked, setOnboardingChecked] = React.useState(false);

  React.useEffect(() => {
    checkOnboardingStatus();
  }, []);

  // Fonction pour déterminer si l'onboarding est nécessaire
  const checkIfOnboardingNeeded = (userData) => {
    // 1. Vérifier si onboarding_completed n'est pas explicitement true
    if (userData.preferences?.onboarding_completed === true) {
      return false;
    }

    // 2. Vérifier si les informations essentielles sont vides
    const organization = userData.organization;

    // Si pas d'organisation, onboarding nécessaire
    if (!organization) {
      return true;
    }

    // Si le nom de l'organisation est vide ou générique, onboarding nécessaire
    if (!organization.name || organization.name.startsWith('Organization ')) {
      return true;
    }

    // 3. Vérifier les informations de l'utilisateur
    const user = userData;

    // Si le prénom ou nom est vide/générique, onboarding nécessaire
    if (!user.first_name || !user.last_name ||
      user.first_name === 'User' || user.last_name === 'User') {
      return true;
    }

    // 4. Si toutes les vérifications passent, pas besoin d'onboarding
    return false;
  };

  const checkOnboardingStatus = async () => {
    try {
      const authToken = localStorage.getItem('authToken');
      if (!authToken) {
        setOnboardingChecked(true);
        return;
      }

      const response = await authAPI.getProfile();
      const data = response.data;

      // Vérifier si l'onboarding est nécessaire
      const needsOnboarding = checkIfOnboardingNeeded(data);

      if (needsOnboarding && window.location.pathname !== '/onboarding') {
        window.location.href = '/onboarding';
        return;
      }
    } catch (error) {
      console.error('Error checking onboarding status:', error);
    } finally {
      setOnboardingChecked(true);
    }
  };

  return (
    <ColorModeContext.Provider value={colorMode}>
      <Provider store={store}>
        <I18nextProvider i18n={i18n}>
          <ThemeProvider theme={theme}>
            {/* Sélecteurs de date : textes et gabarits en français (JJ/MM/AAAA) partout */}
            <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="fr" localeText={frFR.components.MuiLocalizationProvider.defaultProps.localeText}>
            <CssBaseline />
            <SnackbarProvider
              maxSnack={3}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
              autoHideDuration={3000}
            >
              <AppInitializer>
                <ModuleProvider>
                  <NotificationProvider>
                  <SharedElementProvider>
                    <AdSenseScript />
                    {!onboardingChecked && <BootShell />}
                    {onboardingChecked && (
                      <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                        <Routes>
                          {/* Public Routes */}
                          <Route path="/pricing" element={<Pricing />} />

                          {/* Auth Routes */}
                          <Route element={<AuthLayout />}>
                            <Route path="/login" element={<LoginEnhanced />} />
                            <Route path="/register" element={<Register />} />
                          </Route>

                          {/* Onboarding */}
                          <Route element={<PrivateRoute />}>
                            <Route path="/onboarding" element={<OnboardingSetup />} />
                          </Route>

                          {/* Protected Routes */}
                          <Route element={<PrivateRoute />}>
                            <Route element={<MainLayout />}>
                              <Route path="/" element={<HomeRedirect />} />
                              <Route path="/dashboard" element={<ModuleRoute module="dashboard"><Dashboard /></ModuleRoute>} />

                              {/* Healthcare Analytics - detail pages only (overview is in /dashboard tabs) */}
                              <Route path="/healthcare/analytics/exam-status" element={<ExamStatusAnalytics />} />
                              <Route path="/healthcare/analytics/exam-types" element={<ExamTypesAnalytics />} />
                              <Route path="/healthcare/analytics/revenue" element={<AnalyticsRoute><RevenueAnalyticsDashboard /></AnalyticsRoute>} />
                              <Route path="/healthcare/analytics/prescribers" element={<AnalyticsRoute><PrescriberAnalyticsPage /></AnalyticsRoute>} />

                              {/* Inventory Analytics */}
                              <Route path="/inventory/analytics" element={<StockAnalytics />} />
                              <Route path="/inventory/analytics/reorder" element={<ReorderAnalytics />} />
                              <Route path="/inventory/analytics/stockout-risk" element={<StockoutRiskAnalytics />} />
                              <Route path="/inventory/analytics/at-risk" element={<RiskProductsAnalytics />} />
                              <Route path="/inventory/analytics/expired-report" element={<ExpiredInventoryReport />} />
                              <Route path="/inventory/analytics/movements" element={<MovementAnalytics />} />
                              <Route path="/inventory/analytics/wilson-eoq" element={<WilsonEOQAnalytics />} />
                              <Route path="/inventory/analytics/predictive-restock" element={<PredictiveRestockPage />} />
                              <Route path="/inventory/analytics/consumption" element={<ConsumptionStatsPage />} />
                              <Route path="/inventory/analytics/margin" element={<MarginAnalytics />} />

                              {/* Product Batches */}
                              <Route path="/products/:productId/batches" element={<ProductBatches />} />

                              {/* Suppliers */}
                              <Route path="/suppliers" element={<ModuleRoute module="suppliers"><Suppliers /></ModuleRoute>} />
                              <Route path="/suppliers/new" element={<ModuleRoute module="suppliers"><SupplierForm /></ModuleRoute>} />
                              <Route path="/suppliers/:id" element={<ModuleRoute module="suppliers"><SupplierDetail /></ModuleRoute>} />
                              <Route path="/suppliers/:id/edit" element={<ModuleRoute module="suppliers"><SupplierForm /></ModuleRoute>} />

                              {/* Purchase Orders */}
                              <Route path="/purchase-orders" element={<ModuleRoute module="purchase-orders"><PurchaseOrders /></ModuleRoute>} />
                              <Route path="/purchase-orders/new" element={<ModuleRoute module="purchase-orders"><PurchaseOrderForm /></ModuleRoute>} />
                              <Route path="/purchase-orders/:id" element={<ModuleRoute module="purchase-orders"><PurchaseOrderDetail /></ModuleRoute>} />
                              <Route path="/purchase-orders/:id/edit" element={<ModuleRoute module="purchase-orders"><PurchaseOrderForm /></ModuleRoute>} />
                              <Route path="/purchase-orders/audit-log" element={<ModuleRoute module="purchase-orders"><PurchaseOrderAuditLog /></ModuleRoute>} />

                              {/* Invoices */}
                              <Route path="/invoices" element={<ModuleRoute module="invoices"><Invoices /></ModuleRoute>} />
                              <Route path="/invoices/new" element={<ModuleRoute module="invoices"><InvoiceForm /></ModuleRoute>} />
                              <Route path="/invoices/service-rates" element={<ModuleRoute module="invoices"><Products mode="services" /></ModuleRoute>} />
                              <Route path="/invoices/:id" element={<ModuleRoute module="invoices"><InvoiceDetail /></ModuleRoute>} />
                              <Route path="/invoices/:id/edit" element={<ModuleRoute module="invoices"><InvoiceForm /></ModuleRoute>} />

                              {/* Products */}
                              <Route path="/products" element={<ModuleRoute module="products"><Products /></ModuleRoute>} />
                              <Route path="/products/new" element={<ModuleRoute module="products"><ProductForm /></ModuleRoute>} />
                              {/* Avant /products/:id, sinon "inventory" serait pris pour un identifiant */}
                              <Route path="/products/inventory" element={<ModuleRoute module="products"><StockInventory /></ModuleRoute>} />
                              <Route path="/products/reception" element={<ModuleRoute module="products"><StockReception /></ModuleRoute>} />
                              <Route path="/products/labels" element={<ModuleRoute module="products"><StockLabels /></ModuleRoute>} />
                              <Route path="/products/scan" element={<ModuleRoute module="products"><StockScan /></ModuleRoute>} />
                              <Route path="/products/:id" element={<ModuleRoute module="products"><ProductDetail /></ModuleRoute>} />
                              <Route path="/products/:id/edit" element={<ModuleRoute module="products"><ProductForm /></ModuleRoute>} />
                              <Route path="/products/:productId/batches" element={<ModuleRoute module="products"><ProductBatches /></ModuleRoute>} />

                              {/* Clients */}
                              <Route path="/clients" element={<ModuleRoute module="clients"><Clients /></ModuleRoute>} />
                              <Route path="/clients/new" element={<ModuleRoute module="clients"><ClientForm /></ModuleRoute>} />
                              <Route path="/clients/:id" element={<ModuleRoute module="clients"><ClientDetail /></ModuleRoute>} />
                              <Route path="/clients/:id/edit" element={<ModuleRoute module="clients"><ClientForm /></ModuleRoute>} />

                              {/* Data Migration */}
                              <Route path="/migration/jobs" element={<MigrationJobs />} />
                              <Route path="/migration/wizard" element={<MigrationWizard />} />

                              {/* AI Chat */}
                              <Route path="/ai-chat" element={<AIChat />} />
                              <Route path="/ai-chat/import-reviews" element={<ImportReviews />} />
                              <Route path="/ai-chat/document-import" element={<DocumentImport />} />

                              {/* Settings */}
                              <Route path="/settings" element={<Settings />} />
                              <Route path="/settings/users" element={<UserManagement />} />
                              <Route path="/settings/support-tickets" element={<SupportTicketsAdmin />} />
                              <Route path="/support/my-tickets" element={<MyTickets />} />
                              <Route path="/settings/import" element={<DataImportPage />} />
                              <Route path="/settings/reports" element={<WeeklyReportSettings />} />
                              <Route path="/settings/erpnext-export" element={<ErpNextExport />} />

                              {/* Help & Documentation */}
                              <Route path="/help" element={<Help />} />
                              <Route path="/help/:articleId" element={<Help />} />
                              <Route path="/help/faq" element={<FAQ />} />
                              <Route path="/help/shortcuts" element={<KeyboardShortcuts />} />
                              <Route path="/support" element={<Support />} />

                              {/* Healthcare Modules */}
                              <Route path="/healthcare/patients" element={<ModuleRoute module="patients"><PatientList /></ModuleRoute>} />
                              <Route path="/healthcare/patients/new" element={<ModuleRoute module="patients"><PatientForm /></ModuleRoute>} />
                              <Route path="/healthcare/patients/:id" element={<ModuleRoute module="patients"><PatientDetail /></ModuleRoute>} />
                              <Route path="/healthcare/patients/:id/edit" element={<ModuleRoute module="patients"><PatientForm /></ModuleRoute>} />
                              <Route path="/healthcare/patients/:id/privilege-card-usages" element={<ModuleRoute module="patients"><PrivilegeCardUsageHistory /></ModuleRoute>} />
                              <Route path="/healthcare/visits/new" element={<ModuleRoute module="patients"><VisitForm /></ModuleRoute>} />
                              <Route path="/healthcare/visits" element={<ModuleRoute module="visits"><VisitsDashboard /></ModuleRoute>} />

                              {/* Laboratory */}
                              <Route path="/healthcare/laboratory" element={<ModuleRoute module="laboratory"><LabQueueDashboard /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/orders" element={<ModuleRoute module="laboratory"><LabOrderList /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/new" element={<ModuleRoute module="laboratory"><LabOrderForm /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/:id/dispatch" element={<ModuleRoute module="laboratory"><LabOrderDispatch /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/catalog" element={<ModuleRoute module="laboratory"><LabTestCatalog /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/panels" element={<ModuleRoute module="laboratory"><LabPanelCatalog /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/prescribers" element={<ModuleRoute module="laboratory"><PrescriberList /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/subcontractors" element={<ModuleRoute module="laboratory"><SubcontractorList /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/subcontractors/stats" element={<ModuleRoute module="laboratory"><SubcontractorStats /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/subcontractors/batch-order" element={<ModuleRoute module="laboratory"><SubcontractorOrderBatch /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/subcontractors/default-prices" element={<ModuleRoute module="laboratory"><SubcontractorDefaultPrices /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/subcontractors/:id" element={<ModuleRoute module="laboratory"><SubcontractorDetail /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/subcontractors/:id/prices" element={<ModuleRoute module="laboratory"><SubcontractorPrices /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/subcontractors/:id/patients" element={<ModuleRoute module="laboratory"><SubcontractorPatients /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/opened-reagents" element={<ModuleRoute module="laboratory"><OpenedReagents /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/opened-reagents/lots" element={<ModuleRoute module="laboratory"><OpenedReagents vue="lots" /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/opened-reagents/sorties" element={<ModuleRoute module="laboratory"><OpenedReagents vue="sorties" /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/audit-log" element={<ModuleRoute module="laboratory"><LabAuditLog /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/exam-stats" element={<ModuleRoute module="laboratory"><LabExamStats /></ModuleRoute>} />
                              <Route path="/healthcare/laboratory/:id" element={<ModuleRoute module="laboratory"><LabOrderDetail /></ModuleRoute>} />

                              {/* Imagerie médicale */}
                              <Route path="/healthcare/imaging" element={<ModuleRoute module="imaging"><ImagingOrderList /></ModuleRoute>} />
                              <Route path="/healthcare/imaging/orders" element={<ModuleRoute module="imaging"><ImagingOrderList /></ModuleRoute>} />
                              <Route path="/healthcare/imaging/new" element={<ModuleRoute module="imaging"><ImagingOrderForm /></ModuleRoute>} />
                              <Route path="/healthcare/imaging/catalog" element={<ModuleRoute module="imaging"><ImagingExamCatalog /></ModuleRoute>} />
                              <Route path="/healthcare/imaging/subcontractors/batch-order" element={<ModuleRoute module="imaging"><ImagingSubcontractorBatchOrder /></ModuleRoute>} />
                              <Route path="/healthcare/imaging/:id" element={<ModuleRoute module="imaging"><ImagingOrderDetail /></ModuleRoute>} />
                              <Route path="/healthcare/maternity" element={<ModuleRoute module="maternity"><PregnancyList /></ModuleRoute>} />
                              <Route path="/healthcare/maternity/new" element={<ModuleRoute module="maternity"><PregnancyForm /></ModuleRoute>} />
                              <Route path="/healthcare/maternity/:id" element={<ModuleRoute module="maternity"><PregnancyDetail /></ModuleRoute>} />
                              <Route path="/healthcare/vaccination" element={<ModuleRoute module="vaccination"><VaccinationHome /></ModuleRoute>} />
                              <Route path="/healthcare/vaccination/catalog" element={<ModuleRoute module="vaccination"><VaccineTypeCatalog /></ModuleRoute>} />
                              <Route path="/crm" element={<ModuleRoute module="crm"><SuiviPatients /></ModuleRoute>} />

                              {/* Pharmacy */}
                              <Route path="/healthcare/pharmacy/dispensing" element={<ModuleRoute module="pharmacy"><DispensingList /></ModuleRoute>} />
                              <Route path="/healthcare/pharmacy/dispense/new" element={<ModuleRoute module="pharmacy"><DispensingForm /></ModuleRoute>} />
                              <Route path="/healthcare/pharmacy/dispensing/:id" element={<ModuleRoute module="pharmacy"><DispensingDetail /></ModuleRoute>} />

                              {/* Consultations */}
                              <Route path="/healthcare/consultations" element={<ModuleRoute module="consultations"><ConsultationList /></ModuleRoute>} />
                              <Route path="/healthcare/consultations/new" element={<ModuleRoute module="consultations"><ConsultationForm /></ModuleRoute>} />
                              <Route path="/healthcare/consultations/:id" element={<ModuleRoute module="consultations"><ConsultationDetail /></ModuleRoute>} />
                              <Route path="/healthcare/consultations/:id/edit" element={<ModuleRoute module="consultations"><ConsultationForm /></ModuleRoute>} />

                              {/* Hospitalisations */}
                              <Route path="/healthcare/hospitalizations" element={<HospitalizationList />} />
                              <Route path="/healthcare/hospitalizations/new" element={<HospitalizationForm />} />
                              <Route path="/healthcare/hospitalizations/:id/edit" element={<HospitalizationForm />} />
                              <Route path="/healthcare/hospitalizations/:id" element={<HospitalizationDetail />} />

                              {/* Documents médicaux */}
                              <Route path="/healthcare/medical-documents" element={<MedicalDocumentList />} />
                              <Route path="/healthcare/medical-documents/new" element={<MedicalDocumentForm />} />
                              <Route path="/healthcare/medical-documents/:id/edit" element={<MedicalDocumentForm />} />

                              {/* Générateur de documents */}
                              <Route path="/admin/documents" element={<DocumentManager />} />
                              <Route path="/admin/coupons" element={<BorisRoute><CouponManager /></BorisRoute>} />

                              {/* Comptabilité — accès restreint à Boris et Ashley */}
                              <Route path="/accounting" element={<AccountingRoute><AccountingDashboard /></AccountingRoute>} />
                              <Route path="/accounting/chart-of-accounts" element={<AccountingRoute><ChartOfAccounts /></AccountingRoute>} />
                              <Route path="/accounting/journals" element={<AccountingRoute><Journals /></AccountingRoute>} />
                              <Route path="/accounting/entries" element={<AccountingRoute><JournalEntries /></AccountingRoute>} />
                              <Route path="/accounting/entries/new" element={<AccountingRoute><JournalEntryForm /></AccountingRoute>} />
                              <Route path="/accounting/entries/:id" element={<AccountingRoute><JournalEntryDetail /></AccountingRoute>} />
                              <Route path="/accounting/reports/trial-balance" element={<AccountingRoute><TrialBalance /></AccountingRoute>} />
                              <Route path="/accounting/reports/general-ledger" element={<AccountingRoute><GeneralLedger /></AccountingRoute>} />
                              <Route path="/accounting/reports/income-statement" element={<AccountingRoute><IncomeStatement /></AccountingRoute>} />
                              <Route path="/accounting/reports/balance-sheet" element={<AccountingRoute><BalanceSheet /></AccountingRoute>} />
                              <Route path="/accounting/reports/sig" element={<AccountingRoute><SIG /></AccountingRoute>} />
                            </Route>
                          </Route>

                          {/* 404 : page introuvable (mascotte « error ») ; « / » garde sa redirection */}
                          <Route element={<PrivateRoute />}>
                            <Route element={<MainLayout />}>
                              <Route path="*" element={<NotFound />} />
                            </Route>
                          </Route>
                        </Routes>
                        <PWAInstallPrompt />
                      </Router>
                    )}
                  </SharedElementProvider>
                  </NotificationProvider>
                </ModuleProvider>
              </AppInitializer>
            </SnackbarProvider>
            </LocalizationProvider>
          </ThemeProvider>
        </I18nextProvider>
      </Provider>
    </ColorModeContext.Provider>
  );
}

export default App;
