import React, { useState, useMemo, useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import {
  Box,
  Drawer,
  AppBar,
  Toolbar,
  List,
  Typography,
  IconButton,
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
  Collapse,
} from '@mui/material';
import { LayoutGroup } from 'framer-motion';
import {
  Add,
  Refresh,
  DarkModeOutlined,
  LightModeOutlined,
  PictureAsPdfOutlined,
  Notifications,
  Lightbulb,
  Menu as MenuIcon,
  ArrowBack,
  ExpandMore,
  AssignmentOutlined,
  SupportAgentOutlined,
} from '@mui/icons-material';
import { logout } from '../store/slices/authSlice';
import { authAPI } from '../services/api';
import { useModules } from '../contexts/ModuleContext';
import { useColorMode } from '../App';
import MobileBottomNav from '../components/MobileBottomNav';
import ModuleActivationDialog from '../components/ModuleActivationDialog';
import IconImage from '../components/IconImage';
import NavIcon from '../components/NavIcon';
import BrandMark from '../components/brand/BrandMark';
import TutorialButton from '../components/tutorial/TutorialButton';
import SimpleTutorial from '../components/tutorial/SimpleTutorial';
import AINotificationProvider from '../components/AI/AINotificationProvider';
import InstallPWAPrompt from '../components/InstallPWAPrompt';
import OfflineIndicator from '../components/OfflineIndicator';
import SupportDialog from '../components/support/SupportDialog';
import PassageFab from '../components/crm/PassageFab';
import { useNotification } from '../contexts/NotificationContext';
import { useTranslation } from 'react-i18next';
import useKeyboardShortcuts from '../hooks/useKeyboardShortcuts';
import { NAV_GROUPS, isNavItemVisible, resolvePageMeta } from './navConfig';

const drawerWidth = 248;
const HEADER_HEIGHT = 56;

export { default as BrandMark } from '../components/brand/BrandMark';

function MainLayout() {
  const { t } = useTranslation(['navigation', 'common']);
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [anchorEl, setAnchorEl] = useState(null);
  const [dashboardPeriod, setDashboardPeriod] = useState('last_30_days');
  const [aiChatStats, setAiChatStats] = useState(null);
  const [supportOpen, setSupportOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState({});
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const { toggleColorMode, mode } = useColorMode();
  const isAIChatPage = location.pathname === '/ai-chat' || location.pathname.startsWith('/ai-chat/');

  const { modules: enabledModules, hasModule } = useModules();
  const { getModuleCount } = useNotification();

  useKeyboardShortcuts();

  useEffect(() => {
    const handlePeriodChange = (event) => {
      if (event.detail?.period) setDashboardPeriod(event.detail.period);
    };
    window.addEventListener('dashboard-period-change', handlePeriodChange);
    return () => window.removeEventListener('dashboard-period-change', handlePeriodChange);
  }, []);

  // Stats de l'assistant IA (boutons de l'en-tête sur /ai-chat)
  useEffect(() => {
    const handleAIStatsUpdate = (event) => {
      if (event.detail?.stats) setAiChatStats(event.detail.stats);
    };
    window.addEventListener('ai-chat-stats-update', handleAIStatsUpdate);
    return () => window.removeEventListener('ai-chat-stats-update', handleAIStatsUpdate);
  }, []);

  const handleAIChatNotificationsClick = () => window.dispatchEvent(new CustomEvent('ai-chat-open-notifications'));
  const handleAIChatSuggestionsClick = () => window.dispatchEvent(new CustomEvent('ai-chat-open-suggestions'));
  const handleAIChatImportReviewsClick = () => navigate('/ai-chat/import-reviews');

  const [user, setUser] = useState(null);
  const [userPermissions, setUserPermissions] = useState(null);
  const [moduleActivationDialogOpen, setModuleActivationDialogOpen] = useState(false);
  const [selectedModule, setSelectedModule] = useState(null);
  const [reportAction, setReportAction] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const response = await authAPI.getProfile();
        setUser(response.data);
        setUserPermissions(response.data.permissions);
      } catch (error) {
        console.error('Error fetching user permissions:', error);
      }
    })();
  }, []);

  // Bouton « Rapport PDF » enregistré par certaines pages
  useEffect(() => {
    const handleReportAction = (event) => {
      if (event.detail?.onClick) {
        setReportAction({
          onClick: event.detail.onClick,
          label: event.detail.label || t('navigation:topBar.report', 'Rapport PDF'),
        });
      }
    };
    const handleClearReportAction = () => setReportAction(null);
    window.addEventListener('register-report-action', handleReportAction);
    window.addEventListener('clear-report-action', handleClearReportAction);
    return () => {
      window.removeEventListener('register-report-action', handleReportAction);
      window.removeEventListener('clear-report-action', handleClearReportAction);
    };
  }, [t]);

  // ---------------------------------------------------------------------
  // Navigation : groupes visibles pour cet utilisateur
  // ---------------------------------------------------------------------
  const visibleGroups = useMemo(() => {
    const ctx = { user, userPermissions, hasModule };
    return NAV_GROUPS
      .map((g) => ({ ...g, items: g.items.filter((item) => isNavItemVisible(item, ctx)) }))
      .filter((g) => g.items.length > 0);
  }, [user, userPermissions, hasModule]);

  const matchesPath = (p) => location.pathname === p || location.pathname.startsWith(p + '/');

  // Une seule entrée active : celle dont le chemin correspondant est le plus long.
  const activeMenuPath = useMemo(() => {
    let best = null;
    visibleGroups.forEach((g) => g.items.forEach((item) => {
      [item, ...(item.children || [])].forEach((entry) => {
        if (matchesPath(entry.path) && (!best || entry.path.length > best.length)) best = entry.path;
      });
    }));
    return best;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleGroups, location.pathname]);

  const isInSection = (item) =>
    matchesPath(item.path)
    || (item.children || []).some((c) => matchesPath(c.path))
    || (item.matchPrefixes || []).some((p) => matchesPath(p));

  const handleDrawerToggle = () => setMobileOpen(!mobileOpen);
  const handleMenuClick = (event) => setAnchorEl(event.currentTarget);
  const handleMenuClose = () => setAnchorEl(null);

  const handleLogout = () => {
    dispatch(logout());
    navigate('/login');
  };

  const go = (path) => {
    navigate(path);
    if (isMobile) setMobileOpen(false);
  };

  const handleModuleClick = (item) => {
    const modules = item.anyModule || [item.moduleId];
    if (item.isCore || modules.some((m) => hasModule(m))) {
      if (item.children) setOpenGroups((s) => ({ ...s, [item.path]: true }));
      go(item.path);
    } else {
      setSelectedModule(item.moduleId);
      setModuleActivationDialogOpen(true);
    }
  };

  const handleActivateModule = async () => {
    setModuleActivationDialogOpen(false);
    navigate('/settings/modules');
  };

  // ---------------------------------------------------------------------
  // En-tête : titre de la page + action principale
  // ---------------------------------------------------------------------
  const pageMeta = resolvePageMeta(location.pathname);

  const getContextualActions = () => {
    const currentPath = location.pathname;

    if (currentPath.startsWith('/healthcare/laboratory/subcontractors')) {
      return {
        actions: [
          {
            label: 'Tarifs par défaut',
            onClick: () => navigate('/healthcare/laboratory/subcontractors/default-prices'),
            active: currentPath === '/healthcare/laboratory/subcontractors/default-prices',
          },
          {
            label: 'Statistiques',
            onClick: () => navigate('/healthcare/laboratory/subcontractors/stats'),
            active: currentPath === '/healthcare/laboratory/subcontractors/stats',
          },
          {
            label: 'Saisie dépôt',
            onClick: () => navigate('/healthcare/laboratory/subcontractors/batch-order'),
            active: currentPath === '/healthcare/laboratory/subcontractors/batch-order',
          },
        ],
      };
    }

    const add = (label, to) => ({ label, icon: <Add fontSize="small" />, onClick: () => navigate(to) });

    switch (currentPath) {
      case '/suppliers':
        return { action: add(t('navigation:topBar.newSupplier', 'Nouveau fournisseur'), '/suppliers/new') };
      case '/purchase-orders':
        return { action: add(t('navigation:topBar.newPurchaseOrder', 'Nouveau bon de commande'), '/purchase-orders/new') };
      case '/invoices':
        return { action: add('Nouvelle facture', '/invoices/new') };
      // /products : l'action « Nouveau produit » est dans la page (une seule action).
      // /clients (Soldes patients) : les patients se créent dans Patients.
      case '/e-sourcing/events':
        return { action: add(t('navigation:topBar.newRfqEvent', 'Nouvel événement'), '/e-sourcing/events/new') };
      case '/contracts':
        return { action: add(t('navigation:topBar.newContract', 'Nouveau contrat'), '/contracts/new') };
      case '/migration/jobs':
        return {
          action: {
            label: t('navigation:topBar.newImport', 'Nouvel import'),
            icon: <IconImage src="/icon/migration.png" alt="Import" size={18} />,
            onClick: () => navigate('/migration/wizard'),
          },
        };
      case '/ai-chat':
        return {
          action: {
            label: isMobile ? '' : t('navigation:topBar.newConversation', 'Nouvelle conversation'),
            icon: <Add fontSize="small" />,
            onClick: () => window.dispatchEvent(new CustomEvent('ai-chat-new-conversation')),
          },
        };
      default:
        return {};
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const contextualActions = useMemo(() => getContextualActions(), [location.pathname, isMobile, dashboardPeriod]);

  const path = location.pathname;
  const isFormPage = path.endsWith('/new') || path.endsWith('/edit') || path.includes('/edit/') || path.includes('/wizard');
  // Page de détail = un segment après une liste connue (ex: /healthcare/patients/<id>)
  const isDetailPage = /^\/(healthcare\/[a-z-]+|invoices|products|clients|suppliers|purchase-orders)\/[^/]+$/.test(path)
    && !NAV_GROUPS.some((g) => g.items.some((i) => [i, ...(i.children || [])].some((c) => c.path === path)));
  const showBackButton = isAIChatPage || isFormPage || isDetailPage;

  const initials = user
    ? `${(user.first_name || '').charAt(0)}${(user.last_name || '').charAt(0)}`.toUpperCase() || (user.email || '?').charAt(0).toUpperCase()
    : '';
  const orgName = user?.organization?.name;

  // ---------------------------------------------------------------------
  // Barre latérale
  // ---------------------------------------------------------------------
  const navText = (selected, inSection) => ({
    fontSize: '0.8125rem',
    lineHeight: 1.3,
    fontWeight: selected || inSection ? 600 : 500,
    color: selected || inSection ? 'primary.main' : 'text.primary',
    noWrap: true,
  });

  const renderItem = (item) => {
    const selected = item.path === activeMenuPath;
    const inSection = !selected && item.children && isInSection(item);
    const expanded = item.children && (openGroups[item.path] ?? isInSection(item));
    const count = item.badge ? getModuleCount(item.moduleId) : 0;

    return (
      <Box key={item.path} component="li" sx={{ listStyle: 'none' }}>
        <ListItemButton
          selected={selected}
          onClick={() => handleModuleClick(item)}
          data-tutorial={`menu-${item.moduleId || 'core'}`}
          sx={{ minHeight: 34, px: 1.25, py: 0.5, mx: 1, my: '1px' }}
        >
          <ListItemIcon sx={{ minWidth: 32, color: selected || inSection ? 'primary.main' : 'text.secondary' }}>
            <NavIcon src={item.iconSrc} fallback={item.Icon} size={20} />
          </ListItemIcon>
          <ListItemText primary={item.text} primaryTypographyProps={navText(selected, inSection)} />
          {count > 0 && (
            <Box
              component="span"
              sx={{
                ml: 0.5,
                px: 0.75,
                minWidth: 20,
                height: 18,
                borderRadius: 1,
                fontSize: '0.6875rem',
                fontWeight: 600,
                lineHeight: '18px',
                textAlign: 'center',
                bgcolor: alpha(theme.palette.primary.main, 0.1),
                color: 'primary.main',
              }}
            >
              {count > 99 ? '99+' : count}
            </Box>
          )}
          {item.children && (
            <IconButton
              size="small"
              aria-label={expanded ? 'Replier' : 'Déplier'}
              onClick={(e) => {
                e.stopPropagation();
                setOpenGroups((s) => ({ ...s, [item.path]: !expanded }));
              }}
              sx={{ p: 0.25, ml: 0.25, color: 'text.disabled' }}
            >
              <ExpandMore sx={{ fontSize: 18, transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
            </IconButton>
          )}
        </ListItemButton>
        {item.children && (
          <Collapse in={expanded} timeout={150} unmountOnExit>
            <List disablePadding sx={{ position: 'relative', ml: '27px', mr: 1, pl: 1, borderLeft: `1px solid ${theme.palette.divider}`, mb: 0.5 }}>
              {item.children.map((child) => {
                const childSelected = child.path === activeMenuPath;
                return (
                  <ListItemButton
                    key={child.path}
                    selected={childSelected}
                    onClick={() => go(child.path)}
                    sx={{ minHeight: 30, px: 1, py: 0.25, my: '1px' }}
                  >
                    <ListItemText
                      primary={child.text}
                      primaryTypographyProps={{
                        fontSize: '0.78rem',
                        fontWeight: childSelected ? 600 : 400,
                        color: childSelected ? 'primary.main' : 'text.secondary',
                        noWrap: true,
                      }}
                    />
                  </ListItemButton>
                );
              })}
            </List>
          </Collapse>
        )}
      </Box>
    );
  };

  const drawer = (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: 'background.paper' }}>
      <Box
        sx={{
          height: HEADER_HEIGHT,
          px: 2,
          display: 'flex',
          alignItems: 'center',
          borderBottom: `1px solid ${theme.palette.divider}`,
          flexShrink: 0,
        }}
      >
        <BrandMark subtitle={orgName} onClick={() => go('/dashboard')} />
      </Box>

      <Box component="nav" aria-label="Navigation principale" sx={{ flexGrow: 1, overflowY: 'auto', py: 1 }}>
        {visibleGroups.map((group, gi) => (
          <Box key={group.id} sx={{ mb: 0.5 }}>
            {group.label && (
              <Typography
                component="div"
                sx={{
                  px: 2.25,
                  pt: gi === 0 ? 0.5 : 1.5,
                  pb: 0.5,
                  fontSize: '0.6875rem',
                  fontWeight: 600,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: 'text.disabled',
                }}
              >
                {group.label}
              </Typography>
            )}
            <List disablePadding>{group.items.map(renderItem)}</List>
          </Box>
        ))}
      </Box>
    </Box>
  );

  const headerIconSx = {
    color: 'text.secondary',
    p: 0.75,
    '&:hover': { color: 'text.primary', bgcolor: 'action.hover' },
  };

  return (
    <AINotificationProvider>
      <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
        {/* Barre latérale */}
        <Box component="aside" sx={{ width: { md: drawerWidth }, flexShrink: { md: 0 } }}>
          <Drawer
            variant="temporary"
            open={mobileOpen}
            onClose={handleDrawerToggle}
            ModalProps={{ keepMounted: true }}
            sx={{
              display: { xs: 'block', md: 'none' },
              '& .MuiDrawer-paper': { boxSizing: 'border-box', width: drawerWidth },
            }}
          >
            {drawer}
          </Drawer>
          <Drawer
            variant="permanent"
            open
            sx={{
              display: { xs: 'none', md: 'block' },
              '& .MuiDrawer-paper': {
                boxSizing: 'border-box',
                width: drawerWidth,
                borderRight: `1px solid ${theme.palette.divider}`,
              },
            }}
          >
            {drawer}
          </Drawer>
        </Box>

        {/* Colonne principale */}
        <Box sx={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <AppBar
            position="sticky"
            elevation={0}
            sx={{
              top: 0,
              bgcolor: 'background.paper',
              color: 'text.primary',
              borderBottom: `1px solid ${theme.palette.divider}`,
              zIndex: (th) => th.zIndex.drawer - 1,
            }}
          >
            <Toolbar
              disableGutters
              sx={{
                minHeight: `${HEADER_HEIGHT}px !important`,
                px: { xs: 1, sm: 2, md: 3 },
                gap: { xs: 0.5, sm: 1 },
              }}
            >
              {/* Mobile : menu, ou retour sur les pages de détail / formulaire */}
              {showBackButton && (
                <IconButton onClick={() => navigate(-1)} size="small" aria-label="Retour" sx={{ ...headerIconSx, display: { xs: 'inline-flex', md: 'none' } }}>
                  <ArrowBack sx={{ fontSize: 20 }} />
                </IconButton>
              )}
              <IconButton
                aria-label="Ouvrir le menu"
                onClick={handleDrawerToggle}
                size="small"
                sx={{ ...headerIconSx, display: { xs: showBackButton ? 'none' : 'inline-flex', md: 'none' } }}
              >
                <MenuIcon sx={{ fontSize: 22 }} />
              </IconButton>

              {/* Icône illustrée du module (identité Procura) + titre de la page */}
              {pageMeta.iconSrc && (
                <Box sx={{ display: 'flex', mr: { xs: 0.75, sm: 1.25 }, flexShrink: 0 }}>
                  <NavIcon src={pageMeta.iconSrc} size={26} />
                </Box>
              )}
              <Box sx={{ flex: 1, minWidth: 0, ml: { xs: 0.5, md: 0 } }}>
                {pageMeta.section && (
                  <Typography
                    noWrap
                    sx={{ fontSize: '0.6875rem', color: 'text.secondary', lineHeight: 1.2, fontWeight: 500, display: { xs: 'none', sm: 'block' } }}
                  >
                    {pageMeta.section}
                  </Typography>
                )}
                <Typography
                  component="h1"
                  noWrap
                  sx={{ fontSize: { xs: '0.95rem', sm: '1rem' }, fontWeight: 600, lineHeight: 1.3, letterSpacing: '-0.01em' }}
                >
                  {pageMeta.title}
                </Typography>
              </Box>

              {/* Actions de l'assistant IA */}
              {isAIChatPage && (
                <Box sx={{ display: { xs: 'none', md: 'flex' }, alignItems: 'center', gap: 0.5, mr: 1 }}>
                  <Tooltip title="Imports">
                    <IconButton size="small" onClick={handleAIChatImportReviewsClick} sx={headerIconSx}>
                      <AssignmentOutlined sx={{ fontSize: 20 }} />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Notifications">
                    <IconButton size="small" onClick={handleAIChatNotificationsClick} sx={headerIconSx}>
                      <Badge badgeContent={aiChatStats?.notifications_count || 0} color="primary" variant="dot">
                        <Notifications sx={{ fontSize: 20 }} />
                      </Badge>
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Suggestions">
                    <IconButton size="small" onClick={handleAIChatSuggestionsClick} sx={headerIconSx}>
                      <Badge badgeContent={aiChatStats?.suggestions_count || 0} color="primary" variant="dot">
                        <Lightbulb sx={{ fontSize: 20 }} />
                      </Badge>
                    </IconButton>
                  </Tooltip>
                </Box>
              )}

              {contextualActions?.periodControls && (
                <Tooltip title="Actualiser">
                  <IconButton onClick={contextualActions.onRefresh} size="small" sx={headerIconSx}>
                    <Refresh sx={{ fontSize: 18 }} />
                  </IconButton>
                </Tooltip>
              )}

              {/* Actions secondaires de la page (onglets de navigation) */}
              {contextualActions?.actions && (
                <Box sx={{ display: { xs: 'none', md: 'flex' }, gap: 0.75, mr: 1 }}>
                  {contextualActions.actions.map((action, index) => (
                    action.component ? (
                      <Box key={index}>{action.component}</Box>
                    ) : (
                      <Button
                        key={index}
                        size="small"
                        variant={action.active ? 'contained' : 'outlined'}
                        color={action.active ? 'primary' : 'inherit'}
                        startIcon={action.icon}
                        onClick={action.onClick}
                        sx={action.active ? {} : { color: 'text.primary', borderColor: 'divider' }}
                      >
                        {action.label}
                      </Button>
                    )
                  ))}
                </Box>
              )}

              {/* Action principale */}
              {contextualActions?.action && (
                <Button
                  variant="contained"
                  id="manual-btn-new-action"
                  startIcon={contextualActions.action.icon}
                  onClick={contextualActions.action.onClick}
                  sx={{ mr: { xs: 0.25, sm: 1 }, whiteSpace: 'nowrap' }}
                >
                  {isMobile ? t('navigation:topBar.new', 'Nouveau') : contextualActions.action.label}
                </Button>
              )}

              {reportAction && (
                <Tooltip title={reportAction.label}>
                  <IconButton onClick={reportAction.onClick} size="small" sx={headerIconSx}>
                    <PictureAsPdfOutlined sx={{ fontSize: 20 }} />
                  </IconButton>
                </Tooltip>
              )}

              <Box sx={{ display: { xs: 'none', sm: 'flex' }, alignItems: 'center' }}>
                <TutorialButton variant="icon" size="small" />
              </Box>

              <Tooltip title="Signaler un problème">
                <IconButton onClick={() => setSupportOpen(true)} size="small" sx={{ ...headerIconSx, display: { xs: 'none', sm: 'inline-flex' } }}>
                  <SupportAgentOutlined sx={{ fontSize: 20 }} />
                </IconButton>
              </Tooltip>

              <Tooltip title={mode === 'dark' ? 'Mode clair' : 'Mode sombre'}>
                <IconButton onClick={toggleColorMode} size="small" sx={headerIconSx}>
                  {mode === 'dark' ? <LightModeOutlined sx={{ fontSize: 20 }} /> : <DarkModeOutlined sx={{ fontSize: 20 }} />}
                </IconButton>
              </Tooltip>

              <Tooltip title={t('navigation:userMenu.profile', 'Profil')}>
                <IconButton onClick={handleMenuClick} size="small" sx={{ p: 0.25, ml: 0.5 }} data-tutorial="profile-menu">
                  <Avatar
                    alt={initials}
                    src="/icon/ai-assistant.png"
                    sx={{
                      width: 30,
                      height: 30,
                      p: '3px',
                      bgcolor: mode === 'dark' ? '#eef4ff' : alpha(theme.palette.primary.main, 0.08),
                      '& img': { objectFit: 'contain' },
                    }}
                  />
                </IconButton>
              </Tooltip>

              <Menu
                anchorEl={anchorEl}
                open={Boolean(anchorEl)}
                onClose={handleMenuClose}
                transformOrigin={{ horizontal: 'right', vertical: 'top' }}
                anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
                PaperProps={{ sx: { mt: 1, minWidth: 220 } }}
              >
                {user && (
                  <Box sx={{ px: 2, py: 1.25 }}>
                    <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }} noWrap>
                      {[user.first_name, user.last_name].filter(Boolean).join(' ') || user.email}
                    </Typography>
                    <Typography sx={{ fontSize: '0.75rem', color: 'text.secondary' }} noWrap>
                      {user.email}
                    </Typography>
                  </Box>
                )}
                {user && <Divider sx={{ my: 0.5 }} />}
                <MenuItem onClick={() => { navigate('/settings'); handleMenuClose(); }} sx={{ gap: 1.25 }}>
                  <NavIcon src="/icon/setting.png" size={18} />
                  {t('navigation:userMenu.settings', 'Paramètres')}
                </MenuItem>
                <MenuItem onClick={() => { setSupportOpen(true); handleMenuClose(); }} sx={{ gap: 1.25 }}>
                  <NavIcon src="/icon/support.png" size={18} />
                  Signaler un problème
                </MenuItem>
                <Divider sx={{ my: 0.5 }} />
                <MenuItem onClick={handleLogout} sx={{ gap: 1.25, color: 'error.main' }}>
                  <NavIcon src="/icon/logout.png" size={18} />
                  {t('navigation:userMenu.logout', 'Se déconnecter')}
                </MenuItem>
              </Menu>
            </Toolbar>
          </AppBar>

          <Box
            component="main"
            sx={{
              flexGrow: 1,
              minWidth: 0, // sinon une rangée trop large pousse toute la page en défilement horizontal
              px: { xs: 1.5, sm: 2.5, md: 3 },
              pt: { xs: 1.5, sm: 2.5 },
              // Marge basse : barre du bas (mobile) + bouton flottant « Un patient est passé »,
              // pour que le bas des pages ne soit jamais masqué.
              pb: { xs: 19, md: 12 },
            }}
          >
            <Box sx={{ maxWidth: 1400, mx: 'auto' }}>
              <LayoutGroup>
                <Outlet />
              </LayoutGroup>
            </Box>
          </Box>
        </Box>

        <MobileBottomNav enabledModules={enabledModules} />

        <ModuleActivationDialog
          open={moduleActivationDialogOpen}
          moduleId={selectedModule}
          onClose={() => setModuleActivationDialogOpen(false)}
          onActivate={handleActivateModule}
        />

        <SimpleTutorial />
        <InstallPWAPrompt />
        <OfflineIndicator />

        {/* Signalement d'un problème : ouvert depuis l'en-tête (plus de bouton flottant) */}
        <SupportDialog open={supportOpen} onClose={() => setSupportOpen(false)} />

        {/* « Un patient est passé » (module Suivi patients) : un seul bouton flottant,
            discret, ramené dans le coin et aux couleurs de l'application. */}
        <Box
          sx={{
            '& > .MuiFab-root': {
              bottom: { xs: 76, md: 20 },
              right: { xs: 16, md: 20 },
              bgcolor: 'primary.main',
              '&:hover': { bgcolor: 'primary.dark' },
            },
          }}
        >
          <PassageFab />
        </Box>
      </Box>
    </AINotificationProvider>
  );
}

export default MainLayout;
