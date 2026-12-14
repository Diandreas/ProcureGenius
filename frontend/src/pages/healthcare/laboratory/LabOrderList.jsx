import React, { useState, useEffect } from 'react';
import {
    Box,
    Card,
    CardContent,
    Grid,
    TextField,
    Typography,
    Chip,
    IconButton,
    InputAdornment,
    Tooltip,
    Stack,
    Avatar,
    useTheme,
    useMediaQuery,
    Button,
    Paper,
    alpha,
    LinearProgress,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Pagination
} from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';
import 'dayjs/locale/fr';

// Initialize dayjs locale
dayjs.locale('fr');
import {
    Add as AddIcon,
    Search as SearchIcon,
    Science as ScienceIcon,
    AccessTime as PendingIcon,
    AccessTime,
    Autorenew as ProcessingIcon,
    CheckCircle as CompletedIcon,
    Error as UrgentIcon,
    CalendarToday,
    Person as PersonIcon,
    ArrowForward,
    Print as PrintIcon,
    Description as DescriptionIcon,
    ArrowBack as ArrowBackIcon,
    ArrowForward as ArrowForwardIcon,
    Today as TodayIcon,
    SwapHoriz as SubcontractedIcon
} from '@mui/icons-material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import laboratoryAPI from '../../../services/laboratoryAPI';
import LoadingState from '../../../components/LoadingState';
import { formatDate as formatDisplayDate, formatTime } from '../../../utils/formatters';
import PrintModal from '../../../components/PrintModal';
import PageHeader from '../../../components/common/PageHeader';
import { StatusChip, FilterBar, EmptyState } from '../../../components/healthcare/HealthUI';

const LabOrderList = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { enqueueSnackbar } = useSnackbar();
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

    // Filtres synchronisés avec l'URL pour que le retour depuis le détail
    // d'une commande (navigate(-1)) restaure exactement la recherche/le
    // filtre en cours, plutôt que de repartir sur l'état par défaut.
    const [searchParams, setSearchParams] = useSearchParams();

    const [loading, setLoading] = useState(false);
    const [orders, setOrders] = useState([]);
    const [page, setPage] = useState(1);
    const [totalCount, setTotalCount] = useState(0);
    const PAGE_SIZE = 25;
    const [search, setSearch] = useState(searchParams.get('search') || '');
    const [quickFilter, setQuickFilter] = useState(searchParams.get('quickFilter') || 'pending'); // Default to pending actions
    const [startDate, setStartDate] = useState(searchParams.get('startDate') || '');
    const [endDate, setEndDate] = useState(searchParams.get('endDate') || '');

    useEffect(() => {
        fetchOrders();
        const params = {};
        if (search) params.search = search;
        if (quickFilter) params.quickFilter = quickFilter;
        if (startDate) params.startDate = startDate;
        if (endDate) params.endDate = endDate;
        setSearchParams(params, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [quickFilter, search, startDate, endDate]);

    // Revenir à la première page quand les filtres changent
    useEffect(() => { setPage(1); }, [quickFilter, search, startDate, endDate]);

    const fetchOrders = async () => {
        setLoading(true);
        try {
            let params = { search, page_size: 50 };

            // Date filters
            if (startDate) params.start_date = startDate;
            if (endDate) params.end_date = endDate;

            // Map quickFilter to API params (only if no custom date range)
            if (!startDate && !endDate) {
                // « À prélever » = demandes sans prélèvement (même règle que le badge du menu)
                if (quickFilter === 'pending') params.status_in = 'pending';
                else if (quickFilter === 'processing') params.status_in = 'sample_collected,in_progress';
                else if (quickFilter === 'completed') params.status_in = 'completed,results_ready,results_delivered';
                else if (quickFilter === 'urgent') params.priority = 'urgent';
                else if (quickFilter === 'subcontracted') params.is_subcontracted = 'true';
            }

            const data = await laboratoryAPI.getOrders(params);
            let rows = Array.isArray(data) ? data : data.results || [];
            // « À prélever » : seulement les demandes où il reste un test à prélever
            if (!startDate && !endDate && quickFilter === 'pending') {
                rows = rows.filter(o => !o.progress_state || ['not_started', 'partially_collected'].includes(o.progress_state));
            }
            setOrders(rows);
            setTotalCount(rows.length);
        } catch (error) {
            console.error('Error fetching orders:', error);
        } finally {
            setLoading(false);
        }
    };

    // Date navigation helpers
    const formatDate = (date) => {
        return date.toISOString().split('T')[0];
    };

    const goToPreviousDay = () => {
        const currentDate = startDate ? new Date(startDate) : new Date();
        currentDate.setDate(currentDate.getDate() - 1);
        const newDate = formatDate(currentDate);
        setStartDate(newDate);
        setEndDate(newDate);
        setQuickFilter('');
    };

    const goToToday = () => {
        const today = formatDate(new Date());
        setStartDate(today);
        setEndDate(today);
        setQuickFilter('');
    };

    const goToNextDay = () => {
        const currentDate = startDate ? new Date(startDate) : new Date();
        currentDate.setDate(currentDate.getDate() + 1);
        const newDate = formatDate(currentDate);
        setStartDate(newDate);
        setEndDate(newDate);
        setQuickFilter('');
    };

    const handleQuickFilterClick = (filter) => {
        setQuickFilter(filter === quickFilter ? '' : filter);
    };

    // Print Modal State
    const [printModalOpen, setPrintModalOpen] = useState(false);
    const [isGenerating, setIsGenerating] = useState(false);

    const handleOpenPrintModal = () => {
        setPrintModalOpen(true);
    };

    const handlePrintAction = async (action) => {
        setIsGenerating(true);
        try {
            // Build params based on current filter
            let params = {};
            if (quickFilter === 'pending') {
                params.status = 'pending';
            } else if (quickFilter === 'processing') {
                params.status = 'sample_collected,in_progress';
            } else if (quickFilter === 'urgent') {
                params.priority = 'urgent';
            }

            const blob = await laboratoryAPI.getBulkBenchSheetsPDF(params);

            // Format Filename
            const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
            const filename = `fiches-paillasse-${dateStr}.pdf`;

            if (action === 'download') {
                const url = window.URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.setAttribute('download', filename);
                document.body.appendChild(link);
                link.click();
                link.remove();
                setTimeout(() => window.URL.revokeObjectURL(url), 100);
                enqueueSnackbar('Fichier téléchargé avec succès', { variant: 'success' });
            } else if (action === 'preview' || action === 'print') {
                const url = window.URL.createObjectURL(blob);
                const printWindow = window.open(url, '_blank');

                if (printWindow && action === 'print') {
                    printWindow.onload = () => {
                        printWindow.print();
                    };
                }
            }
            setPrintModalOpen(false);
        } catch (error) {
            console.error('Error generating bulk bench sheets:', error);
            enqueueSnackbar('Erreur lors de la génération des fiches', { variant: 'error' });
        } finally {
            setIsGenerating(false);
        }
    };

    const handlePrintBenchSheet = async (e, orderId) => {
        e.stopPropagation(); // Prevent card click navigation
        try {
            enqueueSnackbar('Génération de la fiche de paillasse...', { variant: 'info' });
            const blob = await laboratoryAPI.getBenchSheetPDF(orderId);
            const url = window.URL.createObjectURL(blob);
            window.open(url, '_blank');
        } catch (error) {
            console.error('Error printing bench sheet:', error);
            enqueueSnackbar('Erreur lors de la génération de la fiche', { variant: 'error' });
        }
    };

    // Stats (Mocked or calculated from current set if possible, ideally should be from API)
    // For now assuming the filter drives the view, so we don't have total counts for all tabs at once unless we fetch stats.
    // We will stick to the same pattern as ClientList where we trust the filter. 
    // To make stats cards look good, we might display "View Pending", "View Processing" labels rather than counts if we don't have them.
    // Or we fetch them separately. For this UI/UX refactor, I will simulate count display or just hide counts if not available,
    // but typically users want to see counts. I'll omit dynamic counts on cards for now to avoid extra API calls complexity,
    // and focus on the visual filter aspect.

    // Status Logic for UI
    const getStatusColor = (status) => {
        const colors = {
            pending: 'default',
            sample_collected: 'info',
            in_progress: 'warning',
            completed: 'primary',
            results_ready: 'success',
            results_delivered: 'success',
            cancelled: 'error'
        };
        return colors[status] || 'default';
    };

    const getStatusLabel = (status) => {
        const labels = {
            pending: 'En attente',
            sample_collected: 'Échantillon prélevé',
            in_progress: 'En cours',
            completed: 'Terminé',
            results_ready: 'Résultats prêts',
            results_delivered: 'Résultats livrés',
            cancelled: 'Annulé'
        };
        return labels[status] || status;
    };

    // État réel par commande, indépendant par test (voir LabOrderListSerializer.get_progress_state) —
    // remplace le simple statut global qui ne suffit plus une fois qu'un test peut avancer
    // sans attendre les autres (ex: 11/12 tests validés, 1 encore en attente de prélèvement).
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
    const getProgressStateInfo = (order) => PROGRESS_STATE_INFO[order.progress_state] || { label: getStatusLabel(order.status), color: getStatusColor(order.status) };

    const toneOfColor = (c) => ({ default: 'neutral', info: 'primary', primary: 'primary', warning: 'warning', success: 'success', error: 'error' }[c] || 'neutral');

    const progressCell = (order) => (
        order.tests_progress?.total > 0 ? (
            <Box sx={{ minWidth: 90 }}>
                <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {order.tests_progress.verified}/{order.tests_progress.total} validés
                </Typography>
                <LinearProgress variant="determinate" value={order.tests_progress.percent || 0} sx={{ height: 4, borderRadius: 1.5, mt: 0.25 }} />
            </Box>
        ) : <Typography variant="caption" color="text.secondary">—</Typography>
    );

    const testsLabel = (order) => {
        const names = (order.items || []).map(i => i.lab_test_name || i.name).filter(Boolean);
        if (!names.length) return '—';
        return names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ');
    };

    const dateOf = (order) => order.first_collected_at || order.order_date;

    const filterTiles = [
        { key: 'all', label: 'Toutes' },
        { key: 'pending', label: 'À prélever', tone: 'warning' },
        { key: 'processing', label: 'En analyse', tone: 'primary' },
        { key: 'completed', label: 'Terminées', tone: 'success' },
        { key: 'urgent', label: 'Urgentes', tone: 'error' },
        { key: 'subcontracted', label: 'Sous-traitées' },
    ];
    // Pagination côté client : l'API renvoie toutes les demandes filtrées en une fois.
    const pagedOrders = orders.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const isToday = startDate && startDate === formatDate(new Date()) && endDate === formatDate(new Date());

    return (
        <Box>
            <PageHeader
                title="Demandes d'analyses"
                subtitle="Demande, prélèvement, résultats, validation et compte rendu"
                actions={(
                    <>
                        <Button variant="outlined" startIcon={<PrintIcon />} onClick={handleOpenPrintModal}>
                            Fiches de paillasse
                        </Button>
                        <Button
                            id="manual-btn-nouvelle-commande-labo"
                            variant="contained"
                            startIcon={<AddIcon />}
                            onClick={() => navigate('/healthcare/laboratory/new')}
                        >
                            Nouvelle demande
                        </Button>
                    </>
                )}
            />

            {/* Filtres rapides */}
            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 1.5 }}>
                {filterTiles.map(f => {
                    const active = (quickFilter || 'all') === f.key && !startDate && !endDate;
                    return (
                        <Button
                            key={f.key}
                            size="small"
                            variant={active ? 'contained' : 'outlined'}
                            color={active ? 'primary' : 'inherit'}
                            onClick={() => { setStartDate(''); setEndDate(''); setQuickFilter(f.key); }}
                            sx={{ borderColor: active ? undefined : 'divider' }}
                        >
                            {f.label}
                        </Button>
                    );
                })}
            </Box>

            <FilterBar>
                <TextField
                    size="small"
                    sx={{ flex: '1 1 240px' }}
                    placeholder="N° de demande, patient"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" color="action" /></InputAdornment> }}
                />
                <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="fr">
                    <DatePicker
                        label="Du"
                        value={startDate ? dayjs(startDate) : null}
                        onChange={(date) => { setStartDate(date ? date.format('YYYY-MM-DD') : ''); setQuickFilter(''); }}
                        slotProps={{ textField: { size: 'small', sx: { width: { xs: 'calc(50% - 4px)', sm: 160 } } } }}
                        format="DD/MM/YYYY"
                    />
                    <DatePicker
                        label="Au"
                        value={endDate ? dayjs(endDate) : null}
                        onChange={(date) => { setEndDate(date ? date.format('YYYY-MM-DD') : ''); setQuickFilter(''); }}
                        slotProps={{ textField: { size: 'small', sx: { width: { xs: 'calc(50% - 4px)', sm: 160 } } } }}
                        format="DD/MM/YYYY"
                    />
                </LocalizationProvider>
                <Stack direction="row" spacing={0.5}>
                    <IconButton size="small" onClick={goToPreviousDay} title="Jour précédent"><ArrowBackIcon fontSize="small" /></IconButton>
                    <Button size="small" variant={isToday ? 'contained' : 'outlined'} onClick={goToToday}>Aujourd'hui</Button>
                    <IconButton size="small" onClick={goToNextDay} title="Jour suivant"><ArrowForwardIcon fontSize="small" /></IconButton>
                </Stack>
                {(startDate || endDate) && (
                    <Button size="small" onClick={() => { setStartDate(''); setEndDate(''); setQuickFilter('all'); }}>Effacer les dates</Button>
                )}
            </FilterBar>

            <Paper variant="outlined" sx={{ borderRadius: 1.5, overflow: 'hidden' }}>
                {loading ? (
                    <LoadingState />
                ) : orders.length === 0 ? (
                    <EmptyState title="Aucune demande" description="Aucune demande ne correspond à ces filtres." />
                ) : isMobile ? (
                    pagedOrders.map((order, i) => {
                        const st = getProgressStateInfo(order);
                        return (
                            <Box key={order.id} onClick={() => navigate(`/healthcare/laboratory/${order.id}`)}
                                sx={{ px: 1.5, py: 1.25, borderTop: i ? '1px solid' : 'none', borderColor: 'divider', cursor: 'pointer' }}>
                                <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                                    <Typography variant="body2" fontWeight={600} noWrap>{order.patient_name}</Typography>
                                    <StatusChip label={st.label} tone={toneOfColor(st.color)} dot />
                                </Stack>
                                <Typography variant="caption" color="text.secondary" component="div" noWrap>
                                    {order.order_number} · {formatDisplayDate(dateOf(order))}{order.priority === 'urgent' ? ' · Urgent' : ''}
                                </Typography>
                                <Typography variant="caption" component="div" noWrap>{testsLabel(order)}</Typography>
                            </Box>
                        );
                    })
                ) : (
                    <TableContainer sx={{ border: 'none', borderRadius: 0 }}>
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell>N° demande</TableCell>
                                    <TableCell>Date</TableCell>
                                    <TableCell>Patient</TableCell>
                                    <TableCell>Examens</TableCell>
                                    <TableCell>Avancement</TableCell>
                                    <TableCell>Statut</TableCell>
                                    <TableCell align="right" sx={{ width: 90 }}>Actions</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {pagedOrders.map(order => {
                                    const st = getProgressStateInfo(order);
                                    return (
                                        <TableRow key={order.id} hover sx={{ cursor: 'pointer' }} onClick={() => navigate(`/healthcare/laboratory/${order.id}`)}>
                                            <TableCell sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: 'text.secondary' }}>{order.order_number}</TableCell>
                                            <TableCell sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                                                {formatDisplayDate(dateOf(order))}
                                                <Typography variant="caption" color="text.secondary" component="div">{formatTime(dateOf(order))}</Typography>
                                            </TableCell>
                                            <TableCell>
                                                <Typography variant="body2" fontWeight={600}>{order.patient_name}</Typography>
                                                <Stack direction="row" spacing={0.5} sx={{ mt: 0.25 }}>
                                                    {order.priority === 'urgent' && <StatusChip label="Urgent" tone="error" />}
                                                    {order.is_subcontracted && <StatusChip label={order.subcontractor_name || 'Sous-traité'} />}
                                                </Stack>
                                            </TableCell>
                                            <TableCell sx={{ maxWidth: 300 }}>
                                                <Typography variant="body2" noWrap title={(order.items || []).map(i => i.lab_test_name || i.name).join(', ')}>
                                                    {testsLabel(order)}
                                                </Typography>
                                                <Typography variant="caption" color="text.secondary">
                                                    {order.items?.length || 0} examen{(order.items?.length || 0) > 1 ? 's' : ''}
                                                </Typography>
                                            </TableCell>
                                            <TableCell>{progressCell(order)}</TableCell>
                                            <TableCell><StatusChip label={st.label} tone={toneOfColor(st.color)} dot /></TableCell>
                                            <TableCell align="right" onClick={(e) => e.stopPropagation()} sx={{ whiteSpace: 'nowrap' }}>
                                                <Tooltip title="Fiche de paillasse">
                                                    <IconButton size="small" onClick={(e) => handlePrintBenchSheet(e, order.id)}>
                                                        <PrintIcon fontSize="small" />
                                                    </IconButton>
                                                </Tooltip>
                                                <Tooltip title="Ouvrir">
                                                    <IconButton size="small" onClick={() => navigate(`/healthcare/laboratory/${order.id}`)}>
                                                        <ArrowForward fontSize="small" />
                                                    </IconButton>
                                                </Tooltip>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </TableContainer>
                )}
            </Paper>
            {totalCount > PAGE_SIZE && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1.5, flexWrap: 'wrap', gap: 1 }}>
                    <Typography variant="caption" color="text.secondary">
                        {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, totalCount)} sur {totalCount}
                    </Typography>
                    <Pagination count={Math.ceil(totalCount / PAGE_SIZE)} page={page} onChange={(_, p) => setPage(p)} size="small" shape="rounded" />
                </Box>
            )}
            {/* Print Modal */}
            <PrintModal
                open={printModalOpen}
                onClose={() => setPrintModalOpen(false)}
                title="Imprimer Fiches Groupées"
                helpText="Générez un PDF contenant les fiches de paillasse pour toutes les commandes filtrées."
                loading={isGenerating}
                onPreview={() => handlePrintAction('preview')}
                onPrint={() => handlePrintAction('print')}
                onDownload={() => handlePrintAction('download')}
            />
        </Box>
    );
};

export default LabOrderList;
