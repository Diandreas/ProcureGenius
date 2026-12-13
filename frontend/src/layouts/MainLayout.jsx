import Snowfall from '../components/seasonal/Snowfall';
import React, { useState, useMemo, useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  Box,
  Drawer,
  AppBar,
  Toolbar,
  List,
  Typography,
  IconButton,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Avatar,
  Menu,
  MenuItem,
  Button,
  useMediaQuery,
  useTheme,
  Tooltip,
  alpha,
  Badge,
  Divider,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  CircularProgress,
} from '@mui/material';
import { motion, LayoutGroup, AnimatePresence } from 'framer-motion';
import { getNeumorphicShadow } from '../styles/neumorphism/mixins';
import {
  Add,
  SupervisorAccount,
  Tune,
  School,
  HelpOutline as HelpOutlineIcon,
  Refresh,
  DarkMode,
  LightMode,
  PictureAsPdf,
  Notifications,
  Menu as MenuIcon,
  ChevronLeft,
  ChevronRight,
  ArrowBack,
  PowerSettingsNew,
} from '@mui/icons-material';
import { logout } from '../store/slices/authSlice';
import { pendingCount, failedCount } from '../services/offline/mutationQueue';
import { syncNow } from '../services/offline/syncEngine';
import useOnline from '../hooks/useOnline';
import { isNativePlatform } from '../utils/platform';
import TrialChip from '../components/TrialChip';
import PastDueBanner from '../components/PastDueBanner';

// Clic sur le logo : web -> landing marketing ; app mobile -> dashboard.
const LOGO_TARGET = isNativePlatform() ? '/dashboard' : '/landing';
import { useModules } from '../contexts/ModuleContext';
import UpgradeLockDialog from '../components/common/UpgradeLockDialog';
import { Lock as LockIcon } from '@mui/icons-material';
import { useColorMode } from '../App';
import { useHeader } from '../contexts/HeaderContext';
import MobileBottomNav, { isTabBarHidden } from '../components/MobileBottomNav';
import ModuleActivationDialog from '../components/ModuleActivationDialog';
import IconImage from '../components/IconImage';
import LanguageSwitcher from '../components/common/LanguageSwitcher';
import SimpleTutorial from '../components/tutorial/SimpleTutorial';
import AINotificationProvider, { useAINotifications } from '../components/AI/AINotificationProvider';
import InstallPWAPrompt from '../components/InstallPWAPrompt';
import OnboardingChecklist from '../components/OnboardingChecklist';
import ContextualAIPanel from '../components/AI/ContextualAIPanel';
import { useTranslation } from 'react-i18next';
import useKeyboardShortcuts from '../hooks/useKeyboardShortcuts';
import usePushPrompt from '../hooks/usePushPrompt';
import api from '../services/api';
import { applyQuoteLabel } from '../utils/quoteLabel';
import PeriodSelector from '../components/dashboard/PeriodSelector';

const drawerWidth = 240;

const CORE_MODULES = ['dashboard'];

// Composant pour l'item de menu des notifications dans le profil
const NotificationsMenuItem = ({ handleMenuClose }) => {
  const { unreadCount, openCenter } = useAINotifications();
  const { t } = useTranslation(['navigation']);

  return (
    <MenuItem
      onClick={() => {
        openCenter();
        handleMenuClose();
      }}
      sx={{ py: 1.25, px: 2, fontSize: '0.875rem', gap: 1.5 }}
    >
      <ListItemIcon sx={{ minWidth: 32 }}>
        <Badge badgeContent={unreadCount} color="warning" sx={{ '& .MuiBadge-badge': { fontSize: '0.65rem', height: 16, minWidth: 16 } }}>
          <Notifications fontSize="small" />
        </Badge>
      </ListItemIcon>
      {t('navigation:userMenu.notifications', 'Notifications IA')}
    </MenuItem>
  );
};

// Avatar du top nav avec pastille de notifications non lues (badge sur l'avatar)
const AvatarWithBadge = ({ children }) => {
  const { unreadCount } = useAINotifications();
  return (
    <Badge
      badgeContent={unreadCount}
      color="error"
      overlap="circular"
      anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
      sx={{ '& .MuiBadge-badge': { fontSize: '0.6rem', height: 17, minWidth: 17, fontWeight: 700, boxShadow: '0 0 0 2px #fff' } }}
    >
      {children}
    </Badge>
  );
};

const pageVariants = {
  // Fondu pur, sans translation verticale : évite le « saut » des éléments
  // qui donnait une impression de scintillement au chargement des pages.
  initial: { opacity: 0 },
  enter:   { opacity: 1, transition: { duration: 0.18, ease: 'easeOut' } },
  exit:    { opacity: 0, transition: { duration: 0.1, ease: 'easeIn' } },
};

function PageTransition({ locationKey, children }) {
  // Pas d'AnimatePresence "mode=wait" (qui faisait disparaitre l'ancienne page
  // AVANT d'afficher la nouvelle -> vide blanc + clignotement + latence).
  // Ici : la nouvelle page remplace immediatement l'ancienne et apparait avec
  // un fondu tres court. Switch quasi instantane, sans gap.
  return (
    <motion.div
      key={locationKey}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.1, ease: 'easeOut' }}
      style={{ width: '100%' }}
    >
      {children}
    </motion.div>
  );
}

function MainLayout() {
  const { t, i18n } = useTranslation(['navigation', 'common']);
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() =>
    typeof window !== 'undefined' && localStorage.getItem('sidebarCollapsed') === '1'
  );
  const toggleCollapsed = () => setCollapsed((p) => {
    const next = !p;
    try { localStorage.setItem('sidebarCollapsed', next ? '1' : '0'); } catch { /* ignoré : localStorage indisponible */ }
    return next;
  });
  const [anchorEl, setAnchorEl] = useState(null);
  const [dashboardPeriod, setDashboardPeriod] = useState('last_30_days');
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  // Largeur effective de la sidebar (rétractable sur desktop)
  const sidebarWidth = collapsed ? 76 : drawerWidth;
  const { toggleColorMode, mode } = useColorMode();
  const { headerConfig } = useHeader();
  const isAIChatPage = location.pathname === '/ai-chat' || location.pathname.startsWith('/ai-chat/');

  const { modules: enabledModules, hasModule, isLocked, planModules, loading: modulesLoading } = useModules();
  const [lockedModuleName, setLockedModuleName] = useState(null); // module verrouille clique

  // Activer les raccourcis clavier
  useKeyboardShortcuts();
  // Demander permission push au bon moment (après 1ère facture ou J+2)
  usePushPrompt();

  // Appellation des devis (« Devis » ou « Facture proforma ») choisie dans les Paramètres
  useEffect(() => {
    let annule = false;
    api.get('/settings/all/')
      .then((res) => { if (!annule) applyQuoteLabel(res.data?.quoteLabel ?? res.data?.quote_label); })
      .catch(() => { /* hors ligne : valeur gardée sur l'appareil */ });
    return () => { annule = true; };
  }, []);

  useEffect(() => {
    const handlePeriodChange = (event) => {
      if (event.detail?.period) {
        setDashboardPeriod(event.detail.period);
      }
    };
    window.addEventListener('dashboard-period-change', handlePeriodChange);
    return () => window.removeEventListener('dashboard-period-change', handlePeriodChange);
  }, []);

  useEffect(() => {
    window.addEventListener('toggle-mobile-drawer', () => setMobileOpen(prev => !prev));
    return () => {
      window.removeEventListener('toggle-mobile-drawer', () => setMobileOpen(prev => !prev));
    };
  }, []);

  const menuItems = [
    { text: t('navigation:menu.dashboard'), iconSrc: '/icon/dashboard.png', path: '/dashboard', moduleId: 'dashboard', isCore: true },
    { text: t('navigation:menu.suppliers'), iconSrc: '/icon/supplier.png', path: '/suppliers', moduleId: 'suppliers', isCore: false },
    { text: t('navigation:menu.purchaseOrders'), iconSrc: '/icon/purchase-order.png', path: '/purchase-orders', moduleId: 'purchase-orders', isCore: false },
    { text: t('navigation:menu.invoices'), iconSrc: '/icon/bill.png', path: '/invoices', moduleId: 'invoices', isCore: false },
    { text: t('navigation:menu.products'), iconSrc: '/icon/product.png', path: '/products', moduleId: 'products', isCore: false },
    { text: t('navigation:menu.clients'), iconSrc: '/icon/user.png', path: '/clients', moduleId: 'clients', isCore: false },
    // { text: t('navigation:menu.eSourcing'), iconSrc: '/icon/market.png', path: '/e-sourcing/events', moduleId: 'e-sourcing', isCore: false },
    { text: t('navigation:menu.contracts'), iconSrc: '/icon/contract.png', path: '/contracts', moduleId: 'contracts', isCore: false },
    { text: t('navigation:menu.aiAssistant'), iconSrc: '/icon/ai-assistant.png', path: '/ai-chat', moduleId: 'ai-assistant', isCore: false },

    { divider: true },
    // Comptabilite : depend du module 'accounting' (Pro/Business), pas core.
    { text: t('navigation:menu.accounting'), iconSrc: '/icon/analysis.png', path: '/accounting', moduleId: 'accounting', isCore: false, matchPrefix: '/accounting' },
  ];

  const [userPermissions, setUserPermissions] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [moduleActivationDialogOpen, setModuleActivationDialogOpen] = useState(false);
  const [selectedModule, setSelectedModule] = useState(null);
  const [reportAction, setReportAction] = useState(null);

  useEffect(() => {
    fetchUserPermissions();
  }, []);

  // Écouter les événements de rapport depuis les pages
  useEffect(() => {
    const handleReportAction = (event) => {
      if (event.detail?.onClick) {
        setReportAction({
          onClick: event.detail.onClick,
          label: event.detail.label || t('navigation:topBar.report', 'Rapport PDF'),
        });
      }
    };

    const handleClearReportAction = () => {
      setReportAction(null);
    };

    window.addEventListener('register-report-action', handleReportAction);
    window.addEventListener('clear-report-action', handleClearReportAction);

    return () => {
      window.removeEventListener('register-report-action', handleReportAction);
      window.removeEventListener('clear-report-action', handleClearReportAction);
    };
  }, [t]);

  const fetchUserPermissions = async () => {
    try {
      const response = await fetch('/api/v1/accounts/profile/', {
        headers: { 'Authorization': `Token ${localStorage.getItem('authToken')}` },
      });
      if (response.ok) {
        const data = await response.json();
        setUserPermissions(data.permissions);
        setUserProfile({
          firstName: data.first_name || '',
          lastName: data.last_name || '',
          email: data.email || '',
          avatar: data.avatar || data.picture || null,
        });
      }
    } catch (error) {
      console.error('Error fetching user permissions:', error);
    }
  };

  const getUserInitials = () => {
    if (!userProfile) return 'U';
    const first = userProfile.firstName?.[0] || '';
    const last = userProfile.lastName?.[0] || '';
    return (first + last).toUpperCase() || userProfile.email?.[0]?.toUpperCase() || 'U';
  };

  const handleDrawerToggle = () => setMobileOpen(!mobileOpen);
  const handleMenuClick = (event) => setAnchorEl(event.currentTarget);
  const handleMenuClose = () => setAnchorEl(null);

  const online = useOnline();
  const [loggingOut, setLoggingOut] = useState(false); // envoi des modifs avant deconnexion
  const [logoutPending, setLogoutPending] = useState(0); // > 0 : dialogue de confirmation

  const doLogout = () => {
    setLogoutPending(0);
    dispatch(logout());
    navigate('/login');
  };

  // Avant de se deconnecter : on tente d'envoyer les modifications saisies
  // hors ligne (8 s max). S'il en reste, on previent l'utilisateur : elles
  // restent sur l'appareil, rangees sous son compte, pour sa prochaine connexion.
  const handleLogout = async () => {
    if (loggingOut) return;
    let count = await pendingCount();
    if (count > 0 && online) {
      setLoggingOut(true);
      try {
        await Promise.race([
          syncNow().catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 8000)),
        ]);
      } finally {
        setLoggingOut(false);
      }
      count = await pendingCount();
    }
    // Les envois refuses (« à vérifier ») comptent aussi : ils ne sont pas sur le serveur
    count += await failedCount();
    if (count > 0) {
      setAnchorEl(null);
      setLogoutPending(count);
      return;
    }
    doLogout();
  };

  const handleModuleClick = (item) => {
    if (item.isCore || hasModule(item.moduleId)) {
      navigate(item.path);
      if (isMobile) setMobileOpen(false);
    } else {
      setSelectedModule(item.moduleId);
      setModuleActivationDialogOpen(true);
    }
  };

  const handleActivateModule = async (moduleId) => {
    setModuleActivationDialogOpen(false);
    navigate('/settings/modules');
  };

  const currentModule = useMemo(() => {
    const path = location.pathname;
    for (const item of menuItems) {
      if (path.startsWith(item.path) || path === item.path) {
        return item.moduleId;
      }
    }
    return 'dashboard';
  }, [location.pathname]);

  const getContextualActions = () => {
    const currentPath = location.pathname;

    switch (currentPath) {
      case '/dashboard':
        return {
          title: t('navigation:menu.dashboard'),
        };
      case '/suppliers':
        return {
          title: t('navigation:menu.suppliers'),
          action: {
            label: t('navigation:topBar.newSupplier', 'Nouveau fournisseur'),
            icon: <Add fontSize="small" />,
            onClick: () => navigate('/suppliers/new')
          }
        };
      case '/purchase-orders':
        return {
          title: t('navigation:menu.purchaseOrders'),
          action: {
            label: t('navigation:topBar.newPurchaseOrder', 'Nouveau bon de commande'),
            icon: <Add fontSize="small" />,
            onClick: () => navigate('/purchase-orders/new')
          }
        };
      case '/invoices':
        return {
          title: t('navigation:menu.invoices'),
          action: {
            label: t('navigation:topBar.newInvoice', 'Nouvelle facture'),
            icon: <Add fontSize="small" />,
            onClick: () => navigate('/invoices/new')
          }
        };
      case '/products':
        return {
          title: t('navigation:menu.products'),
          action: {
            label: t('navigation:topBar.newProduct', 'Nouveau produit'),
            icon: <Add fontSize="small" />,
            onClick: () => navigate('/products/new')
          }
        };
      case '/clients':
        return {
          title: t('navigation:menu.clients'),
          action: {
            label: t('navigation:topBar.newClient', 'Nouveau client'),
            icon: <Add fontSize="small" />,
            onClick: () => navigate('/clients/new')
          }
        };
      case '/contracts':
        return {
          title: t('navigation:menu.contracts'),
          action: {
            label: t('navigation:topBar.newContract', 'Nouveau contrat'),
            icon: <Add fontSize="small" />,
            onClick: () => navigate('/contracts/new')
          }
        };
      case '/migration/jobs':
        return { title: t('navigation:topBar.dataImport'), action: { label: t('navigation:topBar.newImport'), icon: <IconImage src="/icon/migration.png" alt={t('navigation:topBar.importAlt')} size={18} />, onClick: () => navigate('/migration/wizard') } };
      case '/migration/wizard':
        return { title: t('navigation:topBar.importWizard') };
      case '/ai-chat':
        return { title: t('navigation:menu.aiAssistant'), action: { label: isMobile ? '' : t('navigation:topBar.newConversation'), icon: <Add fontSize="small" />, onClick: () => window.dispatchEvent(new CustomEvent('ai-chat-new-conversation')) } };
      case '/settings':
        return { title: t('navigation:menu.settings') };
      default:
        return { title: 'Procura' };
    }
  };

  const contextualActions = useMemo(() => {
    // If a page explicitly sets a title or actions via context, it overrides the default routing logic
    if (headerConfig && (headerConfig.title || headerConfig.action || headerConfig.actions)) {
      return headerConfig;
    }
    return getContextualActions();
  }, [headerConfig, location.pathname, isMobile, dashboardPeriod, i18n.language]);

  const drawer = (
    <Box sx={{
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
    }}>
      {/* Logo + bouton de repli (desktop) */}
      <Box sx={{
        px: collapsed ? 1.5 : 2,
        py: 1.5,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        borderBottom: `1px solid ${mode === 'light' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)'}`,
        mb: 0.5,
        justifyContent: collapsed ? 'center' : 'space-between',
      }}>
      <Box
        onClick={() => navigate(LOGO_TARGET)}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          cursor: 'pointer',
          minWidth: 0,
          '&:hover': { opacity: 0.85 },
        }}>
        <Box
          component="img"
          src="/main.png"
          alt="Procura"
          onError={(e) => {
            e.target.style.display = 'none';
            if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
          }}
          sx={{ width: 36, height: 36, objectFit: 'contain', filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.1))' }}
        />
        <Box
          sx={{
            width: 36,
            height: 36,
            borderRadius: 2,
            background: theme.palette.primary.main,
            display: 'none',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'white',
            fontWeight: 800,
            fontSize: '1rem',
            boxShadow: `0 8px 16px ${alpha(theme.palette.primary.main, 0.3)}`
          }}
        >
          P
        </Box>
        {!collapsed && (
          <Typography
            variant="h6"
            sx={{
              fontWeight: 800,
              fontSize: '1.25rem',
              color: theme.palette.text.primary,
              letterSpacing: '-0.02em',
              whiteSpace: 'nowrap',
            }}
          >
            Procura
          </Typography>
        )}
      </Box>
      {/* Bouton replier / déplier (desktop uniquement) */}
      {!collapsed && (
        <IconButton
          onClick={toggleCollapsed}
          size="small"
          sx={{ display: { xs: 'none', md: 'inline-flex' }, color: 'text.secondary' }}
          aria-label={t('navigation:menu.collapse')}
        >
          <ChevronLeft />
        </IconButton>
      )}
      </Box>
      {collapsed && (
        <Box sx={{ display: { xs: 'none', md: 'flex' }, justifyContent: 'center', mb: 1 }}>
          <IconButton onClick={toggleCollapsed} size="small" sx={{ color: 'text.secondary' }} aria-label={t('navigation:menu.expand')}>
            <ChevronRight />
          </IconButton>
        </Box>
      )}

      {/* Navigation */}
      <Box sx={{ flexGrow: 1, overflow: 'auto', py: 2, px: collapsed ? 1 : 2 }}>
        <List disablePadding>
          {menuItems.filter(item => item.divider || item.isCore || hasModule(item.moduleId) || isLocked(item.moduleId)).map((item, idx) => {
            if (item.divider) {
              return (
                <Box key={`divider-${idx}`} sx={{ px: 1, pt: 2, pb: 0.5 }}>
                  <Divider sx={{ mb: 1 }} />
                  {item.sectionLabel && (
                    <Typography variant="caption" sx={{ px: 1, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'text.disabled', fontSize: '0.7rem' }}>
                      {item.sectionLabel}
                    </Typography>
                  )}
                </Box>
              );
            }

            const isSelected = location.pathname === item.path ||
              (item.matchPrefix ? location.pathname.startsWith(item.matchPrefix) : (item.path !== '/dashboard' && location.pathname.startsWith(item.path)));

            // Module verrouille (non inclus au plan) : grise + cadenas + upsell.
            const locked = !item.isCore && !hasModule(item.moduleId) && isLocked(item.moduleId);

            return (
              <ListItem key={item.text} disablePadding sx={{ mb: 0.25 }}>
                <Tooltip title={collapsed ? item.text : (locked ? t('navigation:menu.includedInPro') : '')} placement="right" arrow>
                <ListItemButton
                  selected={isSelected && !locked}
                  onClick={() => locked ? setLockedModuleName(item.text) : handleModuleClick(item)}
                  data-tutorial={`menu-${item.moduleId}`}
                  sx={{
                    minHeight: 40,
                    width: '100%',
                    px: collapsed ? 0 : 1.25,
                    justifyContent: collapsed ? 'center' : 'flex-start',
                    borderRadius: 1.25,
                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                    position: 'relative',
                    overflow: 'hidden',
                    opacity: locked ? 0.55 : 1,
                    '&:hover': {
                      bgcolor: alpha(theme.palette.primary.main, 0.07),
                    },
                    '&.Mui-selected': {
                      bgcolor: mode === 'light'
                        ? alpha(theme.palette.primary.main, 0.1)
                        : alpha(theme.palette.primary.main, 0.18),
                      // Barre d'accent à gauche uniquement quand déplié (sinon
                      // elle décentre l'icône en mode replié).
                      boxShadow: collapsed
                        ? 'none'
                        : (mode === 'light'
                            ? `inset 3px 0 0 ${theme.palette.primary.main}`
                            : `inset 3px 0 0 ${theme.palette.primary.light}`),
                      '& .MuiListItemText-primary': {
                        color: mode === 'light' ? 'primary.main' : 'primary.light',
                        fontWeight: 700,
                      },
                      '&:hover': {
                        bgcolor: alpha(theme.palette.primary.main, 0.14),
                      },
                    },
                  }}
                >
                  <ListItemIcon sx={{ minWidth: collapsed ? 0 : 36, justifyContent: 'center', color: isSelected ? 'primary.main' : 'text.secondary' }}>
                    <IconImage
                      src={item.iconSrc}
                      alt={item.text}
                      size={22}
                      withBackground={mode === 'dark'}
                      style={{ filter: isSelected ? `drop-shadow(0 2px 4px ${alpha(theme.palette.primary.main, 0.3)})` : 'none' }}
                    />
                  </ListItemIcon>
                  {!collapsed && (
                    <ListItemText
                      primary={item.text}
                      primaryTypographyProps={{
                        fontSize: '0.875rem',
                        noWrap: true,
                        fontWeight: isSelected ? 700 : 500,
                        color: isSelected ? 'primary.main' : 'text.secondary',
                      }}
                    />
                  )}
                  {!collapsed && locked && (
                    <LockIcon sx={{ fontSize: 15, color: 'text.disabled', ml: 0.5 }} />
                  )}
                </ListItemButton>
                </Tooltip>
              </ListItem>
            );
          })}
        </List>
      </Box>

      {/* Bottom Section */}
      <Box sx={{ px: collapsed ? 1 : 2, pb: 3 }}>
        {/* Utilisateurs : masque en plan Gratuit (1 siege, rien a gerer). */}
        {userPermissions?.can_manage_users && !(planModules.length > 0 && !planModules.includes('accounting')) && (
          <ListItem disablePadding sx={{ mb: 1 }}>
            <Tooltip title={collapsed ? t('navigation:menu.users') : ''} placement="right" arrow>
            <ListItemButton
              onClick={() => navigate('/settings/users')}
              sx={{
                minHeight: 40, width: '100%', borderRadius: 1.25,
                px: collapsed ? 0 : 1.5,
                justifyContent: collapsed ? 'center' : 'flex-start',
                '&:hover': { bgcolor: alpha(theme.palette.action.hover, 0.08) }
              }}
            >
              <ListItemIcon sx={{ minWidth: collapsed ? 0 : 40, justifyContent: 'center' }}>
                {mode === 'dark' ? (
                  <Box sx={{
                    width: 30, height: 30, borderRadius: '8px',
                    bgcolor: '#fef7ed',
                    boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                  }}>
                    <SupervisorAccount sx={{ fontSize: 18, color: '#475569' }} />
                  </Box>
                ) : (
                  <SupervisorAccount sx={{ fontSize: 22, color: 'text.secondary' }} />
                )}
              </ListItemIcon>
              {!collapsed && (
                <ListItemText
                  primary={t('navigation:menu.users')}
                  primaryTypographyProps={{ fontSize: '0.9rem', fontWeight: 500, color: 'text.secondary' }}
                />
              )}
            </ListItemButton>
            </Tooltip>
          </ListItem>
        )}
        <ListItem disablePadding>
          <Tooltip title={collapsed ? t('navigation:menu.settings') : ''} placement="right" arrow>
          <ListItemButton
            onClick={() => navigate('/settings')}
            data-tutorial="menu-settings"
            sx={{
              minHeight: 40, width: '100%', borderRadius: 1.25,
              px: collapsed ? 0 : 1.5,
              justifyContent: collapsed ? 'center' : 'flex-start',
              '&:hover': { bgcolor: alpha(theme.palette.action.hover, 0.08) }
            }}
          >
            <ListItemIcon sx={{ minWidth: collapsed ? 0 : 40, justifyContent: 'center' }}>
              <IconImage
                src="/icon/setting.png"
                alt={t('navigation:menu.settings')}
                size={22}
                withBackground={mode === 'dark'}
              />
            </ListItemIcon>
            {!collapsed && (
              <ListItemText
                primary={t('navigation:menu.settings')}
                primaryTypographyProps={{ fontSize: '0.9rem', fontWeight: 500, color: 'text.secondary' }}
              />
            )}
          </ListItemButton>
          </Tooltip>
        </ListItem>
      </Box>
    </Box>
  );

  // Calculer isMainPage pour utilisation dans plusieurs endroits
  const path = location.pathname;
  const mainPages = ['/dashboard', '/suppliers', '/purchase-orders', '/invoices', '/products', '/clients', '/ai-chat', /* '/e-sourcing', */ '/contracts'];
  const isMainPage = mainPages.some(page => path === page);

  return (
    <AINotificationProvider>
      <Snowfall />
      <Box sx={{ display: 'flex', minHeight: '100vh' }}>
        {/* Top Bar - Design Premium avec effet Morphism */}
        <AppBar
          position="fixed"
          elevation={0}
          sx={{
            // Barre détachée et flottante : marges autour, coins arrondis,
            // ombre neumorphique (effet "carte qui flotte").
            width: { xs: 'calc(100% - 20px)', md: `calc(100% - ${sidebarWidth}px - 32px)` },
            ml: { xs: '10px', md: `${sidebarWidth + 16}px` },
            mr: { xs: '10px', md: '16px' },
            // Marge haute + hauteur de la status bar / encoche (app native).
            mt: { xs: 'calc(6px + env(safe-area-inset-top, 0px))', md: 1 },
            borderRadius: 1.5,
            bgcolor: 'background.paper',
            border: 'none',
            boxShadow: mode === 'light'
              ? '0 1px 2px rgba(15,23,42,0.04), 0 0 0 1px rgba(15,23,42,0.07)'
              : '0 1px 2px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.06)',
            color: 'text.primary',
            transition: 'width 0.25s ease, margin-left 0.25s ease',
          }}
        >
          <Toolbar sx={{ minHeight: { xs: 48, sm: 56 }, px: { xs: 1, sm: 2.5 }, gap: { xs: 0.5, sm: 1 } }}>

            {/* Navigation mobile - Bouton menu/retour + Titre */}
            {(() => {
              // Utiliser isMainPage calculé en dehors

              // Pages de détail (avec ID dans l'URL, ex: /suppliers/123)
              const isDetailPage = !isMainPage && mainPages.some(page => path.startsWith(page + '/')) && !path.endsWith('/new') && !path.endsWith('/edit') && !path.includes('/edit/');

              // Pages formulaire/wizard (tab bar cachée)
              const isFormPage = path.endsWith('/new') || path.endsWith('/edit') || path.includes('/edit/');
              const isWizardPage = path.includes('/wizard');

              // Afficher bouton retour sur pages où navigation nécessaire
              const showBackButton = isAIChatPage || isFormPage || isWizardPage || isDetailPage;
              // Afficher titre sur mobile pour pages de détail et formulaires
              const showTitleOnMobile = !isMainPage;

              // Vérifier si on est sur le dashboard
              const isDashboard = path === '/dashboard';

              return (
                <Box sx={{ flexGrow: 1, display: 'flex', alignItems: 'center', gap: { xs: 0.75, sm: 1.5 } }}>
                  {/* Bouton retour sur mobile OU contrôles période (dashboard) OU bouton "Nouveau" sur pages principales */}
                  {showBackButton ? (
                    <IconButton
                      onClick={() => navigate(-1)}
                      size="small"
                      sx={{
                        display: { xs: 'flex', md: 'none' },
                        p: 0.75,
                        borderRadius: '4px',
                        color: 'text.primary',
                        bgcolor: alpha(theme.palette.primary.main, 0.08),
                        transition: 'all 0.2s ease',
                        '&:hover': {
                          bgcolor: alpha(theme.palette.primary.main, 0.15),
                        }
                      }}
                    >
                      <ArrowBack sx={{ fontSize: 18 }} />
                    </IconButton>
                  ) : isDashboard && contextualActions?.periodControls ? (
                    // Afficher les contrôles de période à gauche sur mobile pour le dashboard
                    <Box sx={{
                      display: { xs: 'flex', md: 'none' },
                      alignItems: 'center',
                      gap: 0.5,
                      mr: { xs: 0, sm: 1 },
                      '& .period-selector-button': {
                        px: '8px !important',
                        py: '6px !important',
                        fontSize: '0.75rem !important',
                        '& span': {
                          maxWidth: 70,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }
                      }
                    }}>
                      <PeriodSelector
                        period={contextualActions.currentPeriod}
                        onChange={contextualActions.onPeriodChange}
                      />
                      <Tooltip title={t('common:buttons.refresh')}>
                        <IconButton
                          onClick={contextualActions.onRefresh}
                          size="small"
                          sx={{
                            p: 0.75,
                            borderRadius: 1,
                            color: 'text.secondary',
                            '&:hover': {
                              color: 'primary.main',
                              bgcolor: alpha(theme.palette.primary.main, 0.08)
                            }
                          }}
                        >
                          <Refresh sx={{ fontSize: 16 }} />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  ) : isMainPage && contextualActions?.action ? (
                    // Afficher le bouton "Nouveau" à gauche sur mobile pour les pages principales
                    <Button
                      variant="contained"
                      startIcon={contextualActions.action.icon}
                      onClick={contextualActions.action.onClick}
                      disableElevation
                      size="small"
                      sx={{
                        display: { xs: 'flex', md: 'none' },
                        borderRadius: '4px',
                        fontWeight: 600,
                        px: 1.5,
                        py: 0.75,
                        fontSize: '0.75rem',
                        mr: { xs: 0, sm: 1 },
                        background: theme.palette.primary.main,
                        color: 'white',
                        textTransform: 'none',
                        boxShadow: `0 2px 8px ${alpha(theme.palette.primary.main, 0.3)}`,
                        transition: 'all 0.2s ease',
                        '&:hover': {
                          transform: 'translateY(-1px)',
                          boxShadow: `0 4px 12px ${alpha(theme.palette.primary.main, 0.4)}`,
                          background: theme.palette.primary.dark,
                        },
                        '& .MuiButton-startIcon': {
                          marginRight: 0.5,
                          '& svg': {
                            fontSize: '1rem',
                          }
                        }
                      }}
                    >
                      {t('navigation:topBar.new', 'Nouveau')}
                    </Button>
                  ) : (
                    <IconButton
                      color="inherit"
                      aria-label={t('navigation:topBar.openDrawer')}
                      edge="start"
                      onClick={handleDrawerToggle}
                      sx={{
                        display: { xs: 'none', md: 'none' }, // Masqué sur mobile car géré par le bottom nav
                        mr: { xs: 0, sm: 2 },
                        borderRadius: 1,
                        p: 0.75,
                        color: 'text.primary',
                        '&:hover': {
                          bgcolor: alpha(theme.palette.action.hover, 0.08),
                        }
                      }}
                    >
                      <MenuIcon />
                    </IconButton>
                  )}

                  {/* Indicateur de page actif - petit accent coloré (desktop only) */}
                  <Box
                    sx={{
                      width: 4,
                      height: 24,
                      borderRadius: 2,
                      background: theme.palette.primary.main,
                      boxShadow: `0 0 12px ${alpha(theme.palette.primary.main, 0.4)}`,
                      display: { xs: 'none', md: 'block' },
                    }}
                  />

                  {/* Titre de la page - Utilise l'espace disponible */}
                  <Typography
                    variant="h6"
                    noWrap
                    sx={{
                      fontWeight: 700,
                      fontSize: { xs: '0.9rem', sm: '1.15rem' },
                      flex: 1, // Prend l'espace disponible
                      color: theme.palette.text.primary,
                      letterSpacing: '-0.02em',
                      // Toujours afficher le titre (y compris sur pages principales sur mobile)
                      display: 'block',
                    }}
                  >
                    {contextualActions?.title || 'Procura'}
                  </Typography>
                </Box>
              );
            })()}

            {/* Chip d'essai (visible mobile + desktop, rien si pas d'essai) */}
            <Box sx={{ mr: { xs: 0.5, sm: 1 }, display: 'flex', alignItems: 'center' }}>
              <TrialChip />
            </Box>

            {/* Period Selector - Global Dashboard Control (optimisé mobile) */}
            {contextualActions?.periodControls && (
              <Box sx={{
                // Cacher sur mobile pour le dashboard (affiché à gauche à la place)
                display: { 
                  xs: isMainPage && path === '/dashboard' ? 'none' : 'flex',
                  md: 'flex' 
                },
                alignItems: 'center',
                gap: { xs: 0.5, sm: 1.5 },
                mr: { xs: 0, sm: 2 },
                // Sur mobile, le sélecteur s'adapte
                '& .period-selector-button': {
                  px: { xs: '8px !important', sm: '12px !important' },
                  py: { xs: '6px !important', sm: '8px !important' },
                  fontSize: { xs: '0.75rem !important', sm: '0.875rem !important' },
                  '& span': {
                    maxWidth: { xs: 70, sm: 'none' },
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }
                }
              }}>
                <PeriodSelector
                  period={contextualActions.currentPeriod}
                  onChange={contextualActions.onPeriodChange}
                />
                <Tooltip title={t('common:buttons.refresh')}>
                  <IconButton
                    onClick={contextualActions.onRefresh}
                    size="small"
                    sx={{
                      p: { xs: 0.75, sm: 1 },
                      borderRadius: 1,
                      color: 'text.secondary',
                      '&:hover': {
                        color: 'primary.main',
                        bgcolor: alpha(theme.palette.primary.main, 0.08)
                      }
                    }}
                  >
                    <Refresh sx={{ fontSize: { xs: 16, sm: 18 } }} />
                  </IconButton>
                </Tooltip>
              </Box>
            )}

            {/* Contextual Actions - Boutons Rectangles Adoucis */}
            <Box sx={{ 
              display: { 
                xs: contextualActions?.action ? 'none' : 'flex', 
                md: 'flex' 
              }, 
              alignItems: 'center', 
              gap: 1 
            }}>
              {React.isValidElement(contextualActions?.actions) ? (
                contextualActions.actions
              ) : (
                contextualActions?.actions?.map((action, index) => (
                  action.isIconOnly ? (
                    <Tooltip key={index} title={action.tooltip || action.label}>
                      <IconButton
                        onClick={action.onClick}
                        size="small"
                        sx={{
                          color: 'text.secondary',
                          mr: 1,
                          p: 1,
                          borderRadius: 1,
                          '&:hover': { color: 'primary.main', bgcolor: alpha(theme.palette.primary.main, 0.08) }
                        }}
                      >
                        {action.icon}
                      </IconButton>
                    </Tooltip>
                  ) : (
                    <Button
                      key={index}
                      variant="outlined"
                      startIcon={action.icon}
                      onClick={action.onClick}
                      size="small"
                      sx={{
                        borderRadius: 1,
                        textTransform: 'none',
                        fontWeight: 600,
                        px: 2,
                        py: 0.75,
                        display: { xs: 'none', sm: 'inline-flex' }, // Hide text buttons on mobile if list is long
                        color: 'text.primary',
                        borderColor: alpha(theme.palette.divider, 0.1),
                        '&:hover': {
                          borderColor: 'primary.main',
                          bgcolor: alpha(theme.palette.primary.main, 0.04)
                        }
                      }}
                    >
                      {action.label}
                    </Button>
                  )
                ))
              )}
            </Box>

            {/* Legacy Primary Action - Bouton Premium avec effet Glow */}
            {contextualActions?.action && !contextualActions?.actions && (
              <Button
                variant="contained"
                startIcon={contextualActions.action.icon}
                onClick={contextualActions.action.onClick}
                disableElevation
                sx={{
                  borderRadius: '4px',
                  fontWeight: 600,
                  px: { xs: 2, sm: 3 },
                  py: 1,
                  fontSize: '0.875rem',
                  mr: 2,
                  // Cacher sur mobile pour les pages principales (affiché à gauche à la place)
                  display: { 
                    xs: isMainPage ? 'none' : 'flex',
                    md: 'flex' 
                  },
                  background: theme.palette.primary.main,
                  color: 'white',
                  textTransform: 'none',
                  position: 'relative',
                  overflow: 'hidden',
                  boxShadow: `0 4px 16px ${alpha(theme.palette.primary.main, 0.35)}`,
                  transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                  '&:hover': {
                    transform: 'translateY(-1px)',
                    boxShadow: `0 8px 24px ${alpha(theme.palette.primary.main, 0.45)}`,
                    background: theme.palette.primary.dark,
                  },
                  '&:active': {
                    transform: 'translateY(0)',
                  }
                }}
              >
                {isMobile ? t('navigation:topBar.new', 'Nouveau') : (contextualActions.action.label || t('navigation:topBar.new', 'Nouveau'))}
              </Button>
            )}

            {/* Report Button */}
            {reportAction && (
              <IconButton
                onClick={reportAction.onClick}
                sx={{
                  mr: 2,
                  borderRadius: 1,
                  color: 'text.secondary',
                  border: `1px solid ${theme.palette.divider}`,
                  p: 1,
                  '&:hover': { bgcolor: alpha(theme.palette.action.hover, 0.05), borderColor: 'text.primary' }
                }}
              >
                <PictureAsPdf sx={{ fontSize: 20 }} />
              </IconButton>
            )}

            {/* Langue (enregistrée dans le compte de la personne) */}
            {/* Mobile : langue et thème passent dans le menu du profil (barre moins chargée) */}
            <LanguageSwitcher sx={{ mr: 1, display: { xs: 'none', sm: 'inline-flex' } }} />

            {/* Theme Toggle - Design Premium (compact sur mobile) */}
            <Tooltip title={mode === 'dark' ? t('navigation:topBar.lightMode') : t('navigation:topBar.darkMode')}>
              <IconButton
                onClick={toggleColorMode}
                sx={{
                  display: { xs: 'none', sm: 'inline-flex' },
                  color: 'text.secondary',
                  mr: { xs: 0.5, sm: 1 },
                  p: { xs: 0.75, sm: 1 },
                  borderRadius: '4px',
                  bgcolor: mode === 'dark'
                    ? alpha('#ffffff', 0.05)
                    : alpha('#000000', 0.03),
                  border: `1px solid ${alpha(mode === 'dark' ? '#ffffff' : '#000000', 0.06)}`,
                  transition: 'all 0.3s ease',
                  '&:hover': {
                    bgcolor: mode === 'dark'
                      ? alpha('#ffffff', 0.1)
                      : alpha('#000000', 0.06),
                    transform: 'rotate(15deg)',
                  }
                }}
              >
                {mode === 'dark' ? (
                  <LightMode sx={{
                    fontSize: { xs: 18, sm: 20 },
                    color: '#f59e0b',
                    filter: 'drop-shadow(0 0 4px rgba(245, 158, 11, 0.4))'
                  }} />
                ) : (
                  <DarkMode sx={{
                    fontSize: { xs: 18, sm: 20 },
                    color: '#6366f1',
                  }} />
                )}
              </IconButton>
            </Tooltip>

            {/* User Profile - Design Premium avec anneau (compact sur mobile) */}
            <Tooltip title={t('navigation:userMenu.profile', 'Profil')}>
              <IconButton
                onClick={handleMenuClick}
                sx={{
                  ml: { xs: 0, sm: 0.5 },
                  p: 0.5,
                  borderRadius: '50%',
                  transition: 'all 0.3s ease',
                  '&:hover': {
                    transform: 'scale(1.05)',
                  }
                }}
                data-tutorial="profile-menu"
              >
                <AvatarWithBadge>
                  <Avatar
                    src={userProfile?.avatar || undefined}
                    sx={{
                      width: { xs: 28, sm: 34 },
                      height: { xs: 28, sm: 34 },
                      bgcolor: userProfile?.avatar
                        ? 'transparent'
                        : theme.palette.primary.main,
                      fontSize: { xs: '0.75rem', sm: '0.85rem' },
                      fontWeight: 700,
                      border: `2px solid ${alpha(theme.palette.primary.main, 0.3)}`,
                    }}
                  >
                    {!userProfile?.avatar && getUserInitials()}
                  </Avatar>
                </AvatarWithBadge>
              </IconButton>
            </Tooltip>

            <Menu
              anchorEl={anchorEl}
              open={Boolean(anchorEl)}
              onClose={handleMenuClose}
              transformOrigin={{ horizontal: 'right', vertical: 'top' }}
              anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
              PaperProps={{
                elevation: 3,
                sx: {
                  mt: 1.5,
                  minWidth: 200,
                  borderRadius: 1.5,
                  border: `1px solid ${theme.palette.divider}`,
                },
              }}
            >
              <MenuItem
                onClick={() => { navigate('/settings'); handleMenuClose(); }}
                sx={{ py: 1.25, px: 2, fontSize: '0.875rem', gap: 1.5 }}
              >
                <ListItemIcon sx={{ minWidth: 32 }}>
                  <Tune fontSize="small" />
                </ListItemIcon>
                {t('navigation:userMenu.settings')}
              </MenuItem>
              <MenuItem
                onClick={() => { handleMenuClose(); window.dispatchEvent(new CustomEvent('start-tutorial')); }}
                sx={{ py: 1.25, px: 2, fontSize: '0.875rem', gap: 1.5 }}
              >
                <ListItemIcon sx={{ minWidth: 32 }}>
                  <School fontSize="small" />
                </ListItemIcon>
                {t('onboarding:tutorial.button.launch')}
              </MenuItem>
              <MenuItem
                onClick={() => { navigate('/help'); handleMenuClose(); }}
                sx={{ py: 1.25, px: 2, fontSize: '0.875rem', gap: 1.5 }}
              >
                <ListItemIcon sx={{ minWidth: 32 }}>
                  <HelpOutlineIcon fontSize="small" />
                </ListItemIcon>
                {t('onboarding:tutorial.button.documentation')}
              </MenuItem>
              
              <Divider sx={{ my: 0.5 }} />

              {/* Mobile seulement : thème et langue (retirés de la barre du haut) */}
              <MenuItem
                onClick={() => { toggleColorMode(); }}
                sx={{ display: { xs: 'flex', sm: 'none' }, py: 1.25, px: 2, fontSize: '0.875rem', gap: 1.5 }}
              >
                <ListItemIcon sx={{ minWidth: 32 }}>
                  {mode === 'dark' ? <LightMode fontSize="small" /> : <DarkMode fontSize="small" />}
                </ListItemIcon>
                {mode === 'dark' ? t('navigation:topBar.lightMode') : t('navigation:topBar.darkMode')}
              </MenuItem>
              <Box sx={{ display: { xs: 'flex', sm: 'none' }, alignItems: 'center', px: 1, py: 0.25 }}>
                <LanguageSwitcher sx={{ px: 1, py: 1 }} />
              </Box>
              <Divider sx={{ my: 0.5, display: { xs: 'block', sm: 'none' } }} />

              <NotificationsMenuItem handleMenuClose={handleMenuClose} />
              
              <Divider sx={{ my: 0.5 }} />
              <MenuItem onClick={handleLogout} disabled={loggingOut} sx={{ py: 1.25, px: 2, fontSize: '0.875rem', gap: 1.5, color: 'error.main' }}>
                <ListItemIcon sx={{ minWidth: 32, color: 'error.main' }}>
                  {loggingOut ? <CircularProgress size={16} color="inherit" /> : <PowerSettingsNew fontSize="small" />}
                </ListItemIcon>
                {loggingOut ? t('offline:logout.syncing') : t('navigation:userMenu.logout')}
              </MenuItem>
            </Menu>
          </Toolbar>
        </AppBar>

        {/* Sidebar */}
        <Box component="nav" sx={{ width: { md: sidebarWidth }, flexShrink: { md: 0 }, transition: 'width 0.25s ease' }}>
          {/* Mobile Drawer */}
          <Drawer
            variant="temporary"
            open={mobileOpen}
            onClose={handleDrawerToggle}
            ModalProps={{ keepMounted: true }}
            sx={{
              display: { xs: 'block', md: 'none' },
              '& .MuiDrawer-paper': {
                boxSizing: 'border-box',
                width: drawerWidth,
                bgcolor: 'background.paper',
              },
            }}
          >
            {drawer}
          </Drawer>

          {/* Desktop Drawer */}
          <Drawer
            variant="permanent"
            sx={{
              display: { xs: 'none', md: 'block' },
              // Sidebar flottante : détachée des bords (marges), arrondie,
              // ombre neumorphique — reste dans sa colonne réservée (sidebarWidth).
              '& .MuiDrawer-paper': {
                boxSizing: 'border-box',
                width: sidebarWidth - 16,
                left: 8,
                top: 8,
                height: 'calc(100% - 16px)',
                borderRadius: '8px',
                overflowX: 'hidden',
                transition: 'width 0.25s ease',
                bgcolor: 'background.paper',
                border: 'none',
                boxShadow: mode === 'light'
                  ? '0 1px 2px rgba(15,23,42,0.04), 0 0 0 1px rgba(15,23,42,0.07)'
                  : '0 1px 2px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.06)',
              },
            }}
            open
          >
            {drawer}
          </Drawer>
        </Box>

        {/* Main Content */}
        <Box
          component="main"
          sx={{
            flexGrow: 1,
            // élément flex : sans minWidth 0 il s'élargit au contenu le plus large et la page
            // déborde horizontalement sur téléphone (ex. pages Comptabilité)
            minWidth: 0,
            p: { xs: 1.25, sm: 2 },
            // Espace réservé à la tab bar mobile seulement quand elle est affichée
            pb: {
              xs: isTabBarHidden(location.pathname)
                ? 'calc(16px + env(safe-area-inset-bottom, 0px))'
                : 'calc(72px + env(safe-area-inset-bottom, 0px))',
              md: 2,
            },
            width: { md: `calc(100% - ${sidebarWidth}px)` },
            transition: 'width 0.25s ease',
            minHeight: '100vh',
            bgcolor: 'background.default',
          }}
        >
          {/* Espaceur : tient compte de la barre flottante + status bar / encoche
              (la barre a mt = 12px + safe-area-inset-top, donc le spacer doit
              ajouter cette meme hauteur sinon le contenu passe dessous). */}
          <Box sx={{
            height: {
              xs: 'calc(50px + env(safe-area-inset-top, 0px))',
              sm: 56,
            },
          }} />
          <PastDueBanner />
          <Box sx={{ maxWidth: '1400px', mx: 'auto' }}>
            <LayoutGroup>
              <PageTransition locationKey={location.pathname}>
                {/* Changement de langue : la page se recharge pour que son titre et ses textes suivent */}
                <Outlet key={i18n.language} />
              </PageTransition>
            </LayoutGroup>
          </Box>
        </Box>

        {/* Mobile Bottom Navigation */}
        <MobileBottomNav
          enabledModules={enabledModules}
          isAiLocked={!hasModule('ai-assistant') && isLocked('ai-assistant')}
          onAiLockedClick={() => setLockedModuleName(t('navigation:menu.aiAssistant'))}
        />

        {/* Module Activation Dialog */}
        <ModuleActivationDialog
          open={moduleActivationDialogOpen}
          moduleId={selectedModule}
          onClose={() => setModuleActivationDialogOpen(false)}
          onActivate={handleActivateModule}
        />

        {/* Upsell : clic sur un module verrouille (non inclus au plan) */}
        <UpgradeLockDialog
          open={Boolean(lockedModuleName)}
          moduleName={lockedModuleName}
          onClose={() => setLockedModuleName(null)}
        />

        {/* Deconnexion avec des modifications pas encore envoyees */}
        <Dialog open={logoutPending > 0} onClose={() => setLogoutPending(0)} maxWidth="xs" fullWidth>
          <DialogTitle sx={{ fontSize: '1rem', fontWeight: 600, pb: 1 }}>{t('offline:logout.title')}</DialogTitle>
          <DialogContent sx={{ pb: 1 }}>
            <DialogContentText sx={{ fontSize: '0.875rem' }}>
              {t('offline:logout.body', { count: logoutPending })}
            </DialogContentText>
          </DialogContent>
          <DialogActions sx={{ px: 2, pb: 1.5 }}>
            <Button size="small" onClick={() => setLogoutPending(0)}>{t('offline:logout.cancel')}</Button>
            <Button size="small" variant="contained" color="error" onClick={doLogout}>{t('offline:logout.confirm')}</Button>
          </DialogActions>
        </Dialog>

        {/* Tutorial System */}
        <SimpleTutorial />

        {/* PWA Installation Prompt */}
        <InstallPWAPrompt />

        {/* Onboarding checklist for new users */}
        <OnboardingChecklist />

        {/* Contextual AI panel — floating button + right drawer */}
        <ContextualAIPanel />
      </Box>
    </AINotificationProvider>
  );
}

export default MainLayout;
