import React, { useState, useEffect } from 'react';
import {
    Box, Card, CardContent, Grid, TextField, Typography, Chip, IconButton,
    InputAdornment, Tooltip, Stack, useTheme, useMediaQuery, Button, alpha,
    Paper, Pagination, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
} from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';
import 'dayjs/locale/fr';
import {
    Add as AddIcon, Search as SearchIcon, MedicalInformation as ImagingIcon,
    AccessTime as PendingIcon, AccessTime, Autorenew as ProcessingIcon,
    CheckCircle as CompletedIcon, Error as UrgentIcon, CalendarToday,
    Person as PersonIcon, ArrowForward, Print as PrintIcon,
    ArrowBack as ArrowBackIcon, ArrowForward as ArrowForwardIcon, Today as TodayIcon,
    SwapHoriz as SubcontractedIcon, ListAlt as CatalogIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import imagingAPI from '../../../services/imagingAPI';
import LoadingState from '../../../components/LoadingState';
import { formatDate as formatDisplayDate, formatTime } from '../../../utils/formatters';
import PageHeader from '../../../components/common/PageHeader';
import { StatusChip, FilterBar, EmptyState } from '../../../components/healthcare/HealthUI';

dayjs.locale('fr');

const STATUS_COLORS = {
    prescribed: 'default',
    in_progress: 'warning',
    results_ready: 'success',
    results_delivered: 'success',
    cancelled: 'error',
};

const STATUS_LABELS = {
    prescribed: 'Prescrit',
    in_progress: 'En cours',
    results_ready: 'Résultats prêts',
    results_delivered: 'Résultats livrés',
    cancelled: 'Annulé',
};

const ImagingOrderList = () => {
    const navigate = useNavigate();
    const { enqueueSnackbar } = useSnackbar();
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

    const [loading, setLoading] = useState(false);
    const [orders, setOrders] = useState([]);
    const [search, setSearch] = useState('');
    const [quickFilter, setQuickFilter] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [page, setPage] = useState(1);

    useEffect(() => {
        fetchOrders();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [quickFilter, search, startDate, endDate]);

    const fetchOrders = async () => {
        setLoading(true);
        try {
            let params = { search, page_size: 50 };
            if (startDate) params.start_date = startDate;
            if (endDate) params.end_date = endDate;

            if (!startDate && !endDate) {
                if (quickFilter === 'prescribed') params.status = 'prescribed';
                else if (quickFilter === 'processing') params.status = 'in_progress';
                else if (quickFilter === 'completed') params.status_in = 'results_ready,results_delivered';
                else if (quickFilter === 'urgent') params.priority = 'urgent';
                else if (quickFilter === 'subcontracted') params.is_subcontracted = 'true';
            }

            const data = await imagingAPI.getOrders(params);
            setOrders(Array.isArray(data) ? data : data.results || []);
        } catch (error) {
            console.error('Error fetching imaging orders:', error);
        } finally {
            setLoading(false);
        }
    };

    const formatDate = (date) => date.toISOString().split('T')[0];

    const goToPreviousDay = () => {
        const d = startDate ? new Date(startDate) : new Date();
        d.setDate(d.getDate() - 1);
        setStartDate(formatDate(d)); setEndDate(formatDate(d)); setQuickFilter('');
    };
    const goToToday = () => {
        const t = formatDate(new Date());
        setStartDate(t); setEndDate(t); setQuickFilter('');
    };
    const goToNextDay = () => {
        const d = startDate ? new Date(startDate) : new Date();
        d.setDate(d.getDate() + 1);
        setStartDate(formatDate(d)); setEndDate(formatDate(d)); setQuickFilter('');
    };

    const handleQuickFilterClick = (filter) => setQuickFilter(filter === quickFilter ? '' : filter);

    const handlePrintReport = async (e, orderId) => {
        e.stopPropagation();
        try {
            enqueueSnackbar('Génération du rapport...', { variant: 'info' });
            const blob = await imagingAPI.getResultsPDF(orderId);
            const url = window.URL.createObjectURL(blob);
            window.open(url, '_blank');
        } catch (error) {
            console.error('Error printing imaging report:', error);
            enqueueSnackbar('Erreur lors de la génération du rapport', { variant: 'error' });
        }
    };

    const STATUS_TONE = { prescribed: 'neutral', in_progress: 'warning', results_ready: 'success', results_delivered: 'success', cancelled: 'error' };
    const examsLabel = (order) => {
        const names = (order.items || []).map(i => i.exam_type_detail?.name || i.exam_type_name).filter(Boolean);
        if (!names.length) return '—';
        return names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ');
    };
    const PAGE_SIZE = 25;
    const pageCount = Math.max(1, Math.ceil(orders.length / PAGE_SIZE));
    const currentPage = Math.min(page, pageCount);
    const pagedOrders = orders.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    const isToday = startDate && startDate === formatDate(new Date()) && endDate === formatDate(new Date());
    const filterTiles = [
        { key: '', label: 'Toutes' },
        { key: 'prescribed', label: 'Prescrites' },
        { key: 'processing', label: 'En cours' },
        { key: 'completed', label: 'Terminées' },
        { key: 'urgent', label: 'Urgentes' },
        { key: 'subcontracted', label: 'Sous-traitées' },
    ];

    return (
        <Box>
            <PageHeader
                title="Examens d'imagerie"
                subtitle="Échographie et radiologie : demandes, comptes rendus et partage des honoraires"
                actions={(
                    <>
                        <Button variant="outlined" startIcon={<CatalogIcon />} onClick={() => navigate('/healthcare/imaging/catalog')}>Catalogue</Button>
                        <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate('/healthcare/imaging/new')}>Nouvel examen</Button>
                    </>
                )}
            />

            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 1.5 }}>
                {filterTiles.map(f => {
                    const active = quickFilter === f.key && !startDate && !endDate;
                    return (
                        <Button key={f.key || 'all'} size="small" variant={active ? 'contained' : 'outlined'} color={active ? 'primary' : 'inherit'}
                            sx={{ borderColor: active ? undefined : 'divider' }}
                            onClick={() => { setStartDate(''); setEndDate(''); setQuickFilter(f.key); setPage(1); }}>
                            {f.label}
                        </Button>
                    );
                })}
            </Box>

            <FilterBar>
                <TextField size="small" sx={{ flex: '1 1 240px' }} placeholder="N° d'examen, patient" value={search}
                    onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                    InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" color="action" /></InputAdornment> }} />
                <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="fr">
                    <DatePicker label="Du" value={startDate ? dayjs(startDate) : null}
                        onChange={(date) => { setStartDate(date ? date.format('YYYY-MM-DD') : ''); setQuickFilter(''); setPage(1); }}
                        slotProps={{ textField: { size: 'small', sx: { width: { xs: 'calc(50% - 4px)', sm: 160 } } } }} format="DD/MM/YYYY" />
                    <DatePicker label="Au" value={endDate ? dayjs(endDate) : null}
                        onChange={(date) => { setEndDate(date ? date.format('YYYY-MM-DD') : ''); setQuickFilter(''); setPage(1); }}
                        slotProps={{ textField: { size: 'small', sx: { width: { xs: 'calc(50% - 4px)', sm: 160 } } } }} format="DD/MM/YYYY" />
                </LocalizationProvider>
                <Stack direction="row" spacing={0.5}>
                    <IconButton size="small" onClick={goToPreviousDay} title="Jour précédent"><ArrowBackIcon fontSize="small" /></IconButton>
                    <Button size="small" variant={isToday ? 'contained' : 'outlined'} onClick={goToToday}>Aujourd'hui</Button>
                    <IconButton size="small" onClick={goToNextDay} title="Jour suivant"><ArrowForwardIcon fontSize="small" /></IconButton>
                </Stack>
                {(startDate || endDate) && (
                    <Button size="small" onClick={() => { setStartDate(''); setEndDate(''); }}>Effacer les dates</Button>
                )}
            </FilterBar>

            <Paper variant="outlined" sx={{ borderRadius: 1.5, overflow: 'hidden' }}>
                {loading ? (
                    <LoadingState />
                ) : orders.length === 0 ? (
                    <EmptyState title="Aucun examen" description="Aucun examen ne correspond à ces filtres." />
                ) : isMobile ? (
                    pagedOrders.map((order, i) => (
                        <Box key={order.id} onClick={() => navigate(`/healthcare/imaging/${order.id}`)}
                            sx={{ px: 1.5, py: 1.25, borderTop: i ? '1px solid' : 'none', borderColor: 'divider', cursor: 'pointer' }}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                                <Typography variant="body2" fontWeight={600} noWrap>{order.patient_name}</Typography>
                                <StatusChip label={STATUS_LABELS[order.status] || order.status} tone={STATUS_TONE[order.status]} dot />
                            </Stack>
                            <Typography variant="caption" color="text.secondary" component="div" noWrap>
                                {order.order_number} · {formatDisplayDate(order.order_date)}{order.priority === 'urgent' ? ' · Urgent' : ''}
                            </Typography>
                            <Typography variant="caption" component="div" noWrap>{examsLabel(order)}</Typography>
                        </Box>
                    ))
                ) : (
                    <TableContainer sx={{ border: 'none', borderRadius: 0 }}>
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell>N° examen</TableCell>
                                    <TableCell>Date</TableCell>
                                    <TableCell>Patient</TableCell>
                                    <TableCell>Examens</TableCell>
                                    <TableCell>Statut</TableCell>
                                    <TableCell align="right" sx={{ width: 90 }}>Actions</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {pagedOrders.map(order => (
                                    <TableRow key={order.id} hover sx={{ cursor: 'pointer' }} onClick={() => navigate(`/healthcare/imaging/${order.id}`)}>
                                        <TableCell sx={{ whiteSpace: 'nowrap', color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{order.order_number}</TableCell>
                                        <TableCell sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                                            {formatDisplayDate(order.order_date)} <Typography component="span" variant="caption" color="text.secondary">{formatTime(order.order_date)}</Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="body2" fontWeight={600}>{order.patient_name}</Typography>
                                            <Stack direction="row" spacing={0.5}>
                                                {order.priority === 'urgent' && <StatusChip label="Urgent" tone="error" />}
                                                {order.is_subcontracted && <StatusChip label={order.subcontractor_name || 'Sous-traité'} />}
                                            </Stack>
                                        </TableCell>
                                        <TableCell sx={{ maxWidth: 320 }}>
                                            <Typography variant="body2" noWrap>{examsLabel(order)}</Typography>
                                        </TableCell>
                                        <TableCell><StatusChip label={STATUS_LABELS[order.status] || order.status} tone={STATUS_TONE[order.status]} dot /></TableCell>
                                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                                            <Tooltip title="Imprimer le compte rendu">
                                                <IconButton size="small" onClick={(e) => handlePrintReport(e, order.id)}><PrintIcon fontSize="small" /></IconButton>
                                            </Tooltip>
                                            <Tooltip title="Ouvrir">
                                                <IconButton size="small" onClick={() => navigate(`/healthcare/imaging/${order.id}`)}><ArrowForward fontSize="small" /></IconButton>
                                            </Tooltip>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                )}
            </Paper>
            {orders.length > PAGE_SIZE && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1.5, flexWrap: 'wrap', gap: 1 }}>
                    <Typography variant="caption" color="text.secondary">
                        {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, orders.length)} sur {orders.length}
                    </Typography>
                    <Pagination count={pageCount} page={currentPage} onChange={(_, p) => setPage(p)} size="small" shape="rounded" />
                </Box>
            )}
        </Box>
    );
};

export default ImagingOrderList;
