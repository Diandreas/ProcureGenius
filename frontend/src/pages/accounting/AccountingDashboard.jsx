import React, { useState, useEffect } from 'react';
import {
  Box, Grid, Card, CardContent, Typography, CircularProgress,
  Alert, useTheme, useMediaQuery,
} from '@mui/material';
import {
  TrendingUp, TrendingDown, AccountBalance, PendingActions,
} from '@mui/icons-material';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts';
import { useTranslation } from 'react-i18next';
import accountingAPI from '../../services/accountingAPI';
import useCurrency from '../../hooks/useCurrency';
import AccountingNav from './AccountingNav';
import ChartStandardBanner from '../../components/accounting/ChartStandardBanner';

const KpiCard = ({ label, value, icon, color, subtitle }) => (
  <Card
    elevation={0}
    sx={{
      border: '1px solid',
      borderColor: 'divider',
      borderRadius: '12px',
      height: '100%',
      bgcolor: 'background.paper',
      boxShadow: 'none',
    }}
  >
    <CardContent sx={{ px: { xs: 1.5, md: 2 }, py: { xs: 1.25, md: 1.5 }, '&:last-child': { pb: { xs: 1.25, md: 1.5 } } }}>
      <Box display="flex" justifyContent="space-between" alignItems="center" gap={1}>
        <Typography variant="caption" color="text.secondary" textTransform="uppercase" letterSpacing={0.5} noWrap sx={{ minWidth: 0 }}>
          {label}
        </Typography>
        <Box sx={{ display: { xs: 'none', sm: 'flex' }, p: 0.5, borderRadius: '8px', bgcolor: `${color}18`, color, flexShrink: 0, '& svg': { fontSize: 18 } }}>
          {icon}
        </Box>
      </Box>
      <Typography fontWeight={700} color={color} noWrap sx={{ fontSize: { xs: '1.15rem', md: '1.35rem' }, lineHeight: 1.3, mt: 0.25 }}>
        {value}
      </Typography>
      {subtitle && (
        <Typography variant="caption" color="text.secondary" noWrap display="block" sx={{ lineHeight: 1.3 }}>{subtitle}</Typography>
      )}
    </CardContent>
  </Card>
);

const INFO_DISMISS_KEY = 'accounting_dashboard_info_dismissed';

const CustomTooltip = ({ active, payload, label, fmt }) => {
  if (!active || !payload?.length) return null;
  return (
    <Card elevation={3} sx={{ p: 1.5, minWidth: 180, bgcolor: 'background.paper' }}>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      {payload.map((p) => (
        <Box key={p.dataKey} display="flex" justifyContent="space-between" gap={2} mt={0.5}>
          <Typography variant="body2" color={p.color}>{p.name}</Typography>
          <Typography variant="body2" fontWeight={600}>{fmt(p.value)}</Typography>
        </Box>
      ))}
    </Card>
  );
};

export default function AccountingDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { format } = useCurrency();
  const { t, i18n } = useTranslation(['accounting', 'common']);
  const theme = useTheme();
  const [infoDismissed, setInfoDismissed] = useState(() => {
    try { return localStorage.getItem(INFO_DISMISS_KEY) === '1'; } catch { return false; }
  });
  const dismissInfo = () => {
    setInfoDismissed(true);
    try { localStorage.setItem(INFO_DISMISS_KEY, '1'); } catch { /* stockage indisponible */ }
  };
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isDark = theme.palette.mode === 'dark';
  const gridStroke = isDark ? 'rgba(255,255,255,0.08)' : '#f0f0f0';

  const loadDashboard = React.useCallback(() => {
    return accountingAPI.getDashboard()
      .then((r) => { setData(r.data); setError(null); })
      .catch(() => setError(t('accounting:dashboard.loadError')))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Rafraîchir quand l'utilisateur revient sur l'onglet : le graphique
  // d'évolution reflète alors les charges ajoutées entre-temps (sinon il
  // restait figé sur l'état précédent).
  useEffect(() => {
    const handler = () => loadDashboard();
    window.addEventListener('focus', handler);
    return () => window.removeEventListener('focus', handler);
  }, [loadDashboard]);

  if (loading) return (
    <Box p={{ xs: 1.5, sm: 2, md: 3 }}>
      <AccountingNav title={t('accounting:dashboard.title')} subtitle={t('accounting:dashboard.subtitle')} />

      <ChartStandardBanner />
      <Box display="flex" justifyContent="center" p={6}><CircularProgress /></Box>
    </Box>
  );

  if (error) return (
    <Box p={{ xs: 1.5, sm: 2, md: 3 }}>
      <AccountingNav title={t('accounting:dashboard.title')} subtitle={t('accounting:dashboard.subtitle')} />
      <Alert severity="error">{error}</Alert>
    </Box>
  );

  const m = data.current_month;
  const y = data.current_year;
  const isProfit = parseFloat(m.result) >= 0;

  const chartData = (data.monthly_chart || []).map((row) => ({
    month: row.month.slice(0, 7),
    revenue: parseFloat(row.revenue),
    expenses: parseFloat(row.expenses),
    result: parseFloat(row.result),
  }));

  // Ligne compacte sur téléphone (libellé à gauche, montant à droite), tuile sur grand écran
  const YearCard = ({ label, value, color, suffix }) => (
    <Box
      sx={{
        px: { xs: 1.5, md: 2 }, py: { xs: 1, md: 1.5 }, height: '100%',
        display: 'flex', flexDirection: { xs: 'row', sm: 'column' },
        alignItems: { xs: 'center', sm: 'flex-start' }, justifyContent: 'space-between', gap: 1,
      }}
    >
      <Typography variant="caption" color="text.secondary" noWrap>{label}</Typography>
      <Typography fontWeight={700} color={color} noWrap sx={{ fontSize: { xs: '1rem', md: '1.2rem' } }}>
        {value}
        {suffix && (
          <Typography component="span" variant="caption" ml={1} color="text.secondary">{suffix}</Typography>
        )}
      </Typography>
    </Box>
  );

  return (
    <Box p={{ xs: 1.5, sm: 2, md: 3 }}>
      <AccountingNav title={t('accounting:dashboard.title')} subtitle={t('accounting:dashboard.subtitle')} />

      {!infoDismissed && (
        <Alert
          severity="info"
          onClose={dismissInfo}
          sx={{
            mb: { xs: 1.5, md: 2 }, borderRadius: '12px', py: 0, alignItems: 'center',
            '& .MuiAlert-message': { py: 0.75, minWidth: 0 },
            '& .MuiAlert-icon': { py: 0.75 },
            '& .MuiAlert-action': { pt: 0, mr: -0.5 },
          }}
        >
          {/* Téléphone : une seule ligne ; grand écran : texte complet */}
          <Typography variant="body2" noWrap sx={{ display: { xs: 'block', md: 'none' } }}>
            {t('accounting:dashboard.infoShort')}
          </Typography>
          <Typography variant="body2" sx={{ display: { xs: 'none', md: 'block' } }}>
            {t('accounting:dashboard.infoBefore')}
            <strong> {t('accounting:dashboard.infoAuto')}</strong>{t('accounting:dashboard.infoMiddle')}<strong>{t('accounting:dashboard.infoNetProfit')}</strong>.
          </Typography>
        </Alert>
      )}

      {/* KPIs mois courant */}
      <Typography variant="overline" color="text.secondary" display="block" sx={{ lineHeight: 1.6 }}>{t('accounting:dashboard.currentMonth')}</Typography>
      <Grid container spacing={{ xs: 1, md: 1.5 }} mt={0} mb={{ xs: 1.5, md: 2 }}>
        <Grid item xs={6} md={3}>
          <KpiCard label={t('accounting:dashboard.revenue')} value={format(parseFloat(m.revenue))} icon={<TrendingUp />} color="#10b981" />
        </Grid>
        <Grid item xs={6} md={3}>
          <KpiCard label={t('accounting:dashboard.expenses')} value={format(parseFloat(m.expenses))} icon={<TrendingDown />} color="#ef4444" />
        </Grid>
        <Grid item xs={6} md={3}>
          <KpiCard
            label={t('accounting:dashboard.netResult')}
            value={format(Math.abs(parseFloat(m.result)))}
            icon={<AccountBalance />}
            color={isProfit ? '#10b981' : '#ef4444'}
            subtitle={isProfit ? t('accounting:dashboard.profit') : t('accounting:dashboard.deficit')}
          />
        </Grid>
        <Grid item xs={6} md={3}>
          <KpiCard label={t('accounting:dashboard.pending')} value={data.pending_entries} icon={<PendingActions />} color="#f59e0b" subtitle={t('accounting:dashboard.draftsToPost')} />
        </Grid>
      </Grid>

      {/* KPIs année */}
      <Typography variant="overline" color="text.secondary" display="block" sx={{ lineHeight: 1.6 }}>{t('accounting:dashboard.currentYear')}</Typography>
      <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '12px', boxShadow: 'none', mb: { xs: 1.5, md: 2 } }}>
      <Grid container sx={{ '& > .MuiGrid-item + .MuiGrid-item': { borderTop: { xs: '1px solid', sm: 'none' }, borderLeft: { xs: 'none', sm: '1px solid' }, borderColor: { xs: 'divider', sm: 'divider' } } }}>
        <Grid item xs={12} sm={4}>
          <YearCard label={t('accounting:dashboard.totalRevenue')} value={format(parseFloat(y.revenue))} color="success.main" />
        </Grid>
        <Grid item xs={12} sm={4}>
          <YearCard label={t('accounting:dashboard.totalExpenses')} value={format(parseFloat(y.expenses))} color="error.main" />
        </Grid>
        <Grid item xs={12} sm={4}>
          <YearCard
            label={t('accounting:dashboard.annualResult')}
            value={format(Math.abs(parseFloat(y.result)))}
            color={parseFloat(y.result) >= 0 ? 'success.main' : 'error.main'}
            suffix={parseFloat(y.result) >= 0 ? t('accounting:dashboard.profitLower') : t('accounting:dashboard.deficitLower')}
          />
        </Grid>
      </Grid>
      </Card>

      {/* Graphe mensuel */}
      <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '12px', bgcolor: 'background.paper', boxShadow: 'none', p: { xs: 1.5, md: 2 } }}>
        <Typography variant="subtitle2" fontWeight={600} mb={1}>{t('accounting:dashboard.monthlyTrend')}</Typography>
        <ResponsiveContainer width="100%" height={isMobile ? 180 : 240}>
          <AreaChart data={chartData}>
            <defs>
              <linearGradient id="gradRev" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
                <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="gradExp" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#ef4444" stopOpacity={0.2} />
                <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
            <XAxis dataKey="month" tick={{ fontSize: 11, fill: theme.palette.text.secondary }} />
            <YAxis
              tick={{ fontSize: 11, fill: theme.palette.text.secondary }}
              tickFormatter={(v) => (isMobile ? new Intl.NumberFormat(i18n.language, { notation: 'compact', maximumFractionDigits: 1 }).format(v) : format(v))}
              width={isMobile ? 40 : 70}
            />
            <Tooltip content={<CustomTooltip fmt={format} />} />
            <Legend />
            <Area type="monotone" dataKey="revenue" name={t('accounting:dashboard.revenue')} stroke="#10b981" fill="url(#gradRev)" strokeWidth={2} />
            <Area type="monotone" dataKey="expenses" name={t('accounting:dashboard.expenses')} stroke="#ef4444" fill="url(#gradExp)" strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
      </Card>
    </Box>
  );
}
