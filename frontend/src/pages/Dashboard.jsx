import React, { useState, useEffect } from 'react';
import {
  Box, Grid, Typography, Container, Paper, alpha, Tabs, Tab, Chip,
  CircularProgress, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  LinearProgress, Tooltip as MuiTooltip, Card, CardContent, Skeleton,
} from '@mui/material';
import { SafeTab } from '../components/safe';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Science as ScienceIcon,
  Inventory as InventoryIcon,
  AttachMoney as MoneyIcon,
  TrendingUp as TrendingUpIcon,
  Warning as WarningIcon,
  CheckCircle as CheckCircleIcon,
  Schedule as ScheduleIcon,
  PhoneAndroid as PhoneAndroidIcon,
  Assessment as AssessmentIcon,
  ArrowForward as ArrowForwardIcon,
  Dashboard as DashboardIcon,
  LocalShipping as ShippingIcon,
  Calculate as CalcIcon,
  ShowChart as ChartIcon,
  People as PeopleIcon,
  MedicalServices as MedicalIcon,
  AccessTime as ClockIcon,
  LocalHospital as HospitalIcon,

  LocalPharmacy as PharmacyIcon,
  Biotech as BiotechIcon,
  HealthAndSafety as SoinsIcon,
  SwapHoriz as SubcontractIcon,
  PersonSearch as PersonSearchIcon,
  PregnantWoman as MaternityIcon,
  Vaccines as VaccinesIcon,
} from '@mui/icons-material';
import {
  PieChart, Pie, Cell, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, LabelList,
} from 'recharts';
import PageHeader from '../components/common/PageHeader';
import useCurrentUser from '../hooks/useCurrentUser';
import DateRangeSelector from '../components/analytics/DateRangeSelector';
import BatchAlertCard from '../components/inventory/BatchAlertCard';
import { canViewRevenue } from '../components/guards/AnalyticsRoute';
import { useModules } from '../contexts/ModuleContext';
import AnniversairesDuJour from '../components/crm/AnniversairesDuJour';
import { LabOrdersStatusWidget, LabTurnaroundWidget } from '../components/widgets/healthcare';
import healthcareAnalyticsAPI from '../services/healthcareAnalyticsAPI';
import inventoryAnalyticsAPI from '../services/inventoryAnalyticsAPI';
import api from '../services/api';
import { settingsAPI } from '../services/settingsAPI';
import dayjs from 'dayjs';
import NavIcon from '../components/NavIcon';
import { formatCurrency as formatMoney, formatNumber } from '../utils/currency';

const formatCurrency = (value) => formatMoney(value || 0, 'XAF');
// Axes des graphiques : « 14/11 » ; info-bulle : « 14/11/2026 »
const formatAxisDate = (d) => (d && dayjs(d).isValid() ? dayjs(d).format('DD/MM') : d);
const formatTooltipDate = (d) => (d && dayjs(d).isValid() ? dayjs(d).format('DD/MM/YYYY') : d);

const formatHours = (h) => {
  if (h === null || h === undefined) return '—';
  if (h < 1) return `${Math.round(h * 60)} min`;
  return `${formatNumber(h, 1)} h`;
};

// Palette sobre : nuances du bleu d'action puis gris ardoise (catégories des graphiques)
const COLORS = ['#2563eb', '#60a5fa', '#1e40af', '#93c5fd', '#64748b', '#94a3b8', '#334155', '#cbd5e1'];
const ACCENT = '#2563eb';

const ACTIVITY_LABELS = {
  healthcare_consultation: 'Consultation',
  healthcare_laboratory: 'Laboratoire',
  healthcare_imaging: 'Imagerie médicale',
  healthcare_maternity: 'Maternité',
  healthcare_vaccination: 'Vaccination',
  healthcare_pharmacy: 'Pharmacie & médicaments',
  healthcare_services: 'Soins / Chirurgie / Hosp.',
  standard: 'Pharmacie & médicaments',
  subcontracting: 'Sous-traitance Labo',
};

// Quote-part réellement conservée par le centre — le CA affiché est le montant
// facturé au patient, pas ce qui reste net après reversement aux médecins/partenaires.
// Partage du revenu net : lu dans Paramètres > Organisation, pas codé ici.
// Chaque centre a ses propres accords ; zéro = non configuré, on n'affiche rien.
const PARTAGE_VIDE = {
  consultationNet: 0,
  imagerieCentre: 0,
  imagerieMedecin: 0,
  soustraitanceCentre: 0,
  soustraitancePartenaire: 0,
  partenaireNom: '',
};
const getActivityLabel = (type) => ACTIVITY_LABELS[type] || `Autres (${type || 'non défini'})`;

const QuickLink = ({ title, description, icon, iconSrc, to, navigate }) => (
  <Paper
    elevation={0}
    onClick={() => navigate(to)}
    sx={{
      p: 1.5, display: 'flex', alignItems: 'center', gap: 1.5,
      cursor: 'pointer', border: '1px solid', borderColor: 'divider', borderRadius: 1.5,
      transition: 'border-color 0.15s ease',
      '&:hover': { borderColor: 'primary.main' },
    }}
  >
    <Box sx={{ width: 32, height: 32, borderRadius: 1, bgcolor: 'action.hover', color: 'text.secondary', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      {iconSrc ? <NavIcon src={iconSrc} size={22} /> : React.cloneElement(icon, { sx: { fontSize: 18 } })}
    </Box>
    <Box flex={1} minWidth={0}>
      <Typography variant="subtitle2" fontWeight={600}>{title}</Typography>
      <Typography variant="caption" color="text.secondary">{description}</Typography>
    </Box>
    <ArrowForwardIcon sx={{ fontSize: 16, color: 'text.disabled' }} />
  </Paper>
);

// Indicateur : surface plate, libellé discret, valeur en noir. La couleur n'est plus
// un code par indicateur (12 couleurs se disputaient l'écran) : une seule teinte d'accent.
const StatCard = ({ title, value, icon, iconSrc, subtitle, loading, onClick }) => (
  <Card
    onClick={onClick}
    sx={{ height: '100%', cursor: onClick ? 'pointer' : 'default', '&:hover': onClick ? { borderColor: 'primary.main' } : {} }}
  >
    <CardContent>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1 }}>
        <Typography variant="body2" color="text.secondary" fontWeight={500} sx={{ lineHeight: 1.35 }}>
          {title}
        </Typography>
        {iconSrc ? (
          <Box sx={{ my: -0.5, display: "flex" }}><NavIcon src={iconSrc} size={28} /></Box>
        ) : icon && (
          <Box sx={{ color: 'text.disabled', display: 'flex', '& .MuiSvgIcon-root': { fontSize: 18 } }}>
            {icon}
          </Box>
        )}
      </Box>
      {loading ? (
        <Skeleton variant="text" width="60%" sx={{ fontSize: '1.5rem' }} />
      ) : (
        <Typography sx={{ fontSize: { xs: '1.125rem', sm: '1.375rem' }, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.3, color: 'text.primary' }}>
          {value}
        </Typography>
      )}
      {subtitle && !loading && (
        <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
          {subtitle}
        </Typography>
      )}
    </CardContent>
  </Card>
);

// Indicateur composé : total + sous-montants (les lignes sont de vrais sous-ensembles du total).
const NestedStatCard = ({ title, value, icon, iconSrc, loading, breakdownItems = [], footnote }) => (
  <Card sx={{ height: '100%' }}>
    <CardContent>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1 }}>
        <Typography variant="body2" color="text.secondary" fontWeight={500}>{title}</Typography>
        {iconSrc ? <Box sx={{ my: -0.5, display: "flex" }}><NavIcon src={iconSrc} size={28} /></Box> : icon && <Box sx={{ color: 'text.disabled', display: 'flex', '& .MuiSvgIcon-root': { fontSize: 18 } }}>{icon}</Box>}
      </Box>
      {loading ? (
        <Skeleton variant="text" width="60%" sx={{ fontSize: '1.5rem' }} />
      ) : (
        <>
          <Typography sx={{ fontSize: { xs: '1.125rem', sm: '1.375rem' }, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.3 }}>
            {value}
          </Typography>
          {breakdownItems.length > 0 && (
            <Box sx={{ mt: 1, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
              {breakdownItems.map((child, i) => (
                <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 1 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ pl: child.indent ? 1.5 : 0 }}>
                    {child.label}
                  </Typography>
                  <Typography variant="caption" color="text.primary" fontWeight={500} sx={{ whiteSpace: 'nowrap' }}>
                    {child.value}
                  </Typography>
                </Box>
              ))}
            </Box>
          )}
          {footnote && (
            <Typography variant="caption" color="text.secondary" display="block" mt={0.75}>
              {footnote}
            </Typography>
          )}
        </>
      )}
    </CardContent>
  </Card>
);

const SectionTitle = ({ children }) => (
  <Typography component="h3" sx={{ fontSize: '0.9375rem', fontWeight: 600, mb: 1.5 }}>{children}</Typography>
);

const Dashboard = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useCurrentUser();
  const { hasModule } = useModules();
  // Chiffre d'affaires et onglet Revenus : réservés à qui a la permission « Voir les analyses ».
  const canSeeRevenue = canViewRevenue(user);
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = parseInt(searchParams.get('tab') || '0', 10);
  const tabValue = requestedTab === 1 && user && !canSeeRevenue ? 0 : requestedTab;
  const handleTabChange = (e, v) => setSearchParams({ tab: v });

  const [loading, setLoading] = useState(true);
  // Partage du revenu net, propre a chaque centre (Parametres > Organisation).
  const [partage, setPartage] = useState(PARTAGE_VIDE);
  const [activityData, setActivityData] = useState(null);
  const [revenueData, setRevenueData] = useState(null);
  const [labServiceData, setLabServiceData] = useState(null);  // CA labo par catégorie
  const [pharmacyServiceData, setPharmacyServiceData] = useState(null);  // CA pharmacie par produit
  const [servicesData, setServicesData] = useState(null);  // CA soins/chirurgie/hosp
  const [labStageData, setLabStageData] = useState(null);
  const [demographicsData, setDemographicsData] = useState(null);
  const [patientActivityData, setPatientActivityData] = useState(null);
  const [selectedDay, setSelectedDay] = useState('');
  const [inventoryStats, setInventoryStats] = useState({});
  const [unifiedData, setUnifiedData] = useState(null);

  const [dateRange, setDateRange] = useState({
    start_date: dayjs().subtract(30, 'day').format('YYYY-MM-DD'),
    end_date: dayjs().format('YYYY-MM-DD'),
  });

  useEffect(() => {
    settingsAPI.getAll()
      .then((res) => {
        const d = res.data || {};
        setPartage({
          consultationNet: Number(d.consultationNetPerUnit) || 0,
          imagerieCentre: Number(d.imagingCenterSharePercent) || 0,
          imagerieMedecin: Number(d.imagingDoctorSharePercent) || 0,
          soustraitanceCentre: Number(d.subcontractCenterSharePercent) || 0,
          soustraitancePartenaire: Number(d.subcontractPartnerSharePercent) || 0,
          partenaireNom: d.subcontractPartnerLabel || "",
        });
      })
      .catch(() => setPartage(PARTAGE_VIDE));
  }, []);

  useEffect(() => { fetchStats(); }, [dateRange, canSeeRevenue]);

  const fetchStats = async () => {
    setLoading(true);
    try {
      const [activity, revenue, labService, pharmacyService, servicesSale, labStage, demographics, patientActivity, inventory, unified] = await Promise.all([
        healthcareAnalyticsAPI.getActivityIndicators(dateRange).catch(() => null),
        // Endpoints financiers : appelés seulement pour les comptes autorisés (sinon 403).
        canSeeRevenue ? healthcareAnalyticsAPI.getEnhancedRevenue({ ...dateRange, period: 'month' }).catch(() => null) : null,
        canSeeRevenue ? healthcareAnalyticsAPI.getServiceRevenue({ ...dateRange, invoice_type: 'healthcare_laboratory' }).catch(() => null) : null,
        canSeeRevenue ? healthcareAnalyticsAPI.getServiceRevenue({ ...dateRange, invoice_type: 'healthcare_pharmacy', include_standard: true }).catch(() => null) : null,
        canSeeRevenue ? healthcareAnalyticsAPI.getServiceRevenue({ ...dateRange, invoice_type: 'healthcare_services', include_standard: true }).catch(() => null) : null,
        healthcareAnalyticsAPI.getLabStageTiming(dateRange).catch(() => null),
        healthcareAnalyticsAPI.getDemographics(dateRange).catch(() => null),
        healthcareAnalyticsAPI.getPatientActivity(dateRange).catch(() => null),
        inventoryAnalyticsAPI.getDashboardStats(dateRange).catch(() => ({})),
        api.get(`/analytics/unified-dashboard/?start_date=${dateRange.start_date}&end_date=${dateRange.end_date}`)
          .then(r => r.data).catch(() => null),
      ]);
      setActivityData(activity);
      setRevenueData(revenue);
      setLabServiceData(labService);
      setPharmacyServiceData(pharmacyService);
      setServicesData(servicesSale);
      setLabStageData(labStage);
      setDemographicsData(demographics);
      setPatientActivityData(patientActivity);
      setInventoryStats(inventory);
      setUnifiedData(unified);
    } finally {
      setLoading(false);
    }
  };

  // Derived data
  const stockData = unifiedData?.stock || {};
  const financial = activityData?.financial || {};
  const actVol = activityData?.activity_volume || {};
  const perf = activityData?.performance || {};
  const patients = activityData?.patients || {};
  const totalUniquePatients = patientActivityData?.total_unique_patients ?? patients?.total ?? 0;

  // Revenue by activity (from enhanced revenue)
  const byActivity = revenueData?.by_activity || [];

  // Catégories labo — déjà filtrées par invoice_type=healthcare_laboratory côté backend
  const labCategories = (labServiceData?.by_category || []);

  // Pharmacie & médicaments : catégories (depuis pharmacyServiceData = healthcare_pharmacy + standard)
  const pharmacyCategories = (pharmacyServiceData?.by_category || []).slice(0, 10);
  const pharmacyTotalRevenue = pharmacyServiceData?.total_revenue || 0;

  // Sous-traitance : sous-ensemble du CA Labo (incluse, NON additive)
  const subcontractingInfo = revenueData?.subcontracting_info || { revenue: 0, count: 0 };

  // KPIs par type d'activité
  // Pharmacie = healthcare_pharmacy + standard (pharmacie comptoir) fusionnés
  const pharmacyRevenue = (byActivity.find(a => a.activity_type === 'healthcare_pharmacy')?.revenue || 0)
    + (byActivity.find(a => a.activity_type === 'standard')?.revenue || 0);
  const labRevenue = byActivity.find(a => a.activity_type === 'healthcare_laboratory')?.revenue || 0;
  const imagingRevenue = byActivity.find(a => a.activity_type === 'healthcare_imaging')?.revenue || 0;
  const maternityRevenue = byActivity.find(a => a.activity_type === 'healthcare_maternity')?.revenue || 0;
  const vaccinationRevenue = byActivity.find(a => a.activity_type === 'healthcare_vaccination')?.revenue || 0;
  const servicesRevenue = byActivity.find(a => a.activity_type === 'healthcare_services')?.revenue || 0;

  // CA facturé vs part réellement conservée par le centre
  const consultationRevenue = byActivity.find(a => a.activity_type === 'healthcare_consultation')?.revenue || 0;
  const consultationCount = byActivity.find(a => a.activity_type === 'healthcare_consultation')?.count || 0;
  const consultationNetRevenue = consultationCount * partage.consultationNet;
  const imagingCenterNet = imagingRevenue * (partage.imagerieCentre / 100);
  const imagingDoctorShare = imagingRevenue * (partage.imagerieMedecin / 100);
  const subcontractCenterNet = (subcontractingInfo.revenue || 0) * (partage.soustraitanceCentre / 100);
  const subcontractPartnerShare = (subcontractingInfo.revenue || 0) * (partage.soustraitancePartenaire / 100);

  // Soins par catégorie
  const allServicesCategories = servicesData?.by_category || [];
  const servicesCategories = allServicesCategories.slice(0, 10);
  const servicesTotalRevenue = servicesData?.total_revenue || 0;

  // Répartition Soins / Chirurgie / Hospitalisation à partir des catégories du bucket "healthcare_services"
  const sumCatMatching = (pattern) => allServicesCategories
    .filter(c => (c.category_name || '').toLowerCase().includes(pattern))
    .reduce((s, c) => s + parseFloat(c.revenue || 0), 0);
  const sumCountMatching = (pattern) => allServicesCategories
    .filter(c => (c.category_name || '').toLowerCase().includes(pattern))
    .reduce((s, c) => s + (c.count || c.transactions || 0), 0);
  // servicesTotalRevenue (ServiceRevenueAnalyticsView) est une somme brute d'items —
  // elle ignore les remises appliquées au niveau facture (coupon), contrairement à
  // servicesRevenue (EnhancedRevenueAnalyticsView, corrigé). On remet donc Chirurgie/
  // Hospitalisation à l'échelle du total corrigé avant de calculer Soins par différence,
  // pour que les 3 lignes du tableau "CA par Activité" s'additionnent toujours exactement
  // au vrai total (voir la même correction déjà appliquée côté backend pour Labo/Pharmacie).
  const rawServiceScale = servicesTotalRevenue > 0 ? servicesRevenue / servicesTotalRevenue : 1;
  const chirurgieRevenue = sumCatMatching('chirurgie') * rawServiceScale;
  const hospitalisationRevenue = sumCatMatching('hospitalisation') * rawServiceScale;
  const soinsRevenue = servicesRevenue - chirurgieRevenue - hospitalisationRevenue;
  const chirurgieCount = sumCountMatching('chirurgie');
  const hospitalisationCount = sumCountMatching('hospitalisation');
  const soinsCount = Math.max(0, (byActivity.find(a => a.activity_type === 'healthcare_services')?.count || 0) - chirurgieCount - hospitalisationCount);

  // Merge entries with same display label (ex: healthcare_pharmacy + standard → Pharmacie & médicaments).
  // "healthcare_services" est éclaté en 3 lignes (Soins / Chirurgie / Hospitalisation) au lieu d'un
  // seul total combiné — sinon la carte "CA Soins" isolée plus haut ne représente qu'un sous-ensemble
  // de ce que montre ce tableau, ce qui prête à confusion en lecture rapide.
  const mergedActivity = Object.values(
    byActivity.reduce((acc, a) => {
      if (a.activity_type === 'healthcare_services') {
        if (soinsRevenue > 0) acc['Soins'] = { activity_type: 'healthcare_services_soins', _label: 'Soins', revenue: soinsRevenue, count: soinsCount };
        if (chirurgieRevenue > 0) acc['Chirurgie'] = { activity_type: 'healthcare_services_chirurgie', _label: 'Chirurgie', revenue: chirurgieRevenue, count: chirurgieCount };
        if (hospitalisationRevenue > 0) acc['Hospitalisation'] = { activity_type: 'healthcare_services_hospitalisation', _label: 'Hospitalisation', revenue: hospitalisationRevenue, count: hospitalisationCount };
        return acc;
      }
      const label = getActivityLabel(a.activity_type);
      if (acc[label]) {
        acc[label] = {
          ...acc[label],
          revenue: parseFloat(acc[label].revenue || 0) + parseFloat(a.revenue || 0),
          count: (acc[label].count || 0) + (a.count || 0),
        };
      } else {
        acc[label] = { ...a, _label: label, revenue: parseFloat(a.revenue || 0) };
      }
      return acc;
    }, {})
  );

  const hospitalization = activityData?.hospitalization || {};
  const pharmacyOnlyRevenue = financial?.pharmacy_only_revenue || 0;

  // Revenue timeline for chart
  const revenueTimeline = financial?.revenue_timeline || [];

  // Patients timeline (évolution par jour)
  const patientsTimeline = patients?.timeline || [];

  // Demographics charts
  const genderData = (demographicsData?.by_gender || []).map(item => ({
    name: item.gender === 'M' ? 'Homme' : item.gender === 'F' ? 'Femme' : 'Non spécifié',
    value: item.count,
  }));
  const ageData = (demographicsData?.by_age_group || []).map(item => ({
    name: item.age_group,
    count: item.count,
  }));

  return (
    <Box>
      <Box>
        {/* Rappel : anniversaires du jour à souhaiter (Suivi patients) */}
        {hasModule('crm') && <AnniversairesDuJour />}
        {/* En-tête : salutation, centre et période analysée, sélecteur à droite */}
        <PageHeader
          title={user?.first_name ? `Bonjour, ${user.first_name}` : 'Tableau de bord'}
          subtitle={[
            user?.organization?.name,
            `Période du ${dayjs(dateRange.start_date).format('DD/MM/YYYY')} au ${dayjs(dateRange.end_date).format('DD/MM/YYYY')}`,
          ].filter(Boolean).join(' · ')}
          actions={(
            <DateRangeSelector
              startDate={dateRange.start_date}
              endDate={dateRange.end_date}
              onChange={setDateRange}
            />
          )}
        />

        {/* Tabs — icônes seules sur mobile, icône+texte sur desktop */}
        <Paper elevation={0} sx={{ mb: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
          <Tabs value={tabValue} onChange={handleTabChange} variant="scrollable" scrollButtons="auto"
            sx={{ px: { xs: 0.5, sm: 2 }, minHeight: { xs: 44, sm: 48 } }}>
            <SafeTab value={0} icon={<AssessmentIcon />} iconPosition="start"
              label={<Box sx={{ display: { xs: 'none', sm: 'block' } }}>Activité</Box>}
              sx={{ minHeight: { xs: 44, sm: 48 }, minWidth: { xs: 44, sm: 'auto' }, px: { xs: 1, sm: 2 } }} />
            {canSeeRevenue && (
            <SafeTab value={1} icon={<MoneyIcon />} iconPosition="start"
              label={<Box sx={{ display: { xs: 'none', sm: 'block' } }}>Revenus</Box>}
              sx={{ minHeight: { xs: 44, sm: 48 }, minWidth: { xs: 44, sm: 'auto' }, px: { xs: 1, sm: 2 } }} />
            )}
            <SafeTab value={2} icon={<ScienceIcon />} iconPosition="start"
              label={<Box sx={{ display: { xs: 'none', sm: 'block' } }}>Laboratoire</Box>}
              sx={{ minHeight: { xs: 44, sm: 48 }, minWidth: { xs: 44, sm: 'auto' }, px: { xs: 1, sm: 2 } }} />
            <SafeTab value={3} icon={<PeopleIcon />} iconPosition="start"
              label={<Box sx={{ display: { xs: 'none', sm: 'block' } }}>Patients</Box>}
              sx={{ minHeight: { xs: 44, sm: 48 }, minWidth: { xs: 44, sm: 'auto' }, px: { xs: 1, sm: 2 } }} />
            <SafeTab value={4} icon={<InventoryIcon />} iconPosition="start"
              label={<Box sx={{ display: { xs: 'none', sm: 'block' } }}>Stock & Alertes</Box>}
              sx={{ minHeight: { xs: 44, sm: 48 }, minWidth: { xs: 44, sm: 'auto' }, px: { xs: 1, sm: 2 } }} />
          </Tabs>
        </Paper>

        {/* ── TAB 0 : ACTIVITÉ ── */}
        {tabValue === 0 && (
          <>
            <SectionTitle>Activité de la période</SectionTitle>
            <Grid container spacing={{ xs: 1.5, md: 2 }} mb={1.5}>
              {canSeeRevenue ? (
                <Grid item xs={6} md={3}>
                  <StatCard title="Chiffre d'affaires" value={formatCurrency(financial.total_revenue)}
                    icon={<MoneyIcon />} loading={loading} />
                </Grid>
              ) : (
                <Grid item xs={6} md={3}>
                  <StatCard title="Actes et dispensations" value={actVol?.medical_acts?.total ?? 0}
                    icon={<AssessmentIcon />} loading={loading} subtitle="Sur la période sélectionnée" />
                </Grid>
              )}
              <Grid item xs={6} md={3}>
                <StatCard title="Consultations" iconSrc="/icon/consultation.svg" value={actVol?.consultations?.total ?? 0}
                  icon={<MedicalIcon />} color="#10b981" loading={loading}
                  subtitle="Sur la période sélectionnée" />
              </Grid>
              <Grid item xs={6} md={3}>
                <StatCard title="Patients uniques" value={totalUniquePatients}
                  icon={<PeopleIcon />} color="#8b5cf6" loading={loading}
                  />
              </Grid>
              <Grid item xs={6} md={3}>
                <StatCard title="Attente moyenne" value={`${Math.round(perf.avg_wait_time_minutes ?? 0)} min`}
                  icon={<ClockIcon />} color="#ef4444" loading={loading} />
              </Grid>
            </Grid>
            <Grid container spacing={{ xs: 1.5, md: 2 }} mb={3}>
              <Grid item xs={6} md={3}>
                <StatCard title="Nouveaux patients" value={actVol?.new_patients?.total ?? 0}
                  icon={<HospitalIcon />} color="#14b8a6" loading={loading} />
              </Grid>
              <Grid item xs={6} md={3}>
                <StatCard title="Patients revenus au moins 2 fois" value={patients?.recurring ?? 0}
                  icon={<PeopleIcon />} loading={loading}
                  subtitle="Sur la période sélectionnée" />
              </Grid>
              {canSeeRevenue && (
                <Grid item xs={6} md={3}>
                  <StatCard title="Panier moyen par patient" value={formatCurrency(financial.avg_cost_per_patient)}
                    icon={<MoneyIcon />} loading={loading} />
                </Grid>
              )}
              <Grid item xs={6} md={3}>
                <StatCard title="Durée moyenne de consultation" value={`${Math.round(perf.avg_consultation_duration_minutes ?? 0)} min`}
                  icon={<ScheduleIcon />} color="#ec4899" loading={loading} />
              </Grid>
            </Grid>

            {canSeeRevenue && (<>
            <SectionTitle>Chiffre d'affaires par service</SectionTitle>
            {/* Une carte par service facturé : leur somme est égale au chiffre d'affaires de la période. */}
            <Grid container spacing={{ xs: 1.5, md: 2 }} mb={1}>
              <Grid item xs={12} sm={6} md={3}>
                <StatCard title="CA Consultations" iconSrc="/icon/consultation.svg"
                  value={formatCurrency(consultationRevenue)} loading={loading}
                  subtitle={loading ? '' : `${consultationCount} facture${consultationCount > 1 ? 's' : ''}`} />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <NestedStatCard title="CA Laboratoire" iconSrc="/icon/laboratory.svg"
                  value={formatCurrency(labRevenue)}
                  loading={loading}
                  breakdownItems={[
                    ...(financial.subcontract_revenue > 0 ? [{ label: `dont sous-traitance (${financial.subcontract_count ?? 0})`, value: formatCurrency(financial.subcontract_revenue), indent: true }] : []),
                    ...(financial.lab_kit_revenue > 0 ? [{ label: 'dont kits', value: formatCurrency(financial.lab_kit_revenue), indent: true }] : []),
                  ]}
                  footnote={loading || !partage.soustraitanceCentre ? '' : `Net centre sur sous-traitance (${partage.soustraitanceCentre} %) : ${formatCurrency((financial.subcontract_revenue || 0) * (partage.soustraitanceCentre / 100))}`} />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <StatCard title="CA Imagerie" iconSrc="/icon/imaging.svg"
                  value={formatCurrency(imagingRevenue)}
                  loading={loading}
                  subtitle={loading || !partage.imagerieCentre ? '' : `Net centre (${partage.imagerieCentre} %) : ${formatCurrency(imagingCenterNet)}${partage.imagerieMedecin ? ` · Médecin (${partage.imagerieMedecin} %) : ${formatCurrency(imagingDoctorShare)}` : ''}`} />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <StatCard title="CA Pharmacie" iconSrc="/icon/pharmacy.svg"
                  value={formatCurrency(pharmacyRevenue)} loading={loading}
                  subtitle="Ordonnances et vente au comptoir" />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <StatCard title="CA Maternité" iconSrc="/icon/maternity.svg"
                  value={formatCurrency(maternityRevenue)} loading={loading} />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <StatCard title="CA Vaccination" iconSrc="/icon/vaccination.svg"
                  value={formatCurrency(vaccinationRevenue)} loading={loading} />
              </Grid>
              {(loading || servicesRevenue > 0) && (
                <Grid item xs={12} sm={6} md={3}>
                  <StatCard title="CA Soins et actes" iconSrc="/icon/hospitalization.svg"
                    value={formatCurrency(servicesRevenue)} loading={loading}
                    subtitle="Soins infirmiers, petite chirurgie, hospitalisation" />
                </Grid>
              )}
            </Grid>
            <Typography variant="caption" color="text.secondary" display="block" mb={3}>
              {loading ? '' : `Total des services : ${formatCurrency(byActivity.reduce((t, a) => t + parseFloat(a.revenue || 0), 0))}, soit le chiffre d'affaires de la période (factures payées).`}
            </Typography>
            </>)}

            {/* Tableau sous-traitance par laboratoire */}
            {canSeeRevenue && (financial.subcontract_by_lab?.length > 0) && (
              <Paper elevation={0} sx={{ p: { xs: 1.5, sm: 2 }, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, mb: 3 }}>
                <SectionTitle>Sous-traitance par laboratoire</SectionTitle>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Laboratoire</TableCell>
                        <TableCell align="right">Examens</TableCell>
                        <TableCell align="right">CA</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {financial.subcontract_by_lab.map((sub, i) => (
                        <TableRow key={i}>
                          <TableCell>{sub.name}</TableCell>
                          <TableCell align="right">{sub.count}</TableCell>
                          <TableCell align="right">{formatCurrency(sub.revenue)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Paper>
            )}

            {/* Timeline CA */}
            {canSeeRevenue && revenueTimeline.length > 0 && (
              <Paper elevation={0} sx={{ p: { xs: 1.5, sm: 2 }, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, mb: 3 }}>
                <SectionTitle>Évolution du chiffre d'affaires</SectionTitle>
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={revenueTimeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={formatAxisDate} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v) => formatCurrency(v)} labelFormatter={formatTooltipDate} />
                    <Line isAnimationActive={false} type="monotone" dataKey="revenue" stroke="#2563eb" strokeWidth={2} dot={false} name="CA" />
                  </LineChart>
                </ResponsiveContainer>
              </Paper>
            )}

            {/* Consultations timeline */}
            {(actVol?.consultations?.timeline || []).length > 0 && (
              <Paper elevation={0} sx={{ p: { xs: 1.5, sm: 2 }, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, mb: 3 }}>
                <SectionTitle>Évolution des consultations</SectionTitle>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={actVol.consultations.timeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={formatAxisDate} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip labelFormatter={formatTooltipDate} />
                    <Bar isAnimationActive={false} dataKey="count" fill={ACCENT} name="Consultations" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Paper>
            )}

            {/* Patients timeline */}
            {patientsTimeline.length > 0 && (
              <Paper elevation={0} sx={{ p: { xs: 1.5, sm: 2 }, border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
                <SectionTitle>Patients reçus par jour</SectionTitle>
                <Typography variant="caption" color="text.secondary" display="block" mb={1}>
                  Patients uniques enregistrés à l'accueil (toutes activités)
                </Typography>
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={patientsTimeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={formatAxisDate} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip labelFormatter={formatTooltipDate} />
                    <Legend />
                    <Line isAnimationActive={false} type="monotone" dataKey="count" stroke={ACCENT} strokeWidth={2} dot={false} name="Patients / jour" />
                  </LineChart>
                </ResponsiveContainer>
              </Paper>
            )}
          </>
        )}

        {/* ── TAB 1 : REVENUS ── */}
        {tabValue === 1 && (
          <>
            {/* KPI cards — ligne 1 */}
            <Grid container spacing={{ xs: 1.5, sm: 2, md: 3 }} mb={2}>
              <Grid item xs={6} sm={6} md={3}>
                <StatCard title="CA Total (factures payées)"
                  value={formatCurrency(revenueData?.total_stats?.total_revenue)}
                  icon={<MoneyIcon />} color="#2563eb" loading={loading}
                  subtitle="Par date de facturation" />
              </Grid>
              <Grid item xs={6} sm={6} md={3}>
                <StatCard title="CA Encaissé (période)"
                  value={formatCurrency(financial.collected_revenue)}
                  icon={<MoneyIcon />} color="#0891b2" loading={loading}
                  subtitle={loading
                    ? ''
                    : `Par date d'encaissement${financial?.partial_payments_revenue > 0
                        ? ` — dont ${formatCurrency(financial.partial_payments_revenue)} reçus sur ${financial.partial_payments_count} facture(s) non soldée(s)`
                        : ' — inclut les paiements reçus ce mois pour des factures antérieures'}`} />
              </Grid>
              <Grid item xs={6} sm={6} md={3}>
                <StatCard title="Payé via Mobile Money"
                  value={formatCurrency(financial?.mobile_money_revenue)}
                  icon={<PhoneAndroidIcon />} color="#f97316" loading={loading}
                  subtitle={loading ? '' : `${financial?.mobile_money_count ?? 0} facture(s) · espèces : ${formatCurrency(financial?.cash_revenue)}`} />
              </Grid>
              <Grid item xs={6} sm={6} md={3}>
                <StatCard title="Factures Payées" iconSrc="/icon/bill.png"
                  value={revenueData?.total_stats?.total_invoices ?? 0}
                  icon={<CheckCircleIcon />} color="#10b981" loading={loading} />
              </Grid>
              <Grid item xs={6} sm={6} md={3}>
                <StatCard title="Montant Moyen / Facture"
                  value={formatCurrency(revenueData?.total_stats?.avg_invoice_amount)}
                  icon={<AssessmentIcon />} color="#f59e0b" loading={loading} />
              </Grid>
              <Grid item xs={6} sm={6} md={3}>
                <StatCard title="CA Consultations" iconSrc="/icon/consultation.svg"
                  value={formatCurrency(consultationRevenue)}
                  icon={<MedicalIcon />} color="#8b5cf6" loading={loading}
                  subtitle={loading || !partage.consultationNet ? '' : `Net centre : ${formatCurrency(consultationNetRevenue)} (${partage.consultationNet} F/consultation, reste = primes médecin)`} />
              </Grid>
            </Grid>
            {/* KPI cards — ligne 1bis : CA Jour / Nuit */}
            <Grid container spacing={{ xs: 1.5, sm: 2, md: 3 }} mb={2}>
              <Grid item xs={6} md={4}>
                <StatCard title="CA Jour (Permanence 08h01-17h00)"
                  value={formatCurrency(financial?.day_revenue)}
                  icon={<ScheduleIcon />} color="#f59e0b" loading={loading}
                  subtitle={`${financial?.day_invoices_count ?? 0} facture(s)`} />
              </Grid>
              <Grid item xs={6} md={4}>
                <StatCard title="CA Nuit (Garde 17h01-08h00)"
                  value={formatCurrency(financial?.night_revenue)}
                  icon={<ScheduleIcon />} color="#6366f1" loading={loading}
                  subtitle={`${financial?.night_invoices_count ?? 0} facture(s)`} />
              </Grid>
              <Grid item xs={12} md={4}>
                <StatCard title="CA Total (Jour + Nuit)"
                  value={formatCurrency(financial?.total_revenue)}
                  icon={<MoneyIcon />} color="#2563eb" loading={loading} />
              </Grid>
            </Grid>
            {/* KPI cards — ligne 2 : détail par flux (blocs parent/enfant pour les sous-ensembles réels) */}
            <Grid container spacing={2} mb={3}>
              <Grid item xs={12} sm={6} md={3}>
                <NestedStatCard title="CA Laboratoire" iconSrc="/icon/laboratory.svg"
                  value={formatCurrency(labRevenue)}
                  icon={<ScienceIcon />} color="#ef4444" loading={loading}
                  breakdownItems={[
                    { label: `dont Sous-traitance (${subcontractingInfo.count ?? 0} ex.)`, value: formatCurrency(subcontractingInfo.revenue), indent: true },
                  ]}
                  footnote={loading || !partage.soustraitanceCentre ? '' : `Net centre sur sous-traitance (${partage.soustraitanceCentre} %) : ${formatCurrency(subcontractCenterNet)}${partage.soustraitancePartenaire ? ` · ${partage.partenaireNom || 'Partenaires'} (${partage.soustraitancePartenaire} %) : ${formatCurrency(subcontractPartnerShare)}` : ''}`} />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <StatCard title="CA Imagerie" iconSrc="/icon/imaging.svg"
                  value={formatCurrency(imagingRevenue)}
                  icon={<BiotechIcon />} color="#8b5cf6" loading={loading}
                  subtitle={loading || !partage.imagerieCentre ? '' : `Net centre (${partage.imagerieCentre} %) : ${formatCurrency(imagingCenterNet)}${partage.imagerieMedecin ? ` · Médecin (${partage.imagerieMedecin} %) : ${formatCurrency(imagingDoctorShare)}` : ''}`} />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <StatCard title="CA Maternité" iconSrc="/icon/maternity.svg"
                  value={formatCurrency(maternityRevenue)}
                  icon={<MaternityIcon />} color="#ec4899" loading={loading} />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <StatCard title="CA Vaccination" iconSrc="/icon/vaccination.svg"
                  value={formatCurrency(vaccinationRevenue)}
                  icon={<VaccinesIcon />} color="#0ea5e9" loading={loading} />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <NestedStatCard title="CA Pharmacie & médicaments" iconSrc="/icon/pharmacy.svg"
                  value={formatCurrency(pharmacyRevenue)}
                  icon={<HospitalIcon />} color="#10b981" loading={loading}
                  breakdownItems={[
                    { label: 'dont Vente comptoir pure', value: formatCurrency(pharmacyOnlyRevenue), indent: true },
                  ]}
                  footnote="Total = ordonnances + vente comptoir" />
              </Grid>
            </Grid>

            {/* KPI cards — ligne 3 : Soins / Chirurgie / Hospitalisation */}
            <Grid container spacing={2} mb={1}>
              <Grid item xs={6} md={4}>
                <StatCard title="CA Soins" iconSrc="/icon/consultation.svg"
                  value={formatCurrency(soinsRevenue)}
                  icon={<SoinsIcon />} color="#8b5cf6" loading={loading} />
              </Grid>
              <Grid item xs={6} md={4}>
                <StatCard title="CA Chirurgie"
                  value={formatCurrency(chirurgieRevenue)}
                  icon={<MedicalIcon />} color="#ec4899" loading={loading} />
              </Grid>
              <Grid item xs={12} md={4}>
                <StatCard title="CA Hospitalisation" iconSrc="/icon/hospitalization.svg"
                  value={formatCurrency(hospitalisationRevenue)}
                  icon={<HospitalIcon />} color="#0891b2" loading={loading} />
              </Grid>
            </Grid>
            {/* KPI cards — ligne 3bis : indicateurs Hospitalisation */}
            <Grid container spacing={2} mb={3}>
              <Grid item xs={6} md={4}>
                <StatCard title="Patients Hospitalisés" iconSrc="/icon/hospitalization.svg"
                  value={hospitalization?.patients_count ?? 0}
                  icon={<HospitalIcon />} color="#0891b2" loading={loading}
                  subtitle="Sur la période sélectionnée" />
              </Grid>
              <Grid item xs={6} md={4}>
                <StatCard title="Durée Moyenne Séjour"
                  value={`${hospitalization?.avg_stay_days ?? 0} j`}
                  icon={<ClockIcon />} color="#0891b2" loading={loading}
                  subtitle="Sorties sur la période" />
              </Grid>
              <Grid item xs={12} md={4}>
                <StatCard title="Lits Occupés"
                  value={hospitalization?.beds_occupied ?? 0}
                  icon={<HospitalIcon />} color="#0891b2" loading={loading}
                  subtitle="Actuellement (temps réel)" />
              </Grid>
            </Grid>

            <Grid container spacing={3}>
              {/* Revenue by activity - pie + table */}
              <Grid item xs={12} md={5}>
                <Paper elevation={0} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, height: '100%' }}>
                  <SectionTitle>CA par Activité</SectionTitle>
                  {loading ? <CircularProgress size={32} /> : mergedActivity.length > 0 ? (
                    <>
                      <ResponsiveContainer width="100%" height={220}>
                        <PieChart>
                          <Pie isAnimationActive={false} data={mergedActivity.map(a => ({ name: a._label || getActivityLabel(a.activity_type), value: parseFloat(a.revenue || 0) }))}
                            cx="50%" cy="50%" outerRadius={80} dataKey="value" label={({ percent }) => `${(percent * 100).toFixed(0)}%`}
                            labelLine={true}>
                            {mergedActivity.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                          </Pie>
                          <Tooltip formatter={v => formatCurrency(v)} />
                        </PieChart>
                      </ResponsiveContainer>
                      <TableContainer>
                        <Table size="small">
                          <TableHead>
                            <TableRow>
                              <TableCell>Activité</TableCell>
                              <TableCell align="right">CA</TableCell>
                              <TableCell align="right">Items</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {mergedActivity.map((a, i) => (
                              <TableRow key={i}>
                                <TableCell>
                                  <Box display="flex" alignItems="center" gap={1}>
                                    <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: COLORS[i % COLORS.length] }} />
                                    {a._label || getActivityLabel(a.activity_type)}
                                  </Box>
                                </TableCell>
                                <TableCell align="right">{formatCurrency(a.revenue)}</TableCell>
                                <TableCell align="right">{a.count}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </TableContainer>
                    </>
                  ) : (
                    <Typography color="text.secondary" variant="body2">Aucune donnée sur la période</Typography>
                  )}
                </Paper>
              </Grid>

              {/* Lab sub-categories */}
              <Grid item xs={12} md={7}>
                <Paper elevation={0} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, height: '100%' }}>
                  <Box display="flex" alignItems="center" justifyContent="space-between" mb={2}>
                    <Typography variant="h6" fontWeight="700" mt={1}>CA Laboratoire par Catégorie</Typography>
                    <Chip label={formatCurrency(labServiceData?.total_revenue || 0)} variant="outlined" size="small" />
                  </Box>
                  {loading ? <CircularProgress size={32} /> : (
                    <>
                      <Box mb={2}>
                        <QuickLink title="Voir détail des revenus par service" iconSrc="/icon/analysis.png" description="Analyse complète par service/produit"
                          icon={<ChartIcon />} color="#2563eb" to={`/healthcare/analytics/revenue?start_date=${dateRange.start_date}&end_date=${dateRange.end_date}`} navigate={navigate} />
                      </Box>
                      {labCategories.length > 0 ? (() => {
                        const totalLab = labCategories.reduce((s, x) => s + parseFloat(x.revenue || 0), 0);
                        const subcontractRev = subcontractingInfo.revenue || 0;
                        return (
                          <TableContainer>
                            <Table size="small">
                              <TableHead>
                                <TableRow>
                                  <TableCell>Catégorie</TableCell>
                                  <TableCell align="right">CA</TableCell>
                                  <TableCell align="right">Actes</TableCell>
                                  <TableCell align="right">%</TableCell>
                                </TableRow>
                              </TableHead>
                              <TableBody>
                                {labCategories.map((c, i) => {
                                  const pct = totalLab > 0 ? ((parseFloat(c.revenue || 0) / totalLab) * 100).toFixed(1) : '0';
                                  return (
                                    <TableRow key={i}>
                                      <TableCell>{c.category_name}</TableCell>
                                      <TableCell align="right">{formatCurrency(c.revenue)}</TableCell>
                                      <TableCell align="right">{c.count}</TableCell>
                                      <TableCell align="right">
                                        <Box display="flex" alignItems="center" gap={1}>
                                          <LinearProgress variant="determinate" value={parseFloat(pct)} sx={{ width: 40, height: 6, borderRadius: 3 }} />
                                          {pct}%
                                        </Box>
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                                {subcontractRev > 0 && (
                                  <TableRow sx={{ bgcolor: 'action.hover' }}>
                                    <TableCell sx={{ color: 'text.secondary', fontStyle: 'italic' }}>dont Sous-traitance</TableCell>
                                    <TableCell align="right" sx={{ color: 'text.secondary', fontStyle: 'italic' }}>{formatCurrency(subcontractRev)}</TableCell>
                                    <TableCell align="right" sx={{ color: 'text.secondary', fontStyle: 'italic' }}>{subcontractingInfo.count || 0}</TableCell>
                                    <TableCell align="right" sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
                                      {totalLab > 0 ? ((subcontractRev / totalLab) * 100).toFixed(1) : '0'}%
                                    </TableCell>
                                  </TableRow>
                                )}
                              </TableBody>
                            </Table>
                          </TableContainer>
                        );
                      })() : (
                        <Typography color="text.secondary" variant="body2">
                          Aucune catégorie labo identifiée sur la période.
                        </Typography>
                      )}
                    </>
                  )}
                </Paper>
              </Grid>
            </Grid>

            {/* CA Pharmacie & médicaments par catégorie */}
            {(loading || pharmacyRevenue > 0) && (
              <Grid container spacing={3} mt={1}>
                <Grid item xs={12}>
                  <Paper elevation={0} sx={{ p: { xs: 1.5, sm: 2 }, border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
                    <Box display="flex" alignItems="center" justifyContent="space-between" mb={2}>
                      <SectionTitle>CA Pharmacie & médicaments — par Catégorie</SectionTitle>
                      <Chip label={formatCurrency(pharmacyTotalRevenue || pharmacyRevenue)} variant="outlined" size="small" />
                    </Box>
                    {loading ? <CircularProgress size={32} /> : pharmacyCategories.length > 0 ? (
                      <TableContainer>
                        <Table size="small">
                          <TableHead>
                            <TableRow>
                              <TableCell>Catégorie</TableCell>
                              <TableCell align="right">Qté</TableCell>
                              <TableCell align="right">CA</TableCell>
                              <TableCell align="right">%</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {pharmacyCategories.map((c, i) => {
                              const total = pharmacyTotalRevenue || pharmacyRevenue;
                              const pct = total > 0 ? ((parseFloat(c.revenue || 0) / total) * 100).toFixed(1) : '0';
                              return (
                                <TableRow key={i}>
                                  <TableCell>
                                    <Box display="flex" alignItems="center" gap={1}>
                                      <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: COLORS[i % COLORS.length], flexShrink: 0 }} />
                                      <Typography variant="caption">{c.category_name || '—'}</Typography>
                                    </Box>
                                  </TableCell>
                                  <TableCell align="right"><Typography variant="caption">{c.count}</Typography></TableCell>
                                  <TableCell align="right"><Typography variant="caption">{formatCurrency(c.revenue)}</Typography></TableCell>
                                  <TableCell align="right"><Typography variant="caption" color="text.secondary">{pct}%</Typography></TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </TableContainer>
                    ) : (
                      <Typography color="text.secondary" variant="body2">Aucune vente pharmacie/médicaments sur la période.</Typography>
                    )}
                  </Paper>
                </Grid>
              </Grid>
            )}

            {/* Soins / Chirurgie / Hosp. — masqué si aucune catégorie */}
            {servicesCategories.length > 0 && (
              <Grid container spacing={3} mt={1}>
                <Grid item xs={12}>
                  <Paper elevation={0} sx={{ p: { xs: 1.5, sm: 2 }, border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
                    <Box display="flex" alignItems="center" justifyContent="space-between" mb={2}>
                      <SectionTitle>CA Soins / Petite Chirurgie / Hospitalisation — par Catégorie</SectionTitle>
                      <Chip label={formatCurrency(servicesTotalRevenue)} variant="outlined" size="small" />
                    </Box>
                    {loading ? <CircularProgress size={32} /> : servicesCategories.length > 0 ? (
                      <TableContainer>
                        <Table size="small">
                          <TableHead>
                            <TableRow>
                              <TableCell>Catégorie</TableCell>
                              <TableCell align="right">Qté</TableCell>
                              <TableCell align="right">CA</TableCell>
                              <TableCell align="right">%</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {servicesCategories.map((c, i) => {
                              const pct = servicesTotalRevenue > 0 ? ((parseFloat(c.revenue || 0) / servicesTotalRevenue) * 100).toFixed(1) : '0';
                              return (
                                <TableRow key={i}>
                                  <TableCell>
                                    <Box display="flex" alignItems="center" gap={1}>
                                      <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: COLORS[i % COLORS.length], flexShrink: 0 }} />
                                      <Typography variant="caption">{c.category_name || '—'}</Typography>
                                    </Box>
                                  </TableCell>
                                  <TableCell align="right"><Typography variant="caption">{c.count}</Typography></TableCell>
                                  <TableCell align="right"><Typography variant="caption">{formatCurrency(c.revenue)}</Typography></TableCell>
                                  <TableCell align="right"><Typography variant="caption" color="text.secondary">{pct}%</Typography></TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </TableContainer>
                    ) : (
                      <Typography color="text.secondary" variant="body2">
                        Aucune facturation soins/chirurgie sur la période. Utilisez le type "Soins / Petite chirurgie / Hospitalisation" lors de la création de factures pour ce flux.
                      </Typography>
                    )}
                  </Paper>
                </Grid>
              </Grid>
            )}
          </>
        )}

        {/* ── TAB 2 : LABORATOIRE ── */}
        {tabValue === 2 && (
          <>
            <Grid container spacing={{ xs: 1.5, sm: 2, md: 3 }} mb={3}>
              <Grid item xs={12} md={6}>
                <LabOrdersStatusWidget dateRange={dateRange} />
              </Grid>
              <Grid item xs={12} md={6}>
                <LabTurnaroundWidget dateRange={dateRange} />
              </Grid>
            </Grid>

            {/* Stage timing */}
            <Paper elevation={0} sx={{ p: { xs: 1.5, sm: 2 }, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, mb: 3 }}>
              <SectionTitle>Délais par Étape du Processus Labo</SectionTitle>
              {loading ? <CircularProgress size={32} /> : labStageData ? (
                <>
                  <Typography variant="caption" color="text.secondary" mb={2} display="block">
                    Basé sur {labStageData.total_orders} ordres labo — {labStageData.start_date} → {labStageData.end_date}
                  </Typography>
                  <Grid container spacing={2}>
                    {(labStageData.stages || []).map((stage, i) => (
                      <Grid item xs={6} sm={6} md={3} key={stage.key}>
                        <Paper elevation={0} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, textAlign: 'center' }}>
                          <Box sx={{ width: 40, height: 40, borderRadius: '50%', bgcolor: alpha(COLORS[i % COLORS.length], 0.12), color: COLORS[i % COLORS.length], display: 'flex', alignItems: 'center', justifyContent: 'center', mx: 'auto', mb: 1 }}>
                            <ClockIcon sx={{ fontSize: 20 }} />
                          </Box>
                          <Typography variant="caption" color="text.secondary" display="block">{stage.label}</Typography>
                          <Typography variant="h5" fontWeight="700" color={COLORS[i % COLORS.length]}>
                            {formatHours(stage.avg_hours)}
                          </Typography>
                          <Typography variant="caption" color="text.disabled">{stage.count} ordres</Typography>
                        </Paper>
                      </Grid>
                    ))}
                  </Grid>
                </>
              ) : (
                <Typography color="text.secondary" variant="body2">Aucune donnée disponible</Typography>
              )}
            </Paper>

            <Grid container spacing={2}>
              <Grid item xs={12} md={6}>
                <QuickLink title="Statut des Examens par Patient" description="Détail par patient et statut"
                  icon={<ScienceIcon />} color="#ef4444" to="/healthcare/analytics/exam-status" navigate={navigate} />
              </Grid>
              <Grid item xs={12} md={6}>
                <QuickLink title="Types d'Examens" description="Répartition et fréquence"
                  icon={<AssessmentIcon />} color="#f59e0b" to="/healthcare/analytics/exam-types" navigate={navigate} />
              </Grid>
              <Grid item xs={12} md={6}>
                <QuickLink title="File d'Attente Labo (Temps Réel)" iconSrc="/icon/laboratory.svg" description="Gestion des prélèvements en cours"
                  icon={<ScheduleIcon />} color="#10b981" to="/healthcare/laboratory" navigate={navigate} />
              </Grid>
              <Grid item xs={12} md={6}>
                <QuickLink title="Analyse Prescripteurs" iconSrc="/icon/analysis.png" description="Revenus, commissions et quote-parts"
                  icon={<PeopleIcon />} color="#7c3aed" to="/healthcare/analytics/prescribers" navigate={navigate} />
              </Grid>
            </Grid>
          </>
        )}

        {/* ── TAB 3 : PATIENTS & DÉMOGRAPHIE ── */}
        {tabValue === 3 && (() => {
          const dailyCounts = patientActivityData?.daily_counts || [];
          const patientDetails = patientActivityData?.patient_details || [];

          // Keep only days with at least 1 patient
          const chartData = dailyCounts
            .filter(d => d.total > 0)
            .map(d => ({ ...d, _fullDate: d.date, date: d.date.slice(5) }));

          const ACT_CONFIG = [
            { key: 'consultation', label: 'Consultation', color: '#2563eb', icon: <MedicalIcon sx={{ fontSize: 14 }} /> },
            { key: 'labo', label: 'Laboratoire', color: '#10b981', icon: <BiotechIcon sx={{ fontSize: 14 }} /> },
            { key: 'pharmacie', label: 'Pharmacie', color: '#f59e0b', icon: <PharmacyIcon sx={{ fontSize: 14 }} /> },
            { key: 'soins', label: 'Soins', color: '#8b5cf6', icon: <SoinsIcon sx={{ fontSize: 14 }} /> },
            { key: 'sous_traitance', label: 'Sous-traitance', color: '#ef4444', icon: <SubcontractIcon sx={{ fontSize: 14 }} /> },
          ];

          // selectedDay : full date string YYYY-MM-DD (from original dailyCounts, not sliced)
          const selectedDayPatients = selectedDay
            ? patientDetails.filter(p => p.date === selectedDay)
            : [];

          const handleChartClick = (data) => {
            if (!data?.activePayload?.length) return;
            // _fullDate is stored directly in chartData entries
            const fullDate = data.activePayload[0]?.payload?._fullDate;
            if (fullDate) setSelectedDay(fullDate === selectedDay ? '' : fullDate);
          };

          const avgCost = patientActivityData?.avg_cost_per_patient || 0;
          const totalRevExclSub = patientActivityData?.total_revenue_excl_sub || 0;
          const billedPatients = patientActivityData?.billed_patients || 0;
          const totalUnique = patientActivityData?.total_unique_patients || 0;
          const analysesRecues = patientActivityData?.analyses_recues || 0;
          const analysesRecuesSource = patientActivityData?.analyses_recues_by_source || [];

          return (
            <>
              {/* ── KPI : patients et coût moyen (montants réservés à qui voit les analyses) ── */}
              <Grid container spacing={2} mb={3}>
                <Grid item xs={12} sm={4}>
                  <StatCard title="Patients uniques" value={totalUnique} icon={<PeopleIcon />} loading={loading} />
                </Grid>
                {canSeeRevenue && (
                  <Grid item xs={12} sm={4}>
                    <StatCard title="CA hors sous-traitance" value={formatCurrency(totalRevExclSub)} icon={<MoneyIcon />}
                      loading={loading} subtitle={`${billedPatients} patients facturés`} />
                  </Grid>
                )}
                {canSeeRevenue && (
                  <Grid item xs={12} sm={4}>
                    <StatCard title="Coût moyen par patient" value={formatCurrency(avgCost)} icon={<MoneyIcon />}
                      loading={loading} subtitle="Hors sous-traitance labo" />
                  </Grid>
                )}
              </Grid>

              {/* ── Info sous-traitance reçue ── */}
              {analysesRecues > 0 && (
                <Box mb={2} px={2} py={1.5} sx={{ border: '1px solid', borderColor: 'info.light', borderRadius: 1.5, bgcolor: t => alpha(t.palette.info.main, 0.05), display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography variant="body2" color="info.dark">
                    <strong>{analysesRecues} analyse{analysesRecues > 1 ? 's' : ''}</strong> reçue{analysesRecues > 1 ? 's' : ''} de laboratoires externes (non comptabilisée{analysesRecues > 1 ? 's' : ''} dans nos patients)
                    {analysesRecuesSource.length > 0 && ` — ${analysesRecuesSource.map(s => `${s.subcontractor_patient__subcontractor__name || 'Inconnu'} (${s.count})`).join(', ')}`}
                  </Typography>
                </Box>
              )}

              {/* ── Graphe évolution journalière ── */}
              <Paper elevation={0} sx={{ p: { xs: 1.5, sm: 2 }, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, mb: 3 }}>
                <Box display="flex" alignItems="center" gap={1} mb={1}>
                  <SectionTitle>Évolution du nombre de patients par jour</SectionTitle>
                  {selectedDay && (
                    <Chip
                      label={`Jour sélectionné : ${new Date(selectedDay).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}`}
                      color="primary" size="small" onDelete={() => setSelectedDay('')}
                      sx={{ ml: 1 }}
                    />
                  )}
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 2 }}>
                  Cliquez sur un jour pour voir le détail des patients
                </Typography>
                {loading ? <CircularProgress size={32} /> : chartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart data={chartData} margin={{ top: 24, right: 10, left: 0, bottom: 5 }}
                      onClick={handleChartClick} style={{ cursor: 'pointer' }}
                      barCategoryGap="20%">
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={formatAxisDate} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} width={28} />
                      <Tooltip
                        formatter={(value, name) => value > 0 ? [value, ACT_CONFIG.find(a => a.key === name)?.label || (name === 'total' ? 'Total' : name)] : null}
                        labelFormatter={label => {
                          const found = chartData.find(d => d.date === label);
                          return found ? new Date(found._fullDate).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : label;
                        }}
                        filterNull
                      />
                      <Legend formatter={name => ACT_CONFIG.find(a => a.key === name)?.label || (name === 'total' ? 'Total' : name)} />
                      {/* Total bar (stacked background) */}
                      <Bar isAnimationActive={false} dataKey="total" fill="#e2e8f0" name="total" radius={[3, 3, 0, 0]}>
                        <LabelList dataKey="total" position="top" style={{ fontSize: 11, fontWeight: 700, fill: '#1e293b' }}
                          formatter={v => v > 0 ? v : ''} />
                      </Bar>
                      {ACT_CONFIG.map(a => (
                        <Bar isAnimationActive={false} key={a.key} dataKey={a.key} fill={a.color} name={a.key} radius={[2, 2, 0, 0]}>
                          <LabelList dataKey={a.key} position="top" style={{ fontSize: 10, fill: a.color, fontWeight: 600 }}
                            formatter={v => v > 0 ? v : ''} />
                        </Bar>
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <Typography color="text.secondary" variant="body2">Aucune donnée pour la période</Typography>
                )}
              </Paper>

              {/* ── Détail du jour sélectionné ── */}
              {selectedDay && (
                <Paper elevation={0} sx={{ p: 2, border: '2px solid', borderColor: 'primary.main', borderRadius: 1.5, mb: 3 }}>
                  <Box display="flex" alignItems="center" gap={1} mb={2}>
                    <PersonSearchIcon color="primary" />
                    <Typography variant="h6" fontWeight="700">
                      Patients du {new Date(selectedDay).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                    </Typography>
                    <Chip label={`${selectedDayPatients.length} patient${selectedDayPatients.length > 1 ? 's' : ''}`} color="primary" size="small" />
                  </Box>
                  {selectedDayPatients.length > 0 ? (
                    <TableContainer>
                      <Table size="small">
                        <TableHead>
                          <TableRow>
                            <TableCell sx={{ fontWeight: 700 }}>Patient</TableCell>
                            {ACT_CONFIG.map(a => (
                              <TableCell key={a.key} align="center" sx={{ fontWeight: 700 }}>
                                <Box display="flex" alignItems="center" justifyContent="center" gap={0.5} sx={{ color: a.color }}>
                                  {a.icon}
                                  <Typography variant="caption" sx={{ fontSize: 11, color: a.color, fontWeight: 700 }}>{a.label}</Typography>
                                </Box>
                              </TableCell>
                            ))}
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {selectedDayPatients.map((row, i) => (
                            <TableRow key={i} hover>
                              <TableCell>
                                <Typography variant="body2" fontWeight="500">{row.patient_name}</Typography>
                              </TableCell>
                              {ACT_CONFIG.map(a => (
                                <TableCell key={a.key} align="center">
                                  {row[a.key] ? (
                                    <Box sx={{ color: a.color, display: 'flex', justifyContent: 'center' }}>
                                      <CheckCircleIcon sx={{ fontSize: 18 }} />
                                    </Box>
                                  ) : (
                                    <Typography variant="caption" color="text.disabled">—</Typography>
                                  )}
                                </TableCell>
                              ))}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  ) : (
                    <Typography color="text.secondary" variant="body2">Aucun patient ce jour-là</Typography>
                  )}
                </Paper>
              )}

              {/* ── Démographie (anciens graphiques) ── */}
              <Grid container spacing={3}>
                <Grid item xs={12} md={5}>
                  <Paper elevation={0} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, height: '100%' }}>
                    <SectionTitle>Répartition par Genre</SectionTitle>
                    {loading ? <CircularProgress size={32} /> : genderData.length > 0 ? (
                      <ResponsiveContainer width="100%" height={220}>
                        <PieChart>
                          <Pie isAnimationActive={false} data={genderData} cx="50%" cy="50%" outerRadius={80} dataKey="value"
                            label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                            {genderData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                          </Pie>
                          <Tooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <Typography color="text.secondary" variant="body2">Aucune donnée</Typography>
                    )}
                  </Paper>
                </Grid>
                <Grid item xs={12} md={7}>
                  <Paper elevation={0} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, height: '100%' }}>
                    <SectionTitle>Répartition par Tranche d'Âge</SectionTitle>
                    {loading ? <CircularProgress size={32} /> : ageData.length > 0 ? (
                      <ResponsiveContainer width="100%" height={220}>
                        <BarChart data={ageData} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                          <XAxis type="number" tick={{ fontSize: 11 }} />
                          <YAxis dataKey="name" type="category" width={80} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Bar isAnimationActive={false} dataKey="count" fill="#2563eb" name="Patients" radius={[0, 3, 3, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <Typography color="text.secondary" variant="body2">Aucune donnée</Typography>
                    )}
                  </Paper>
                </Grid>
                {demographicsData?.by_gender?.length > 0 && (
                  <Grid item xs={12}>
                    <Paper elevation={0} sx={{ p: { xs: 1.5, sm: 2 }, border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
                      <Box display="flex" alignItems="center" gap={2} mb={2}>
                        <Typography variant="h6" fontWeight="700" mt={1}>Détail Démographique</Typography>
                      </Box>
                      <TableContainer>
                        <Table size="small">
                          <TableHead>
                            <TableRow>
                              <TableCell>Genre</TableCell>
                              <TableCell align="right">Patients</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {demographicsData.by_gender.map((row, i) => (
                              <TableRow key={i}>
                                <TableCell>{row.gender === 'M' ? 'Homme' : row.gender === 'F' ? 'Femme' : 'Non spécifié'}</TableCell>
                                <TableCell align="right">{row.count}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </TableContainer>
                    </Paper>
                  </Grid>
                )}
              </Grid>
            </>
          );
        })()}

        {/* ── TAB 4 : STOCK & ALERTES ── */}
        {tabValue === 4 && (
          <>
            <Grid container spacing={{ xs: 1.5, sm: 2, md: 3 }} mb={3}>
              <Grid item xs={6} sm={6} md={3}>
                <StatCard title="Produits Stock Bas"
                  value={inventoryStats.low_stock_count || 0}
                  icon={<WarningIcon />} color="#f59e0b"
                  onClick={() => navigate('/inventory/analytics/reorder')} loading={loading} />
              </Grid>
              <Grid item xs={6} sm={6} md={3}>
                <StatCard title="Produits Épuisés"
                  value={inventoryStats.out_of_stock || 0}
                  icon={<WarningIcon />} color="#ef4444"
                  onClick={() => navigate('/inventory/analytics/at-risk')} loading={loading} />
              </Grid>
              <Grid item xs={6} sm={6} md={3}>
                <StatCard title="Lots Expirants"
                  value={stockData.expiring_batches || 0}
                  icon={<ScheduleIcon />} color="#ef4444"
                  onClick={() => navigate('/inventory/analytics/at-risk')} loading={loading} />
              </Grid>
              <Grid item xs={6} sm={6} md={3}>
                <StatCard title="Valeur Stock" iconSrc="/icon/product.png"
                  value={formatCurrency(inventoryStats.inventory_value)}
                  icon={<MoneyIcon />} color="#2563eb"
                  onClick={() => navigate('/inventory/analytics')} loading={loading} />
              </Grid>
            </Grid>

            <Box mb={3}>
              <BatchAlertCard days={30} />
            </Box>

            <SectionTitle>Analyses Détaillées Stock</SectionTitle>
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}>
                <QuickLink title="Analyse Wilson QEC" description="Quantité économique de commande"
                  icon={<CalcIcon />} color="#2563eb" to="/inventory/analytics/wilson-eoq" navigate={navigate} />
              </Grid>
              <Grid item xs={12} md={6}>
                <QuickLink title="Restockage Prédictif" description="Anticipation des ruptures"
                  icon={<ShippingIcon />} color="#ef4444" to="/inventory/analytics/predictive-restock" navigate={navigate} />
              </Grid>
              <Grid item xs={12} md={6}>
                <QuickLink title="Statistiques Consommation" description="Tendances par produit"
                  icon={<ChartIcon />} color="#10b981" to="/inventory/analytics/consumption" navigate={navigate} />
              </Grid>
              <Grid item xs={12} md={6}>
                <QuickLink title="Réapprovisionnement" description="Produits à commander"
                  icon={<InventoryIcon />} color="#f59e0b" to="/inventory/analytics/reorder" navigate={navigate} />
              </Grid>
              <Grid item xs={12} md={6}>
                <QuickLink title="Risque Rupture Stock" description="Analyse des risques"
                  icon={<WarningIcon />} color="#ef4444" to="/inventory/analytics/stockout-risk" navigate={navigate} />
              </Grid>
              <Grid item xs={12} md={6}>
                <QuickLink title="Mouvements de Stock" description="Historique entrées/sorties"
                  icon={<TrendingUpIcon />} color="#8b5cf6" to="/inventory/analytics/movements" navigate={navigate} />
              </Grid>
              <Grid item xs={12} md={6}>
                <QuickLink title="Analyse des Marges" description="Marge totale · Taux de marge · Taux de marque"
                  icon={<TrendingUpIcon />} color="#059669" to="/inventory/analytics/margin" navigate={navigate} />
              </Grid>
            </Grid>
          </>
        )}
      </Box>
    </Box>
  );
};

export default Dashboard;
