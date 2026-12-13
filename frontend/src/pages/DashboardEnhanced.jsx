import React, { useEffect, useRef, useState } from 'react';
import {
  Grid,
  Card,
  CardContent,
  Typography,
  Box,
  Paper,
  List,
  ListItem,
  ListItemText,
  ListItemAvatar,
  Avatar,
  Chip,
  useMediaQuery,
  useTheme,
  Alert,
  Button,
  IconButton,
  Menu,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Stack,
  CircularProgress,
  Tabs,
  Tab,
  Tooltip as MuiTooltip,
} from '@mui/material';
import {
  TrendingUp,
  TrendingDown,
  Business,
  ShoppingCart,
  Receipt,
  AttachMoney,
  People,
  GetApp,
  PictureAsPdf,
  TableChart,
  Refresh,
  Warning,
  CheckCircle,
  Inventory2,
  NotificationsActive,
  ErrorOutline,
  CloudOff,
} from '@mui/icons-material';
import { Line, Doughnut } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement,
} from 'chart.js';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { analyticsAPI } from '../services/analyticsAPI';
import { isNativePlatform } from '../utils/platform';
import { loadForAccount, saveForAccount } from '../services/offline/orgCache';
import useOnline from '../hooks/useOnline';
import useCurrency from '../hooks/useCurrency';
import { useModules } from '../contexts/ModuleContext';
import Mascot from '../components/Mascot';
import LoadingState from '../components/LoadingState';
import SubscriptionStatus from '../components/SubscriptionStatus';
import FestiveBanner from '../components/seasonal/FestiveBanner';
import DemoInvoiceRestore from '../components/dashboard/DemoInvoiceRestore';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement
);

const PERIOD_OPTIONS = [
  { value: 'today', labelKey: 'dashboard:periods.today' },
  { value: 'last_7_days', labelKey: 'dashboard:dashboardPage.periodShort.last_7_days' },
  { value: 'last_30_days', labelKey: 'dashboard:dashboardPage.periodShort.last_30_days' },
  { value: 'last_90_days', labelKey: 'dashboard:dashboardPage.periodShort.last_90_days' },
  { value: 'this_month', labelKey: 'dashboard:periods.this_month' },
  { value: 'this_year', labelKey: 'dashboard:periods.this_year' },
];

function TabPanel(props) {
  const { children, value, index, ...other } = props;

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`dashboard-tabpanel-${index}`}
      aria-labelledby={`dashboard-tab-${index}`}
      {...other}
    >
      {value === index && (
        <Box sx={{ pt: 1.25 }}>
          {children}
        </Box>
      )}
    </div>
  );
}

function DashboardEnhanced() {
  const navigate = useNavigate();
  const { t } = useTranslation(['dashboard', 'common']);
  const { format: formatCurrency } = useCurrency();
  const online = useOnline();
  const [currentTab, setCurrentTab] = useState(0);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [period, setPeriod] = useState('last_30_days');
  const [compare, setCompare] = useState(true);
  const [anchorEl, setAnchorEl] = useState(null);
  const [aiGreeting, setAiGreeting] = useState(null);
  const [customDateDialog, setCustomDateDialog] = useState(false);
  const [customDates, setCustomDates] = useState({
    start_date: '',
    end_date: '',
  });

  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isDark = theme.palette.mode === 'dark';

  // Neumorphisme thème-aware : en clair, ombres froides + highlight blanc ; en
  // sombre, ombres profondes + highlight bleuté (sinon le blanc casse le dark).
  // Style épuré : surfaces blanches, filet fin, ombre légère (plus de neumorphisme)
  const neuBg = isDark ? '#162031' : '#eef1f6';
  const neuSelectedBg = isDark ? '#1a2333' : '#ffffff';
  const neuShadow = isDark
    ? '0 1px 2px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.06)'
    : '0 1px 2px rgba(15,23,42,0.04), 0 0 0 1px rgba(15,23,42,0.07)';
  const neuShadowSm = isDark
    ? '0 1px 3px rgba(0,0,0,0.4)'
    : '0 1px 3px rgba(15,23,42,0.12)';
  const neuInset = 'none';
  const neuInsetSm = 'none';

  // Modules actives : on masque sur le dashboard ce qui appartient a un module
  // desactive (le resume financier reste toujours visible).
  const { hasModule } = useModules();
  const showInvoices = hasModule('invoices');
  const showPurchaseOrders = hasModule('purchase-orders');
  const showClients = hasModule('clients');
  const showSuppliers = hasModule('suppliers');

  const getFallbackWelcome = () => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) {
      return { greeting: t('dashboard:welcome.morning.greeting'), message: t('dashboard:welcome.morning.message'), pose: 'excited' };
    } else if (hour >= 12 && hour < 18) {
      return { greeting: t('dashboard:welcome.afternoon.greeting'), message: t('dashboard:welcome.afternoon.message'), pose: 'reading' };
    } else if (hour >= 18 && hour < 22) {
      return { greeting: t('dashboard:welcome.evening.greeting'), message: t('dashboard:welcome.evening.message'), pose: 'happy' };
    } else {
      return { greeting: t('dashboard:welcome.night.greeting'), message: t('dashboard:welcome.night.message'), pose: 'thinking' };
    }
  };

  const welcome = getFallbackWelcome();

  useEffect(() => {
    fetchDashboardData();
    // Le message d'accueil reste LOCAL (welcome) : pas d'appel LLM/serveur
    // (l'endpoint ai-greeting renvoyait 500 en boucle et gaspillait des tokens).
  }, [period, compare]);

  // Retour du reseau : on rafraichit les chiffres (ils peuvent dater).
  // Le premier rendu est deja couvert par l'effet ci-dessus.
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current) fetchDashboardData();
    wasOnline.current = online;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  const fetchDashboardData = async () => {
    // Stale-while-revalidate : on affiche INSTANTANEMENT les derniers chiffres
    // connus (cache range sous le compte connecte : un autre compte sur le
    // meme appareil ne les voit jamais), puis on rafraichit en arriere-plan.
    const cacheKey = `dash_${period}_${compare}`;

    const cached = loadForAccount(cacheKey);
    const hadCache = !!cached;
    if (hadCache) setStats(cached);

    // Hors ligne : pas d'appel reseau, on garde ce qu'on a.
    if (!online) {
      setLoading(false);
      return;
    }

    // Loading visible seulement si on n'a rien a afficher.
    if (!hadCache && !stats) setLoading(true);

    try {
      const params = { period, compare: compare.toString() };
      if (period === 'custom' && customDates.start_date && customDates.end_date) {
        params.start_date = customDates.start_date;
        params.end_date = customDates.end_date;
      }

      const response = await analyticsAPI.getStats(params);
      setStats(response.data.data);
      saveForAccount(cacheKey, response.data.data);
    } catch (error) {
      // On garde les donnees en cache deja affichees (pas d'erreur bloquante).
      if (!hadCache) console.error('Error fetching dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handlePeriodChange = (newPeriod) => {
    setPeriod(newPeriod);
  };

  const handleCustomDateApply = () => {
    setPeriod('custom');
    setCustomDateDialog(false);
  };

  const handleExport = async (format) => {
    try {
      setExporting(true);
      setAnchorEl(null);

      const params = {
        period,
        compare: compare.toString(),
      };

      if (period === 'custom' && customDates.start_date && customDates.end_date) {
        params.start_date = customDates.start_date;
        params.end_date = customDates.end_date;
      }

      const response = format === 'pdf'
        ? await analyticsAPI.exportPDF(params)
        : await analyticsAPI.exportExcel(params);

      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `dashboard_stats.${format === 'pdf' ? 'pdf' : 'xlsx'}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      console.error('Error exporting dashboard:', error);
    } finally {
      setExporting(false);
    }
  };

  const formatComparison = (value, previousValue) => {
    if (!previousValue || previousValue === 0) return null;
    const change = ((value - previousValue) / previousValue) * 100;
    const isPositive = change > 0;

    return {
      value: Math.abs(change).toFixed(1),
      isPositive,
      icon: isPositive ? <TrendingUp fontSize="small" /> : <TrendingDown fontSize="small" />,
      color: isPositive ? '#10B981' : '#EF4444',
    };
  };

  if (loading) {
    // Loader inline (pas en plein écran) pour un chargement cohérent avec les
    // autres pages — évite l'overlay fixe qui « saute » vers le contenu.
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh', p: 2 }}>
        <LoadingState message={t('dashboard:loading')} />
      </Box>
    );
  }

  if (!stats && !online) {
    // Hors ligne sans chiffres memorises : message doux plutot qu'une erreur.
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '50vh', p: 3, textAlign: 'center', gap: 1 }}>
        <CloudOff sx={{ fontSize: 36, color: 'text.disabled' }} />
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{t('offline:unavailable')}</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ maxWidth: 300 }}>{t('offline:banner.offlineSaved')}</Typography>
      </Box>
    );
  }

  if (!stats) {
    return (
      <Box p={2}>
        <Alert severity="error">{t('dashboard:error')}</Alert>
      </Box>
    );
  }

  const financialStats = stats.financial || {};
  const invoiceStats = stats.invoices || {};
  const poStats = stats.purchase_orders || {};
  const clientStats = stats.clients || {};
  const productStats = stats.products || {};

  const statsCards = [
    // Resume financier : toujours visible (coeur du tableau de bord).
    {
      title: t('dashboard:stats.totalRevenue'),
      value: formatCurrency(financialStats.revenue || 0),
      previous: financialStats.comparison?.previous_revenue,
      icon: <AttachMoney />,
      color: '#10B981',
    },
    {
      title: t('dashboard:stats.expenses'),
      value: formatCurrency(financialStats.expenses || 0),
      previous: financialStats.comparison?.previous_expenses,
      icon: <ShoppingCart />,
      color: '#EF4444',
    },
    {
      title: t('dashboard:widgets.financial_summary_metrics.net_profit'),
      value: formatCurrency(financialStats.net_profit || 0),
      previous: financialStats.comparison?.previous_profit,
      icon: <TrendingUp />,
      color: '#3B82F6',
    },
    // Cartes liees aux modules : masquees si le module est desactive.
    showInvoices && {
      title: t('dashboard:dashboardPage.unpaidInvoicesShort'),
      value: (invoiceStats.by_status?.overdue || 0) + (invoiceStats.by_status?.sent || 0),
      total: invoiceStats.total || 0,
      icon: <Receipt />,
      color: '#F59E0B',
    },
    showPurchaseOrders && {
      // Afficher le nombre TOTAL de bons de commande (et non seulement ceux de
      // la période) : un BC créé hors période ne doit pas faire afficher 0.
      title: t('dashboard:dashboardPage.purchaseOrders'),
      value: poStats.total || 0,
      subtitle: poStats.period?.count ? t('dashboard:dashboardPage.inPeriod', { count: poStats.period.count }) : null,
      previous: poStats.comparison?.previous_count,
      icon: <Business />,
      color: '#8B5CF6',
    },
    showClients && {
      title: t('dashboard:dashboardPage.newClientsShort'),
      value: clientStats.new_in_period || 0,
      previous: clientStats.comparison?.previous_new,
      icon: <People />,
      color: '#EC4899',
    },
  ].filter(Boolean);

  const prepareLineChartData = () => {
    const trends = stats.daily_trends || { dates: [], invoices: [], purchase_orders: [] };

    const datasets = [];
    if (showInvoices) {
      datasets.push({
        label: t('dashboard:labels.invoices'),
        data: trends.invoices || [],
        borderColor: '#10B981',
        backgroundColor: 'rgba(16, 185, 129, 0.1)',
        tension: 0.4,
      });
    }
    if (showPurchaseOrders) {
      datasets.push({
        label: t('dashboard:dashboardPage.purchaseOrders'),
        data: trends.purchase_orders || [],
        borderColor: '#3B82F6',
        backgroundColor: 'rgba(59, 130, 246, 0.1)',
        tension: 0.4,
      });
    }
    return { labels: trends.dates || [], datasets };
  };

  const prepareDonutData = () => {
    return {
      labels: [t('dashboard:dashboardPage.invoiceStatus.paid'), t('dashboard:dashboardPage.invoiceStatus.pending'), t('dashboard:dashboardPage.invoiceStatus.overdue')],
      datasets: [
        {
          data: [
            invoiceStats.paid_count || 0,
            invoiceStats.pending_count || 0,
            invoiceStats.overdue_count || 0,
          ],
          backgroundColor: ['#10B981', '#F59E0B', '#EF4444'],
          borderWidth: 0,
        },
      ],
    };
  };

  const lineChartData = prepareLineChartData();
  const donutData = prepareDonutData();

  // Nettoyer le markdown du message IA (retire **, *, ##, etc.)
  const cleanAiMessage = (text) => text?.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').replace(/^#{1,3}\s+/gm, '').trim();

  // ── MOBILE UI ──────────────────────────────────────────────────────────────
  if (isMobile) {
    const mobileSection = currentTab;
    return (
      <Box sx={{
        bgcolor: 'background.default',
        overflowX: 'hidden',
        // Pas de safe-area ici : le spacer du MainLayout gere deja l'espace
        // sous la status bar (sinon double marge).
      }}>
        {/* Barre titre + periode (en flux normal : le header global de
            MainLayout est deja sticky, pas besoin d'une 2e barre collante qui
            chevauchait la barre d'onglets). */}
        <Box sx={{
          bgcolor: 'background.paper',
          borderRadius: 1.5,
          boxShadow: neuShadow,
          px: 1.5, py: 0.75,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <Box>
            <Typography sx={{ fontWeight: 700, fontSize: '1rem', lineHeight: 1.2 }}>
              {welcome.greeting} 
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.3 }}>
              {aiGreeting ? cleanAiMessage(aiGreeting.greeting) : welcome.message}
            </Typography>
          </Box>
          <Stack direction="row" spacing={0.5}>
            <TextField
              select
              size="small"
              value={period}
              onChange={(e) => handlePeriodChange(e.target.value)}
              sx={{ width: 110, '& .MuiInputBase-root': { height: 32, fontSize: '0.75rem', borderRadius: 1 } }}
            >
              {PERIOD_OPTIONS.map((o) => (
                <MenuItem key={o.value} value={o.value} sx={{ fontSize: '0.8rem' }}>{t(o.labelKey)}</MenuItem>
              ))}
            </TextField>
            <IconButton size="small" onClick={fetchDashboardData} sx={{ border: '1px solid', borderColor: 'divider', width: 32, height: 32, borderRadius: 1 }}>
              <Refresh sx={{ fontSize: 16 }} />
            </IconButton>
          </Stack>
        </Box>

        <FestiveBanner sx={{ mt: 1, mb: 0 }} />

        {/* Section tabs — barre neumorphique segmentee (tient sur la largeur).
            Onglet actif : icone + label en relief ; autres : icone seule. */}
        <Box sx={{ py: 1 }}>
          <Box
            sx={{
              display: 'flex',
              gap: 0.5,
              p: 0.5,
              borderRadius: 1.5,
              bgcolor: neuBg,
              boxShadow: neuInset,
              width: '100%',
            }}
          >
            {[
              { section: 0, label: t('dashboard:dashboardPage.tabs.overview'), icon: <TrendingUp sx={{ fontSize: 18 }} /> },
              showInvoices && { section: 1, label: t('dashboard:labels.invoices'), icon: <Receipt sx={{ fontSize: 18 }} /> },
              showClients && { section: 2, label: t('common:navigation.clients'), icon: <People sx={{ fontSize: 18 }} /> },
              { section: 3, label: t('dashboard:dashboardPage.tabs.alerts'), icon: <Warning sx={{ fontSize: 18 }} />, badge: stats.alerts?.length },
            ].filter(Boolean).map((s) => {
              const selected = mobileSection === s.section;
              return (
                <Box
                  key={s.section}
                  component="button"
                  type="button"
                  onClick={() => setCurrentTab(s.section)}
                  aria-label={s.label}
                  sx={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    gap: 0.5,
                    // L'onglet actif prend plus de place (pour son label), les
                    // autres se contentent de l'icone -> tout tient sans scroll.
                    flex: selected ? '1 1 auto' : '0 0 auto',
                    minWidth: selected ? 0 : 44,
                    px: selected ? 1.25 : 0, py: 0.75, minHeight: 40, borderRadius: 1.5,
                    whiteSpace: 'nowrap', overflow: 'hidden', cursor: 'pointer',
                    border: 'none', fontFamily: 'inherit',
                    fontWeight: selected ? 700 : 500, fontSize: '0.8rem',
                    color: selected ? 'primary.main' : 'text.secondary',
                    bgcolor: selected ? neuSelectedBg : 'transparent',
                    boxShadow: selected ? neuShadowSm : 'none',
                    transition: 'all 0.22s ease',
                    position: 'relative',
                  }}
                >
                  {s.icon}
                  {selected && (
                    <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {s.label}
                    </Box>
                  )}
                  {s.badge > 0 && (
                    <Box sx={{ position: 'absolute', top: 2, right: selected ? 6 : 6, minWidth: 15, height: 15, px: 0.35, borderRadius: '6px', bgcolor: 'error.main', color: 'white', fontSize: '0.58rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {s.badge}
                    </Box>
                  )}
                </Box>
              );
            })}
          </Box>
        </Box>

        {/* ── Mobile Section 0: Aperçu ── */}
        {mobileSection === 0 && (
          <Box>
            {/* KPI 2 colonnes */}
            <Grid container spacing={0.75} sx={{ mb: 1 }}>
              {statsCards.map((stat, i) => (
                // Nombre impair : la dernière tuile prend toute la largeur (pas de trou)
                <Grid item xs={statsCards.length % 2 === 1 && i === statsCards.length - 1 ? 12 : 6} key={i}>
                  <Box sx={{
                    bgcolor: 'background.paper',
                    borderRadius: 1.5,
                    boxShadow: neuShadow,
                    borderLeft: `3px solid ${stat.color}`,
                    px: 1.25, py: 1,
                    display: 'flex', alignItems: 'center', gap: 1,
                  }}>
                    <Box sx={{
                      width: 30, height: 30, borderRadius: 1.5, flexShrink: 0,
                      bgcolor: `${stat.color}18`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      {React.cloneElement(stat.icon, { sx: { fontSize: '0.95rem', color: stat.color } })}
                    </Box>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.95rem', lineHeight: 1.15, color: 'text.primary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                        {stat.value}
                      </Typography>
                      <Typography sx={{ fontSize: '0.6875rem', fontWeight: 600, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.04em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {stat.title}
                      </Typography>
                    </Box>
                  </Box>
                </Grid>
              ))}
            </Grid>

            {/* Graphique tendances (masque si aucune serie active) */}
            {lineChartData.datasets.length > 0 && (
            <Box sx={{ bgcolor: 'background.paper', borderRadius: 1.5, boxShadow: neuShadow, p: 1.25, mb: 1 }}>
              <Typography sx={{ fontWeight: 700, fontSize: '0.85rem', mb: 0.5 }}>{t('dashboard:dashboardPage.trends')}</Typography>
              <Box sx={{ height: 170 }}>
              <Line data={lineChartData} options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { position: 'top', align: 'end', labels: { boxWidth: 8, font: { size: 10 } } },
                  tooltip: { mode: 'index', intersect: false, padding: 6 },
                },
                scales: {
                  y: { beginAtZero: true, grid: { color: 'rgba(0,0,0,0.04)' }, ticks: { font: { size: 10 }, maxTicksLimit: 5 } },
                  x: { grid: { display: false }, ticks: { font: { size: 10 }, maxTicksLimit: 6 } },
                },
              }} />
              </Box>
            </Box>
            )}

            {/* Top clients mini (masque si module Clients desactive) */}
            {showClients && (
            <Box sx={{ bgcolor: 'background.paper', borderRadius: 1.5, boxShadow: neuShadow, p: 1.25 }}>
              <Typography sx={{ fontWeight: 700, fontSize: '0.85rem', mb: 1 }}>{t('dashboard:dashboardPage.topClients')}</Typography>
              {(clientStats.top_clients || []).slice(0, 3).map((c, i, arr) => (
                <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                  <Avatar sx={{ width: 28, height: 28, fontSize: '0.7rem', fontWeight: 700, bgcolor: 'primary.main', borderRadius: 1 }}>
                    {(c.name || '?')[0].toUpperCase()}
                  </Avatar>
                  <Typography variant="body2" fontWeight={600} noWrap sx={{ flex: 1, fontSize: '0.8rem' }}>{c.name}</Typography>
                  <Typography variant="caption" fontWeight={700} color="primary.main" noWrap>{formatCurrency(c.total_revenue || 0)}</Typography>
                </Box>
              ))}
              {(clientStats.top_clients || []).length === 0 && (
                <Typography variant="caption" color="text.secondary">{t('dashboard:widgets.top_clients_empty')}</Typography>
              )}
            </Box>
            )}
          </Box>
        )}

        {/* ── Mobile Section 1: Factures ── */}
        {mobileSection === 1 && (
          <Box>
            {/* Donut */}
            <Box sx={{ bgcolor: 'background.paper', borderRadius: 1.5, boxShadow: neuShadow, p: 1.25, mb: 1 }}>
              <Typography sx={{ fontWeight: 700, fontSize: '0.85rem', mb: 1 }}>{t('dashboard:dashboardPage.invoiceStatusTitle')}</Typography>
              <Box sx={{ height: 180, width: '100%', maxWidth: 220, mx: 'auto', display: 'flex', justifyContent: 'center', overflow: 'hidden' }}>
                <Doughnut data={donutData} options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } } }, cutout: '68%' }} />
              </Box>
            </Box>
            {/* Résumé */}
            <Box sx={{ bgcolor: 'background.paper', borderRadius: 1.5, boxShadow: neuShadow, p: 1.25 }}>
              <Typography sx={{ fontWeight: 700, fontSize: '0.85rem', mb: 1 }}>{t('dashboard:dashboardPage.summary')}</Typography>
              {[
                { label: t('dashboard:dashboardPage.invoicesIssued'), value: invoiceStats.period?.count || 0, color: 'text.primary' },
                { label: t('dashboard:dashboardPage.amountPaid'), value: formatCurrency(invoiceStats.period?.paid_amount || 0), color: 'success.main' },
                { label: t('dashboard:dashboardPage.invoiceStatus.pending'), value: formatCurrency(invoiceStats.period?.pending_amount || 0), color: 'warning.main' },
                { label: t('dashboard:dashboardPage.paymentRate'), value: `${(invoiceStats.period?.payment_rate || 0).toFixed(1)}%`, color: 'info.main' },
              ].map((row, i, arr) => (
                <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 0.875, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                  <Typography sx={{ fontSize: '0.8rem', color: 'text.secondary' }}>{row.label}</Typography>
                  <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: row.color }}>{row.value}</Typography>
                </Box>
              ))}
            </Box>
          </Box>
        )}

        {/* ── Mobile Section 2: Clients ── */}
        {mobileSection === 2 && (
          <Box>
            <Box sx={{ bgcolor: 'background.paper', borderRadius: 1.5, boxShadow: neuShadow, p: 1.25, mb: 1 }}>
              <Typography sx={{ fontWeight: 700, fontSize: '0.85rem', mb: 1 }}>{t('dashboard:dashboardPage.topClients')}</Typography>
              {(clientStats.top_clients || []).length === 0
                ? <Typography variant="caption" color="text.secondary">{t('dashboard:dashboardPage.noClientsForPeriod')}</Typography>
                : (clientStats.top_clients || []).map((c, i, arr) => (
                  <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 1, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                    <Avatar sx={{ width: 34, height: 34, fontSize: '0.78rem', fontWeight: 700, bgcolor: 'primary.main', borderRadius: 1.5 }}>
                      {(c.name || '?')[0].toUpperCase()}
                    </Avatar>
                    <Box flex={1} minWidth={0}>
                      <Typography sx={{ fontSize: '0.83rem', fontWeight: 600 }} noWrap>{c.name}</Typography>
                      <Typography variant="caption" color="text.secondary">{t('dashboard:dashboardPage.invoiceCount', { count: c.total_invoices || 0 })}</Typography>
                    </Box>
                    <Typography sx={{ fontSize: '0.83rem', fontWeight: 700, color: 'primary.main' }} noWrap>{formatCurrency(c.total_revenue || 0)}</Typography>
                  </Box>
                ))
              }
            </Box>
            <Box sx={{ bgcolor: 'background.paper', borderRadius: 1.5, boxShadow: neuShadow, p: 1.25 }}>
              <Typography sx={{ fontWeight: 700, fontSize: '0.85rem', mb: 1 }}>{t('dashboard:dashboardPage.topSuppliers')}</Typography>
              {(stats.suppliers?.top_suppliers || []).length === 0
                ? <Typography variant="caption" color="text.secondary">{t('dashboard:dashboardPage.noSuppliersForPeriod')}</Typography>
                : (stats.suppliers?.top_suppliers || []).map((s, i, arr) => (
                  <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 1, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                    <Avatar sx={{ width: 34, height: 34, fontSize: '0.78rem', fontWeight: 700, bgcolor: 'success.main', borderRadius: 1.5 }}>
                      {(s.name || '?')[0].toUpperCase()}
                    </Avatar>
                    <Box flex={1} minWidth={0}>
                      <Typography sx={{ fontSize: '0.83rem', fontWeight: 600 }} noWrap>{s.name}</Typography>
                      <Typography variant="caption" color="text.secondary">{t('dashboard:dashboardPage.poCount', { count: s.total_orders || 0 })}</Typography>
                    </Box>
                    <Typography sx={{ fontSize: '0.83rem', fontWeight: 700, color: 'success.main' }} noWrap>{formatCurrency(s.total_amount || 0)}</Typography>
                  </Box>
                ))
              }
            </Box>
          </Box>
        )}

        {/* ── Mobile Section 3: Alertes ── */}
        {mobileSection === 3 && (
          <Box>
            <Box sx={{ bgcolor: 'background.paper', borderRadius: 1.5, boxShadow: neuShadow, p: 1.25, mb: 1 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 1 }}>
                <ErrorOutline color="error" sx={{ fontSize: 18 }} />
                <Typography sx={{ fontWeight: 700, fontSize: '0.85rem' }}>{t('dashboard:dashboardPage.alertsCount', { count: stats.alerts?.length || 0 })}</Typography>
              </Box>
              {(stats.alerts || []).length === 0
                ? <Box sx={{ py: 3, textAlign: 'center' }}>
                    <CheckCircle sx={{ fontSize: 36, color: 'success.main', mb: 0.5 }} />
                    <Typography variant="caption" color="text.secondary" display="block">{t('dashboard:dashboardPage.noActiveAlerts')}</Typography>
                  </Box>
                : (stats.alerts || []).map((alert, i, arr) => (
                  <Box key={i} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.25, py: 1, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                    <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: alert.type === 'error' ? 'error.main' : 'warning.main', mt: 0.75, flexShrink: 0 }} />
                    <Typography sx={{ fontSize: '0.82rem' }}>{alert.message}</Typography>
                  </Box>
                ))
              }
            </Box>
            <Box sx={{ bgcolor: 'background.paper', borderRadius: 1.5, boxShadow: neuShadow, p: 1.25 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 1 }}>
                <Inventory2 color="info" sx={{ fontSize: 18 }} />
                <Typography sx={{ fontWeight: 700, fontSize: '0.85rem' }}>{t('dashboard:dashboardPage.stock')}</Typography>
              </Box>
              {[
                { label: t('dashboard:dashboardPage.outOfStock'), value: productStats.stock?.out_of_stock || 0, color: 'error.main' },
                { label: t('dashboard:dashboardPage.lowStock'), value: productStats.stock?.low_stock || 0, color: 'warning.main' },
                { label: t('dashboard:dashboardPage.totalValue'), value: formatCurrency(productStats.stock?.total_value || 0), color: 'info.main' },
              ].map((row, i, arr) => (
                <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 0.875, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                  <Typography sx={{ fontSize: '0.8rem', color: 'text.secondary' }}>{row.label}</Typography>
                  <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: row.color }}>{row.value}</Typography>
                </Box>
              ))}
            </Box>
          </Box>
        )}
      </Box>
    );
  }

  // ── DESKTOP UI ─────────────────────────────────────────────────────────────
  return (
    <Box sx={{ maxWidth: '100%', overflow: 'hidden' }}>
      {/* ── En-tête ── */}
      <Box sx={{ mb: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h5" sx={{ fontWeight: 700, lineHeight: 1.2, fontSize: '1.2rem' }}>
            {welcome.greeting} 
          </Typography>
          <Typography variant="body2" color="text.secondary" noWrap sx={{ mt: 0.125 }}
            title={aiGreeting ? cleanAiMessage(aiGreeting.greeting) : t('dashboard:dashboardPage.welcomeSubtitle', { message: welcome.message })}>
            {aiGreeting ? cleanAiMessage(aiGreeting.greeting) : t('dashboard:dashboardPage.welcomeSubtitle', { message: welcome.message })}
          </Typography>
        </Box>

        <Stack direction="row" alignItems="center" spacing={0.75} flexShrink={0}>
          <Box sx={{ display: 'flex', alignItems: 'center', bgcolor: 'action.hover', borderRadius: 1.5, p: 0.5, gap: 0.25 }}>
            {PERIOD_OPTIONS.map((option) => (
              <Box
                key={option.value}
                onClick={() => handlePeriodChange(option.value)}
                sx={{
                  px: 1.5, py: 0.5, borderRadius: 1.5, fontSize: '0.75rem', fontWeight: 500,
                  cursor: 'pointer', whiteSpace: 'nowrap', transition: 'all 0.15s',
                  bgcolor: period === option.value ? 'background.paper' : 'transparent',
                  color: period === option.value ? 'primary.main' : 'text.secondary',
                  boxShadow: period === option.value ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                  '&:hover': { color: 'text.primary' },
                }}
              >
                {t(option.labelKey)}
              </Box>
            ))}
          </Box>
          <MuiTooltip title={online ? t('common:buttons.export') : t('offline:unavailable')}>
            <span>
              <IconButton size="small" onClick={(e) => setAnchorEl(e.currentTarget)} disabled={exporting || !online} sx={{ border: '1px solid', borderColor: 'divider' }}>
                {exporting ? <CircularProgress size={16} /> : <GetApp fontSize="small" />}
              </IconButton>
            </span>
          </MuiTooltip>
          <MuiTooltip title={t('common:buttons.refresh')}>
            <IconButton size="small" onClick={fetchDashboardData} sx={{ border: '1px solid', borderColor: 'divider' }}>
              <Refresh fontSize="small" />
            </IconButton>
          </MuiTooltip>
        </Stack>
      </Box>

      <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={() => setAnchorEl(null)}>
        <MenuItem onClick={() => handleExport('pdf')}><PictureAsPdf sx={{ mr: 1 }} fontSize="small" />{t('dashboard:actions.exportPDF')}</MenuItem>
        <MenuItem onClick={() => handleExport('excel')}><TableChart sx={{ mr: 1 }} fontSize="small" />{t('dashboard:actions.exportExcel')}</MenuItem>
      </Menu>

      {/* Bandeau d'essai / alertes de quota (s'affiche seulement si pertinent) */}
      {/* Wrapper : rend le bandeau d'abonnement plat et sur une ligne (sans toucher au composant partagé) */}
      <Box sx={{
        '& > .MuiCard-root': { mb: 1, boxShadow: 'none', border: 'none', bgcolor: 'transparent', borderRadius: '6px' },
        '& > .MuiCard-root > .MuiCardContent-root': { p: 0, '&:last-child': { pb: 0 } },
        '& > .MuiBox-root': { mb: 1 },
        '& > .MuiBox-root > .MuiAlert-root:last-child': { mb: 0 },
        '& .MuiAlert-root': { py: 0, borderRadius: '6px', alignItems: 'center' },
        '& .MuiAlert-action': { py: 0 },
      }}>
        <SubscriptionStatus compact />
      </Box>

      <FestiveBanner />

      {/* Facture préparée dans la démo IA de la page d'accueil, avant l'inscription */}
      <DemoInvoiceRestore />

      {/* Tabs Navigation */}
      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 0 }}>
        <Tabs value={currentTab} onChange={(e, v) => setCurrentTab(v)} variant="scrollable" scrollButtons="auto" sx={{ minHeight: 40, '& .MuiTab-root': { minHeight: 40, py: 0.75 } }}>
          <Tab label={t('dashboard:dashboardPage.tabs.generalOverview')} />
          <Tab label={t('dashboard:dashboardPage.tabs.billing')} />
          <Tab label={t('dashboard:dashboardPage.tabs.performance')} />
          <Tab label={
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              {t('dashboard:dashboardPage.tabs.productsAlerts')}
              {(stats.alerts?.length > 0) && (
                <Chip size="small" color="error" label={stats.alerts.length} sx={{ height: 20, fontSize: '0.7rem', '& .MuiChip-label': { px: 1, py: 0 } }} />
              )}
            </Box>
          } />
        </Tabs>
      </Box>

      {/* ── Tab 0 : Aperçu Général ── */}
      <TabPanel value={currentTab} index={0}>
        <Grid container spacing={1.25} sx={{ mb: 1.25 }}>
          {statsCards.map((stat, index) => {
            const numericValue = typeof stat.value === 'string'
              ? parseFloat(stat.value.replace(/[^0-9.-]/g, '') || 0) : stat.value;
            const comparison = stat.previous !== undefined && stat.previous !== null
              ? formatComparison(numericValue, stat.previous) : null;
            return (
              <Grid item xs={6} sm={4} lg={12 / Math.max(statsCards.length, 1)} key={index}>
                <Card elevation={0} sx={{
                  height: '100%', borderRadius: 1.5, border: '1px solid', borderColor: 'divider',
                  borderLeft: `3px solid ${stat.color}`, bgcolor: 'background.paper',
                  transition: 'box-shadow 0.2s', '&:hover': { boxShadow: `0 4px 20px ${stat.color}22` },
                }}>
                  <CardContent sx={{ px: 1.5, py: 1.25, '&:last-child': { pb: 1.25 } }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                      <Box sx={{ width: 28, height: 28, borderRadius: 1.5, bgcolor: `${stat.color}15`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {React.cloneElement(stat.icon, { sx: { fontSize: '1rem', color: stat.color } })}
                      </Box>
                      {comparison && compare && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, color: comparison.color, fontSize: '0.6875rem', fontWeight: 700 }}>
                          {comparison.icon}{comparison.value}%
                        </Box>
                      )}
                    </Box>
                    <Typography title={String(stat.value ?? '')} sx={{ fontWeight: 800, fontSize: '1.25rem', lineHeight: 1.15, color: 'text.primary', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', mb: 0.125 }}>
                      {stat.value}
                    </Typography>
                    <Typography sx={{ fontSize: '0.6875rem', fontWeight: 600, color: 'text.disabled', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      {stat.title}
                    </Typography>
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>

        {/* Accès rapide : marges & bénéfice brut (calcul automatique) */}
        <Card
          elevation={0}
          onClick={() => navigate('/products/margins')}
          sx={{
            borderRadius: 1.5, border: '1px solid', borderColor: 'divider', mb: 1.25, cursor: 'pointer',
            background: 'rgba(16,185,129,0.06)',
            transition: 'box-shadow 0.2s', '&:hover': { boxShadow: '0 4px 20px rgba(16,185,129,0.18)' },
          }}
        >
          <CardContent sx={{ py: 0.5, px: 1.5, '&:last-child': { pb: 0.5 }, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
              <Box sx={{ width: 28, height: 28, flexShrink: 0, borderRadius: 1.5, bgcolor: 'rgba(16,185,129,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <TrendingUp sx={{ color: '#10b981', fontSize: '1.1rem' }} />
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, minWidth: 0, flexWrap: 'wrap' }}>
                <Typography variant="subtitle2" fontWeight={700}>{t('dashboard:dashboardPage.marginsTitle')}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {t('dashboard:dashboardPage.marginsSubtitle')}
                </Typography>
              </Box>
            </Box>
            <Button size="small" variant="text">{t('dashboard:dashboardPage.view')}</Button>
          </CardContent>
        </Card>

        <Grid container spacing={1.25} sx={{ mb: 1.25 }}>
          <Grid item xs={12} md={8}>
            <Card elevation={0} sx={{ borderRadius: 1.5, border: '1px solid', borderColor: 'divider', height: '100%' }}>
              <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Typography variant="subtitle1" fontWeight={700} mb={0.5}>{t('dashboard:dashboardPage.dailyTrends')}</Typography>
                <Box sx={{ height: 155 }}>
                <Line data={lineChartData} options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { position: 'top', align: 'end', labels: { boxWidth: 12, font: { size: 11 } } }, tooltip: { mode: 'index', intersect: false, padding: 8 } },
                  scales: {
                    y: { beginAtZero: true, grid: { color: theme.palette.mode === 'light' ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.05)' }, ticks: { font: { size: 11 } } },
                    x: { grid: { display: false }, ticks: { font: { size: 11 } } },
                  },
                }} />
                </Box>
              </CardContent>
            </Card>
          </Grid>
          {showInvoices && (
          <Grid item xs={12} md={4}>
            <Card elevation={0} sx={{ borderRadius: 1.5, border: '1px solid', borderColor: 'divider', height: '100%' }}>
              <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Typography variant="subtitle1" fontWeight={700} mb={0.5}>{t('dashboard:dashboardPage.tabs.billing')}</Typography>
                {[
                  { label: t('dashboard:dashboardPage.invoicesIssued'), value: invoiceStats.period?.count || 0, color: 'text.primary' },
                  { label: t('dashboard:dashboardPage.amountPaid'), value: formatCurrency(invoiceStats.period?.paid_amount || 0), color: 'success.main' },
                  { label: t('dashboard:dashboardPage.invoiceStatus.pending'), value: formatCurrency(invoiceStats.period?.pending_amount || 0), color: 'warning.main' },
                  { label: t('dashboard:dashboardPage.paymentRate'), value: `${(invoiceStats.period?.payment_rate || 0).toFixed(1)}%`, color: 'info.main' },
                ].map((row, i, arr) => (
                  <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 0.5, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                    <Typography variant="body2" color="text.secondary">{row.label}</Typography>
                    <Typography variant="body2" fontWeight={700} color={row.color}>{row.value}</Typography>
                  </Box>
                ))}
                <Box sx={{ mt: 0.5, height: 88, display: 'flex', justifyContent: 'center' }}>
                  <Doughnut data={donutData} options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } } }, cutout: '68%' }} />
                </Box>
              </CardContent>
            </Card>
          </Grid>
          )}
        </Grid>

        <Grid container spacing={1.25}>
          {showClients && (
          <Grid item xs={12} md={6}>
            <Card elevation={0} sx={{ borderRadius: 1.5, border: '1px solid', borderColor: 'divider' }}>
              <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Typography variant="subtitle1" fontWeight={700} mb={0.75}>{t('dashboard:dashboardPage.topClients')}</Typography>
                {(clientStats.top_clients || []).length === 0
                  ? <Typography variant="body2" color="text.secondary" textAlign="center" py={2}>{t('dashboard:dashboardPage.noClientsForPeriod')}</Typography>
                  : (clientStats.top_clients || []).map((client, i, arr) => (
                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 0.5, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                      <Avatar sx={{ width: 28, height: 28, fontSize: '0.75rem', fontWeight: 700, bgcolor: 'primary.main', borderRadius: 1.5 }}>{(client.name || '?')[0].toUpperCase()}</Avatar>
                      <Box flex={1} minWidth={0} sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
                        <Typography variant="body2" fontWeight={600} noWrap sx={{ minWidth: 0 }}>{client.name}</Typography>
                        <Typography variant="caption" color="text.secondary" noWrap sx={{ flexShrink: 0 }}>{t('dashboard:dashboardPage.invoiceCount', { count: client.total_invoices || 0 })}</Typography>
                      </Box>
                      <Typography variant="body2" fontWeight={700} color="primary.main" noWrap>{formatCurrency(client.total_revenue || 0)}</Typography>
                    </Box>
                  ))
                }
              </CardContent>
            </Card>
          </Grid>
          )}
          {showSuppliers && (
          <Grid item xs={12} md={6}>
            <Card elevation={0} sx={{ borderRadius: 1.5, border: '1px solid', borderColor: 'divider' }}>
              <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Typography variant="subtitle1" fontWeight={700} mb={0.75}>{t('dashboard:dashboardPage.topSuppliers')}</Typography>
                {(stats.suppliers?.top_suppliers || []).length === 0
                  ? <Typography variant="body2" color="text.secondary" textAlign="center" py={2}>{t('dashboard:dashboardPage.noSuppliersForPeriod')}</Typography>
                  : (stats.suppliers?.top_suppliers || []).map((s, i, arr) => (
                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 0.5, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                      <Avatar sx={{ width: 28, height: 28, fontSize: '0.75rem', fontWeight: 700, bgcolor: 'success.main', borderRadius: 1.5 }}>{(s.name || '?')[0].toUpperCase()}</Avatar>
                      <Box flex={1} minWidth={0} sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
                        <Typography variant="body2" fontWeight={600} noWrap sx={{ minWidth: 0 }}>{s.name}</Typography>
                        <Typography variant="caption" color="text.secondary" noWrap sx={{ flexShrink: 0 }}>{t('dashboard:dashboardPage.poCount', { count: s.total_orders || 0 })}</Typography>
                      </Box>
                      <Typography variant="body2" fontWeight={700} color="success.main" noWrap>{formatCurrency(s.total_amount || 0)}</Typography>
                    </Box>
                  ))
                }
              </CardContent>
            </Card>
          </Grid>
          )}
        </Grid>
      </TabPanel>

      {/* ── Tab 1 : Facturation ── */}
      <TabPanel value={currentTab} index={1}>
        <Grid container spacing={1.25}>
          <Grid item xs={12} md={5}>
            <Card elevation={0} sx={{ borderRadius: 1.5, border: '1px solid', borderColor: 'divider', height: '100%' }}>
              <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Typography variant="subtitle1" fontWeight={700} mb={1}>{t('dashboard:dashboardPage.invoiceStatusTitle')}</Typography>
                <Box sx={{ height: 200, display: 'flex', justifyContent: 'center' }}>
                  <Doughnut data={donutData} options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } }, cutout: '68%' }} />
                </Box>
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} md={7}>
            <Card elevation={0} sx={{ borderRadius: 1.5, border: '1px solid', borderColor: 'divider', height: '100%' }}>
              <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Typography variant="subtitle1" fontWeight={700} mb={0.75}>{t('dashboard:dashboardPage.billingSummary')}</Typography>
                {[
                  { label: t('dashboard:dashboardPage.totalInvoices'), value: invoiceStats.period?.count || 0, note: t('dashboard:dashboardPage.selectedPeriod') },
                  { label: t('dashboard:dashboardPage.amountPaid'), value: formatCurrency(invoiceStats.period?.paid_amount || 0), color: 'success.main' },
                  { label: t('dashboard:dashboardPage.amountPending'), value: formatCurrency(invoiceStats.period?.pending_amount || 0), color: 'warning.main' },
                  { label: t('dashboard:dashboardPage.paymentRate'), value: `${(invoiceStats.period?.payment_rate || 0).toFixed(1)}%`, color: 'info.main' },
                ].map((row, i, arr) => (
                  <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 1, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                    <Box>
                      <Typography variant="body2">{row.label}</Typography>
                      {row.note && <Typography variant="caption" color="text.secondary">{row.note}</Typography>}
                    </Box>
                    <Typography variant="subtitle2" fontWeight={700} color={row.color || 'text.primary'}>{row.value}</Typography>
                  </Box>
                ))}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </TabPanel>

      {/* ── Tab 2 : Performances ── */}
      <TabPanel value={currentTab} index={2}>
        <Grid container spacing={1.25}>
          <Grid item xs={12} md={6}>
            <Card elevation={0} sx={{ borderRadius: 1.5, border: '1px solid', borderColor: 'divider' }}>
              <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Typography variant="subtitle1" fontWeight={700} mb={0.75}>{t('dashboard:labels.topClients')}</Typography>
                {(clientStats.top_clients || []).length === 0
                  ? <Typography variant="body2" color="text.secondary" textAlign="center" py={2}>{t('dashboard:dashboardPage.noClientsForPeriod')}</Typography>
                  : (clientStats.top_clients || []).map((client, i, arr) => (
                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 0.75, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                      <Avatar sx={{ width: 36, height: 36, fontSize: '0.8rem', fontWeight: 700, bgcolor: 'primary.main', borderRadius: 1.5 }}>{(client.name || '?')[0].toUpperCase()}</Avatar>
                      <Box flex={1} minWidth={0}>
                        <Typography variant="body2" fontWeight={600} noWrap>{client.name}</Typography>
                        <Typography variant="caption" color="text.secondary">{t('dashboard:dashboardPage.invoiceCount', { count: client.total_invoices || 0 })}</Typography>
                      </Box>
                      <Typography variant="body2" fontWeight={700} color="primary.main">{formatCurrency(client.total_revenue || 0)}</Typography>
                    </Box>
                  ))
                }
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} md={6}>
            <Card elevation={0} sx={{ borderRadius: 1.5, border: '1px solid', borderColor: 'divider' }}>
              <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Typography variant="subtitle1" fontWeight={700} mb={0.75}>{t('dashboard:labels.topSuppliers')}</Typography>
                {(stats.suppliers?.top_suppliers || []).length === 0
                  ? <Typography variant="body2" color="text.secondary" textAlign="center" py={2}>{t('dashboard:dashboardPage.noSuppliersForPeriod')}</Typography>
                  : (stats.suppliers?.top_suppliers || []).map((s, i, arr) => (
                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 0.75, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                      <Avatar sx={{ width: 36, height: 36, fontSize: '0.8rem', fontWeight: 700, bgcolor: 'success.main', borderRadius: 1.5 }}>{(s.name || '?')[0].toUpperCase()}</Avatar>
                      <Box flex={1} minWidth={0}>
                        <Typography variant="body2" fontWeight={600} noWrap>{s.name}</Typography>
                        <Typography variant="caption" color="text.secondary">{t('dashboard:dashboardPage.poCount', { count: s.total_orders || 0 })}</Typography>
                      </Box>
                      <Typography variant="body2" fontWeight={700} color="success.main">{formatCurrency(s.total_amount || 0)}</Typography>
                    </Box>
                  ))
                }
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </TabPanel>

      {/* ── Tab 3 : Produits & Alertes ── */}
      <TabPanel value={currentTab} index={3}>
        <Grid container spacing={1.25}>
          <Grid item xs={12} md={6}>
            <Card elevation={0} sx={{ borderRadius: 1.5, border: '1px solid', borderColor: 'divider', height: '100%' }}>
              <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                  <ErrorOutline color="error" fontSize="small" />
                  <Typography variant="subtitle1" fontWeight={700}>{t('dashboard:dashboardPage.alertsCount', { count: stats.alerts?.length || 0 })}</Typography>
                </Box>
                {(stats.alerts || []).length === 0
                  ? <Box sx={{ py: 2.5, textAlign: 'center' }}>
                      <CheckCircle sx={{ fontSize: 40, color: 'success.main', mb: 1 }} />
                      <Typography variant="body2" color="text.secondary">{t('dashboard:dashboardPage.noActiveAlerts')}</Typography>
                    </Box>
                  : (stats.alerts || []).map((alert, i, arr) => (
                    <Box key={i} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, py: 1.25, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                      <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: alert.type === 'error' ? 'error.main' : 'warning.main', mt: 0.75, flexShrink: 0 }} />
                      <Typography variant="body2">{alert.message}</Typography>
                    </Box>
                  ))
                }
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} md={6}>
            <Card elevation={0} sx={{ borderRadius: 1.5, border: '1px solid', borderColor: 'divider', height: '100%' }}>
              <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                  <Inventory2 color="info" fontSize="small" />
                  <Typography variant="subtitle1" fontWeight={700}>{t('dashboard:dashboardPage.stock')}</Typography>
                </Box>
                {[
                  { label: t('dashboard:dashboardPage.outOfStock'), value: productStats.stock?.out_of_stock || 0, color: 'error.main' },
                  { label: t('dashboard:dashboardPage.lowStock'), value: productStats.stock?.low_stock || 0, color: 'warning.main' },
                  { label: t('dashboard:dashboardPage.totalStockValue'), value: formatCurrency(productStats.stock?.total_value || 0), color: 'info.main' },
                ].map((row, i, arr) => (
                  <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 1, borderBottom: i < arr.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                    <Typography variant="body2" color="text.secondary">{row.label}</Typography>
                    <Typography variant="subtitle2" fontWeight={700} color={row.color}>{row.value}</Typography>
                  </Box>
                ))}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </TabPanel>

      {/* Dialog */}
      <Dialog open={customDateDialog} onClose={() => setCustomDateDialog(false)}>
        <DialogTitle>{t('dashboard:dashboardPage.customPeriodTitle')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 2, minWidth: 300 }}>
            <TextField label={t('dashboard:dashboardPage.startDate')} type="date" value={customDates.start_date} onChange={(e) => setCustomDates({ ...customDates, start_date: e.target.value })} InputLabelProps={{ shrink: true }} fullWidth />
            <TextField label={t('dashboard:dashboardPage.endDate')} type="date" value={customDates.end_date} onChange={(e) => setCustomDates({ ...customDates, end_date: e.target.value })} InputLabelProps={{ shrink: true }} fullWidth />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCustomDateDialog(false)}>{t('common:buttons.cancel')}</Button>
          <Button onClick={handleCustomDateApply} variant="contained" disabled={!customDates.start_date || !customDates.end_date}>{t('common:buttons.apply')}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export default DashboardEnhanced;
