import React, { useState, useEffect, useCallback } from 'react';
import { Box, Button, Card, CardContent, Grid, Typography, Chip, IconButton, Avatar, Tabs, LinearProgress, Tooltip, Badge, Divider, Dialog, DialogTitle, DialogContent, DialogActions, useTheme, useMediaQuery, Checkbox, List, ListItem, ListItemButton, ListItemIcon, ListItemText, Alert, CircularProgress } from '@mui/material';
import { SafeTab } from '../../../components/safe';
import {
    Add as AddIcon,
    Refresh as RefreshIcon,
    AccessTime as WaitingIcon,
    CheckCircle as CompletedIcon,
    PlayArrow as InProgressIcon,
    Science as LabIcon,
    List as ListIcon,
    MenuBook as CatalogIcon,
    Colorize as CollectIcon,
    Biotech as AnalyzeIcon,
    Send as DeliverIcon,
    Schedule as ClockIcon,
    Warning as WarningIcon,
    Person as PersonIcon,
    ArrowForward as ArrowIcon,
    LocalFireDepartment as FireIcon,
    Timer as TimerIcon,
    DeleteOutline as DeleteIcon,
    SwapHoriz as SubcontractedIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import laboratoryAPI from '../../../services/laboratoryAPI';
import { formatDate, formatTime } from '../../../utils/formatters';
import useAutoRefresh from '../../../hooks/useAutoRefresh';
import { StatTile, EmptyState } from '../../../components/healthcare/HealthUI';
import useCurrentUser from '../../../hooks/useCurrentUser';

// ── Helpers ──

const formatWaitTime = (minutes) => {
    if (!minutes || minutes <= 0) return '< 1 min';
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hours < 24) return mins > 0 ? `${hours}h ${mins}min` : `${hours}h`;
    const days = Math.floor(hours / 24);
    const remainHours = hours % 24;
    return remainHours > 0 ? `${days}j ${remainHours}h` : `${days}j`;
};

const getWaitColor = (minutes) => {
    if (minutes < 30) return '#10b981';      // green
    if (minutes < 60) return '#f59e0b';      // amber
    if (minutes < 120) return '#ef4444';     // red
    return '#991b1b';                         // dark red
};

const getWaitBgColor = (minutes) => {
    if (minutes < 30) return '#ecfdf5';
    if (minutes < 60) return '#fffbeb';
    if (minutes < 120) return '#fef2f2';
    return '#fef2f2';
};

const getWaitSeverity = (minutes) => {
    if (minutes < 30) return 'normal';
    if (minutes < 60) return 'warning';
    return 'critical';
};

const priorityConfig = {
    routine: { label: 'Routine', color: 'default', icon: null },
    urgent: { label: 'Urgent', color: 'warning', icon: <WarningIcon fontSize="small" /> },
    stat: { label: 'STAT', color: 'error', icon: <FireIcon fontSize="small" /> },
};

const statusLabels = {
    pending: 'En attente',
    sample_collected: 'Prélevé',
    in_progress: 'En analyse',
    completed: 'Résultats saisis',
    results_ready: 'Validé',
};

const statusColors = {
    pending: 'warning',
    sample_collected: 'info',
    in_progress: 'info',
    completed: 'primary',
    results_ready: 'success',
};

// État réel de la commande, indépendant par test (apps/laboratory/serializers.py
// LabOrderListSerializer.get_progress_state) — remplace le simple `order.status`
// qui ne suffit plus une fois qu'un test peut avancer sans attendre les autres.
const PROGRESS_STATE_INFO = {
    not_started: { label: 'Non commencé', color: 'default' },
    partially_collected: { label: 'Prélèvement partiel', color: 'warning' },
    ready_to_analyze: { label: 'Prêt à analyser', color: 'info' },
    partially_resulted: { label: 'Analyse partielle', color: 'info' },
    awaiting_validation: { label: 'En attente de validation', color: 'primary' },
    validated: { label: 'Validé', color: 'success' },
    results_delivered: { label: 'Résultats remis', color: 'success' },
    cancelled: { label: 'Annulé', color: 'error' },
};
const getProgressStateInfo = (order) => PROGRESS_STATE_INFO[order.progress_state] || { label: statusLabels[order.status] || order.status, color: statusColors[order.status] || 'default' };

// État individuel de chaque test dans une commande (prélèvement / résultat / validation partiels)
const itemStatusConfig = {
    pending: { label: 'En attente', color: '#9ca3af', bg: '#f3f4f6' },
    collected: { label: 'Prélevé', color: '#2563eb', bg: '#eff6ff' },
    result_entered: { label: 'Résultat saisi', color: '#f59e0b', bg: '#fffbeb' },
    verified: { label: 'Validé', color: '#10b981', bg: '#ecfdf5' },
};

// ── Stat Card ──

const StatCard = ({ title, value, color, subtitle }) => (
    <StatTile label={title} value={value} hint={subtitle} tone={color} />
);

// ── Queue Order Card (single row in queue) ──

const QueueOrderCard = ({ order, position, onAction, onCollect, actionLoading, onNavigate, onDelete, isAdmin, isMobile }) => {
    const waitMinutes = order.wait_minutes || 0;
    const waitColor = getWaitColor(waitMinutes);
    const waitBg = getWaitBgColor(waitMinutes);
    const severity = getWaitSeverity(waitMinutes);
    const pConfig = priorityConfig[order.priority] || priorityConfig.routine;

    const getActionButton = () => {
        switch (order.status) {
            case 'pending':
                return (
                    <Button
                        variant="contained"
                        size="small"
                        startIcon={<CollectIcon />}
                        onClick={(e) => { e.stopPropagation(); onCollect(order); }}
                        disabled={actionLoading === order.id}
                        
                    >
                        Prélever
                    </Button>
                );
            case 'sample_collected':
                return (
                    <Button
                        variant="contained"
                        size="small"
                        startIcon={<AnalyzeIcon />}
                        onClick={(e) => { e.stopPropagation(); onAction(order.id, 'start_processing'); }}
                        disabled={actionLoading === order.id}
                        
                    >
                        Démarrer l'analyse
                    </Button>
                );
            case 'in_progress':
            case 'completed':
                return (
                    <Button
                        variant="contained"
                        size="small"
                        color="primary"
                        startIcon={<ArrowIcon />}
                        onClick={(e) => { e.stopPropagation(); onNavigate(order.id); }}
                        
                    >
                        Saisir les résultats
                    </Button>
                );
            case 'results_ready':
                return (
                    <Button
                        variant="contained"
                        size="small"
                        startIcon={<DeliverIcon />}
                        onClick={(e) => { e.stopPropagation(); onAction(order.id, 'deliver'); }}
                        disabled={actionLoading === order.id}
                        
                    >
                        Remettre
                    </Button>
                );
            default:
                return null;
        }
    };

    return (
        <Card
            variant="outlined"
            onClick={() => onNavigate(order.id)}
            sx={{
                mb: 1,
                cursor: 'pointer',
                borderRadius: 1.5,
                borderLeft: 3,
                borderLeftColor: waitColor,
                bgcolor: 'background.paper',
                transition: 'border-color .15s ease, background-color .15s ease',
                '&:hover': { bgcolor: 'action.hover' },
            }}
        >
            <CardContent sx={{ py: 1.5, px: isMobile ? 1.5 : 2, '&:last-child': { pb: 1.5 } }}>
                {isMobile ? (
                    /* ── Mobile layout ── */
                    <Box>
                        {/* Top row: position + patient name + wait badge */}
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                            <Avatar sx={{ width: 28, height: 28, bgcolor: 'grey.100', color: 'text.secondary', fontSize: '0.75rem', fontWeight: 600, flexShrink: 0, borderRadius: 1 }}>
                                {position}
                            </Avatar>
                            <Typography variant="body2" fontWeight="700" noWrap sx={{ flex: 1 }}>
                                {order.patient_name}
                            </Typography>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.3 }}>
                                <TimerIcon sx={{ fontSize: 13, color: waitColor }} />
                                <Typography variant="caption" fontWeight="700" sx={{ color: waitColor }}>
                                    {formatWaitTime(waitMinutes)}
                                </Typography>
                            </Box>
                        </Box>
                        {/* Middle row: order number + tests + status */}
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap', mb: 0.8, pl: 4.5 }}>
                            <Typography variant="caption" color="text.secondary">{order.order_number}</Typography>
                            <Typography variant="caption" color="text.secondary">·</Typography>
                            <Typography variant="caption" color="text.secondary">{order.tests_count || 0} test(s)</Typography>
                            {order.tests_progress?.total > 0 && (
                                <Chip
                                    label={`${order.tests_progress.verified}/${order.tests_progress.total} validés`}
                                    size="small"
                                    sx={{
                                        height: 18, fontSize: '0.65rem', fontWeight: 700,
                                        bgcolor: order.tests_progress.percent === 100 ? '#ecfdf5' : '#eff6ff',
                                        color: order.tests_progress.percent === 100 ? '#10b981' : '#2563eb',
                                    }}
                                />
                            )}
                            {pConfig.icon && (
                                <Chip icon={pConfig.icon} label={pConfig.label} size="small" color={pConfig.color} sx={{ fontWeight: 600, height: 18, fontSize: '0.65rem' }} />
                            )}
                            <Chip label={getProgressStateInfo(order).label} size="small" color={getProgressStateInfo(order).color} sx={{ fontWeight: 600, height: 18, fontSize: '0.65rem' }} />
                        </Box>
                        {/* Action row */}
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 4.5 }}>
                            <Box sx={{ flex: 1 }}>{getActionButton()}</Box>
                            {isAdmin && (
                                <IconButton size="small" color="error" onClick={(e) => { e.stopPropagation(); onDelete(order); }}>
                                    <DeleteIcon fontSize="small" />
                                </IconButton>
                            )}
                        </Box>
                    </Box>
                ) : (
                    /* ── Desktop layout ── */
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        {/* Position number */}
                        <Avatar sx={{ width: 28, height: 28, bgcolor: 'grey.100', color: 'text.secondary', fontSize: '0.75rem', fontWeight: 600, borderRadius: 1 }}>
                            {position}
                        </Avatar>

                        {/* Patient info */}
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <Typography variant="body2" fontWeight={600} noWrap>
                                    {order.patient_name}
                                </Typography>
                                {pConfig.icon && (
                                    <Chip icon={pConfig.icon} label={pConfig.label} size="small" color={pConfig.color} sx={{ fontWeight: 600, height: 22 }} />
                                )}
                                {order.is_subcontracted && (
                                    <Chip icon={<SubcontractedIcon sx={{ fontSize: '14px !important' }} />} label={order.subcontractor_name || 'Sous-traité'} size="small" variant="outlined" sx={{ height: 22, fontSize: '0.7rem' }} />
                                )}
                            </Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 0.3 }}>
                                <Typography variant="caption" color="text.secondary">{order.order_number}</Typography>
                                <Typography variant="caption" color="text.secondary">{order.tests_count || 0} test(s)</Typography>
                                {order.items?.slice(0, 3).map(item => {
                                    const cfg = itemStatusConfig[item.item_status] || itemStatusConfig.pending;
                                    return (
                                        <Tooltip key={item.id} title={cfg.label}>
                                            <Chip
                                                label={item.lab_test_name || item.test_name}
                                                size="small"
                                                sx={{ height: 20, fontSize: '0.7rem', fontWeight: 500, bgcolor: 'grey.100', color: 'text.primary', maxWidth: 220, '&::before': { content: '""', width: 6, height: 6, borderRadius: '50%', bgcolor: cfg.color, ml: 0.75, flexShrink: 0 } }}
                                            />
                                        </Tooltip>
                                    );
                                })}
                                {(order.items?.length || 0) > 3 && (
                                    <Typography variant="caption" color="text.secondary">+{order.items.length - 3}</Typography>
                                )}
                            </Box>
                        </Box>

                        {/* Avancement : tests validés */}
                        {order.tests_progress?.total > 0 && (
                            <Tooltip title={`${order.tests_progress.verified}/${order.tests_progress.total} test(s) validé(s) · ${order.tests_progress.collected} prélevé(s) · ${order.tests_progress.resulted} avec résultat`}>
                                <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.4, minWidth: 66 }}>
                                    <Typography variant="caption" fontWeight="700" color="text.secondary">
                                        {order.tests_progress.verified}/{order.tests_progress.total} validés
                                    </Typography>
                                    <LinearProgress
                                        variant="determinate"
                                        value={order.tests_progress.percent}
                                        sx={{
                                            width: 60, height: 6, borderRadius: 1.5, bgcolor: '#e5e7eb',
                                            '& .MuiLinearProgress-bar': { borderRadius: 1.5, bgcolor: order.tests_progress.percent === 100 ? '#10b981' : '#3b82f6' }
                                        }}
                                    />
                                </Box>
                            </Tooltip>
                        )}

                        {/* Wait time */}
                        <Tooltip title={`Commande créée: ${order.order_date ? formatDate(order.order_date) + ' ' + formatTime(order.order_date) : '-'}`}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 80, justifyContent: 'flex-end' }}>
                                <TimerIcon sx={{ fontSize: 15, color: waitColor }} />
                                <Typography variant="body2" fontWeight={500} sx={{ color: severity === 'critical' ? 'error.main' : 'text.primary', fontVariantNumeric: 'tabular-nums' }}>{formatWaitTime(waitMinutes)}</Typography>
                            </Box>
                        </Tooltip>

                        {/* Status chip */}
                        <Chip label={getProgressStateInfo(order).label} size="small" color={getProgressStateInfo(order).color} variant="outlined" sx={{ minWidth: 100 }} />

                        {/* Action button */}
                        <Box sx={{ minWidth: 140, textAlign: 'right' }}>{getActionButton()}</Box>

                        {/* Delete button — admin only */}
                        {isAdmin && (
                            <Tooltip title="Supprimer (admin)">
                                <IconButton size="small" color="error" onClick={(e) => { e.stopPropagation(); onDelete(order); }} sx={{ ml: 0.5 }}>
                                    <DeleteIcon fontSize="small" />
                                </IconButton>
                            </Tooltip>
                        )}
                    </Box>
                )}
            </CardContent>
        </Card>
    );
};

// ── Main Dashboard ──

const LabQueueDashboard = () => {
    const navigate = useNavigate();
    const { enqueueSnackbar } = useSnackbar();
    const { isAdmin } = useCurrentUser();
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

    const [loading, setLoading] = useState(false);
    const [stats, setStats] = useState(null);
    const [pendingOrders, setPendingOrders] = useState([]);
    const [inProgressOrders, setInProgressOrders] = useState([]);
    const [resultsOrders, setResultsOrders] = useState([]);
    const [subcontractedOrders, setSubcontractedOrders] = useState([]);
    const [tabValue, setTabValue] = useState(0);
    const [actionLoading, setActionLoading] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null); // order to confirm delete
    // Prelevement : on choisit les examens reellement preleves, on ne prend
    // jamais toute la commande d'office.
    const [prelevementCible, setPrelevementCible] = useState(null);
    const [examensChoisis, setExamensChoisis] = useState([]);
    const [prelevementEnCours, setPrelevementEnCours] = useState(false);

    const fetchData = useCallback(async () => {
        setLoading(true);
        try {
            const data = await laboratoryAPI.getTodayOrders();
            setStats(data);

            const allOrders = data.pending_orders || [];
            setPendingOrders(allOrders.filter(o => o.status === 'pending'));
            setInProgressOrders(allOrders.filter(o => ['sample_collected', 'in_progress'].includes(o.status)));
            setResultsOrders(allOrders.filter(o => ['completed', 'results_ready'].includes(o.status)));
            setSubcontractedOrders(allOrders.filter(o => o.is_subcontracted));
        } catch (error) {
            console.error('Error fetching lab data:', error);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchData();
        const interval = setInterval(fetchData, 30000); // refresh every 30s
        return () => clearInterval(interval);
    }, [fetchData]);

    // Auto-refresh when notification system detects new lab data
    useAutoRefresh('laboratory', fetchData);

    const handleAction = async (orderId, action) => {
        setActionLoading(orderId);
        try {
            await laboratoryAPI.updateStatus(orderId, { action });
            enqueueSnackbar('Statut mis à jour', { variant: 'success' });
            fetchData();
        } catch (error) {
            enqueueSnackbar('Erreur lors de la mise à jour', { variant: 'error' });
        } finally {
            setActionLoading(null);
        }
    };

    const ouvrirPrelevement = (order) => {
        const aPrelever = (order.items || []).filter((i) => i.item_status === 'pending');
        setPrelevementCible(order);
        // Tout est propose coche : le cas courant reste « on a tout preleve ».
        setExamensChoisis(aPrelever.map((i) => i.id));
    };

    const basculerExamen = (itemId) => {
        setExamensChoisis((prev) => (
            prev.includes(itemId) ? prev.filter((x) => x !== itemId) : [...prev, itemId]
        ));
    };

    const confirmerPrelevement = async () => {
        if (examensChoisis.length === 0) return;
        setPrelevementEnCours(true);
        try {
            // Un appel par examen : c'est l'endpoint de prelevement partiel, qui
            // fait aussi basculer la commande quand c'etait le dernier test.
            for (const itemId of examensChoisis) {
                await laboratoryAPI.collectItem(itemId);
            }
            enqueueSnackbar(
                examensChoisis.length + ' examen(s) prélevé(s)',
                { variant: 'success' },
            );
            setPrelevementCible(null);
            setExamensChoisis([]);
            fetchData();
        } catch (error) {
            enqueueSnackbar('Erreur lors du prélèvement', { variant: 'error' });
        } finally {
            setPrelevementEnCours(false);
        }
    };

    const handleNavigate = (orderId) => {
        navigate(`/healthcare/laboratory/${orderId}`);
    };

    const handleDeleteConfirm = async () => {
        if (!deleteTarget) return;
        try {
            await laboratoryAPI.deleteOrder(deleteTarget.id);
            enqueueSnackbar('Commande supprimée', { variant: 'success' });
            setDeleteTarget(null);
            fetchData();
        } catch {
            enqueueSnackbar('Erreur lors de la suppression', { variant: 'error' });
        }
    };

    // Calculate avg wait for pending
    const avgWaitPending = pendingOrders.length > 0
        ? Math.round(pendingOrders.reduce((sum, o) => sum + (o.wait_minutes || 0), 0) / pendingOrders.length)
        : 0;

    const maxWait = pendingOrders.length > 0
        ? Math.max(...pendingOrders.map(o => o.wait_minutes || 0))
        : 0;

    const renderQueue = (orders, emptyMessage) => {
        if (orders.length === 0) {
            return (
                <EmptyState title={emptyMessage} mascot="thumbup" />
            );
        }
        return orders.map((order, index) => (
            <QueueOrderCard
                key={order.id}
                order={order}
                position={index + 1}
                onAction={handleAction}
                onCollect={ouvrirPrelevement}
                actionLoading={actionLoading}
                onNavigate={handleNavigate}
                onDelete={setDeleteTarget}
                isAdmin={isAdmin}
                isMobile={isMobile}
            />
        ));
    };

    return (
        <Box>
            {/* Header */}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: isMobile ? 2 : 3, alignItems: 'flex-start', flexWrap: 'wrap', gap: 1 }}>
                <Box>
                    <Typography component="h2" sx={{ fontWeight: 600, fontSize: { xs: '1.125rem', sm: '1.25rem' } }}>
                        File du laboratoire
                    </Typography>
                    {!isMobile && (
                        <Typography variant="body2" color="text.secondary">
                            File d'attente et suivi des commandes
                        </Typography>
                    )}
                </Box>
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                    {!isMobile && (
                        <>
                            <Button
                                variant="outlined"
                                startIcon={<CatalogIcon />}
                                onClick={() => navigate('/healthcare/laboratory/catalog')}
                            >
                                Catalogue
                            </Button>
                            <Button
                                variant="outlined"
                                startIcon={<ListIcon />}
                                onClick={() => navigate('/healthcare/laboratory/orders')}
                            >
                                Toutes les demandes
                            </Button>
                            <Button
                                variant="outlined"
                                startIcon={<SubcontractedIcon />}
                                onClick={() => navigate('/healthcare/laboratory/subcontractors/batch-order')}
                            >
                                Saisie sous-traitance
                            </Button>
                        </>
                    )}
                    {isMobile && (
                        <>
                            <IconButton size="small" color="primary" onClick={() => navigate('/healthcare/laboratory/catalog')} title="Catalogue">
                                <CatalogIcon />
                            </IconButton>
                            <IconButton size="small" color="primary" onClick={() => navigate('/healthcare/laboratory/orders')} title="Historique">
                                <ListIcon />
                            </IconButton>
                        </>
                    )}
                    <Button
                        data-testid="lab-btn-new-order"
                        variant="contained"
                        startIcon={<AddIcon />}
                        onClick={() => navigate('/healthcare/laboratory/new')}
                    >
                        Nouvelle demande
                    </Button>
                    <IconButton onClick={fetchData} disabled={loading} color="primary">
                        <RefreshIcon />
                    </IconButton>
                </Box>
            </Box>

            {loading && <LinearProgress sx={{ mb: 1, borderRadius: 1 }} />}

            {/* Stats Cards */}
            <Grid container spacing={1.5} sx={{ mb: 2 }}>
                <Grid item xs={6} md={true}>
                    <StatCard
                        title="En attente prélèvement"
                        value={stats?.pending || 0}
                        icon={<CollectIcon />}
                        color="warning"
                        subtitle={pendingOrders.length > 0 ? `Attente moy. ${formatWaitTime(avgWaitPending)}` : null}
                    />
                </Grid>
                <Grid item xs={6} md={true}>
                    <StatCard
                        title="En cours d'analyse"
                        value={(stats?.sample_collected || 0) + (stats?.in_progress || 0)}
                        icon={<AnalyzeIcon />}
                        color="info"
                    />
                </Grid>
                <Grid item xs={6} md={true}>
                    <StatCard
                        title="Résultats à traiter"
                        value={(stats?.completed || 0) + (stats?.results_ready || 0)}
                        icon={<CompletedIcon />}
                        color="success"
                    />
                </Grid>
                <Grid item xs={6} md={true}>
                    <StatCard
                        title="Total actives"
                        value={stats?.total || 0}
                        icon={<LabIcon />}
                        color="primary"
                        subtitle={`${stats?.today_delivered || 0} remis aujourd'hui`}
                    />
                </Grid>
                <Grid item xs={6} md={true}>
                    <StatCard
                        title="Sous-traités"
                        value={stats?.subcontracted || 0}
                        icon={<SubcontractedIcon />}
                        color="secondary"
                        subtitle="Analyses externes"
                    />
                </Grid>
            </Grid>

            {/* Wait time alert */}
            {maxWait > 60 && (
                <Alert severity="warning" sx={{ mb: 1.5 }}>
                    {pendingOrders.filter(o => (o.wait_minutes || 0) > 60).length} demande(s) attendent un prélèvement depuis plus d'une heure (max. {formatWaitTime(maxWait)}).
                </Alert>
            )}

            {/* Legend */}
            <Box sx={{ display: 'flex', gap: 2, mb: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                <Typography variant="caption" color="text.secondary">Temps d'attente :</Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#10b981' }} />
                    <Typography variant="caption" color="text.secondary">&lt; 30 min</Typography>
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#f59e0b' }} />
                    <Typography variant="caption" color="text.secondary">30-60 min</Typography>
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#ef4444' }} />
                    <Typography variant="caption" color="text.secondary">&gt; 1h</Typography>
                </Box>
            </Box>

            {/* Tabs + Queue */}
            <Card variant="outlined">
                <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
                    <Tabs
                        value={tabValue}
                        onChange={(e, v) => setTabValue(v)}
                        sx={{
                            '& .MuiTab-root': { textTransform: 'none' }
                        }}
                    >
                        <SafeTab label={
                            <Badge badgeContent={pendingOrders.length} color="primary" max={99}>
                                <Box sx={{ pr: pendingOrders.length > 0 ? 2 : 0 }}>Prélèvements</Box>
                            </Badge>
                        } />
                        <SafeTab label={
                            <Badge badgeContent={inProgressOrders.length} color="primary" max={99}>
                                <Box sx={{ pr: inProgressOrders.length > 0 ? 2 : 0 }}>En cours</Box>
                            </Badge>
                        } />
                        <SafeTab label={
                            <Badge badgeContent={resultsOrders.length} color="primary" max={99}>
                                <Box sx={{ pr: resultsOrders.length > 0 ? 2 : 0 }}>Résultats</Box>
                            </Badge>
                        } />
                        <SafeTab label={
                            <Badge badgeContent={subcontractedOrders.length} color="primary" max={99}>
                                <Box sx={{ pr: subcontractedOrders.length > 0 ? 2 : 0 }}>Sous-traités</Box>
                            </Badge>
                        } />
                    </Tabs>
                </Box>

                <CardContent sx={{ px: 2, py: 2 }}>
                    {tabValue === 0 && (
                        <>
                            {pendingOrders.length > 0 && (
                                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                                    {pendingOrders.length} patient(s) en attente de prélèvement
                                </Typography>
                            )}
                            {renderQueue(pendingOrders, 'Aucun prélèvement en attente')}
                        </>
                    )}
                    {tabValue === 1 && (
                        <>
                            {inProgressOrders.length > 0 && (
                                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                                    {inProgressOrders.length} commande(s) en cours d'analyse
                                </Typography>
                            )}
                            {renderQueue(inProgressOrders, 'Aucune commande en cours d\'analyse')}
                        </>
                    )}
                    {tabValue === 2 && (
                        <>
                            {resultsOrders.length > 0 && (
                                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                                    {resultsOrders.length} commande(s) avec résultats à traiter
                                </Typography>
                            )}
                            {renderQueue(resultsOrders, 'Aucun résultat en attente')}
                        </>
                    )}
                    {tabValue === 3 && (
                        <>
                            {subcontractedOrders.length > 0 && (
                                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                                    <Typography variant="body2" color="text.secondary">
                                        {subcontractedOrders.length} commande(s) sous-traitées actives
                                    </Typography>
                                    <Button size="small" startIcon={<SubcontractedIcon />} onClick={() => navigate('/healthcare/laboratory/subcontractors')}>
                                        Gérer les sous-traitants
                                    </Button>
                                </Box>
                            )}
                            {renderQueue(subcontractedOrders, 'Aucune commande sous-traitée active')}
                        </>
                    )}
                </CardContent>
            </Card>

            {/* Choix des examens reellement preleves */}
            <Dialog
                open={!!prelevementCible}
                onClose={() => !prelevementEnCours && setPrelevementCible(null)}
                maxWidth="sm" fullWidth
            >
                <DialogTitle sx={{ pb: 1 }}>
                    <Typography variant="h6" fontWeight={700}>Quels examens avez-vous prélevés ?</Typography>
                    <Typography variant="body2" color="text.secondary">
                        {prelevementCible?.patient_name} · {prelevementCible?.order_number}
                    </Typography>
                </DialogTitle>
                <DialogContent dividers>
                    {(() => {
                        const tous = prelevementCible?.items || [];
                        const aPrelever = tous.filter((i) => i.item_status === 'pending');
                        const dejaFaits = tous.filter((i) => i.item_status !== 'pending');
                        return (
                            <>
                                <Alert severity="info" sx={{ mb: 1.5, py: 0.5 }}>
                                    Décochez ce que vous n&apos;avez pas prélevé : ces examens
                                    resteront en attente et pourront être prélevés plus tard.
                                </Alert>
                                <List dense disablePadding>
                                    {aPrelever.map((item) => {
                                        const coche = examensChoisis.includes(item.id);
                                        return (
                                            <ListItem key={item.id} disablePadding>
                                                <ListItemButton onClick={() => basculerExamen(item.id)} dense>
                                                    <ListItemIcon sx={{ minWidth: 36 }}>
                                                        <Checkbox edge="start" size="small" checked={coche} tabIndex={-1} disableRipple />
                                                    </ListItemIcon>
                                                    <ListItemText
                                                        primary={item.lab_test_name || item.test_name}
                                                        secondary={item.sample_type || null}
                                                        primaryTypographyProps={{ fontSize: '0.85rem', fontWeight: 600 }}
                                                        secondaryTypographyProps={{ fontSize: '0.72rem' }}
                                                    />
                                                </ListItemButton>
                                            </ListItem>
                                        );
                                    })}
                                </List>

                                {dejaFaits.length > 0 && (
                                    <Box sx={{ mt: 2 }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={700}>
                                            DÉJÀ PRÉLEVÉS
                                        </Typography>
                                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
                                            {dejaFaits.map((item) => (
                                                <Chip key={item.id} size="small" variant="outlined"
                                                    label={item.lab_test_name || item.test_name}
                                                    sx={{ height: 20, fontSize: '0.7rem' }} />
                                            ))}
                                        </Box>
                                    </Box>
                                )}
                            </>
                        );
                    })()}
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button
                        size="small"
                        onClick={() => setExamensChoisis(
                            (prelevementCible?.items || [])
                                .filter((i) => i.item_status === 'pending').map((i) => i.id)
                        )}
                    >
                        Tout cocher
                    </Button>
                    <Button size="small" color="inherit" onClick={() => setExamensChoisis([])}>
                        Tout décocher
                    </Button>
                    <Box sx={{ flex: 1 }} />
                    <Button onClick={() => setPrelevementCible(null)} disabled={prelevementEnCours}>
                        Annuler
                    </Button>
                    <Button
                        variant="contained" color="warning"
                        startIcon={prelevementEnCours ? <CircularProgress size={16} /> : <CollectIcon />}
                        onClick={confirmerPrelevement}
                        disabled={prelevementEnCours || examensChoisis.length === 0}
                    >
                        Prélever ({examensChoisis.length})
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Dialog confirmation suppression — admin only */}
            <Dialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} maxWidth="xs" fullWidth>
                <DialogTitle>Supprimer la commande</DialogTitle>
                <DialogContent>
                    <Typography>
                        Supprimer la commande <strong>{deleteTarget?.order_number}</strong> pour{' '}
                        <strong>{deleteTarget?.patient_name}</strong> ?
                    </Typography>
                    <Typography variant="body2" color="error" sx={{ mt: 1 }}>
                        Cette action est irréversible.
                    </Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeleteTarget(null)}>Annuler</Button>
                    <Button variant="contained" color="error" onClick={handleDeleteConfirm}>
                        Supprimer
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default LabQueueDashboard;
