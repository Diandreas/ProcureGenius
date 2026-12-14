import React, { useState, useEffect } from 'react';
import {
    Box,
    Button,
    Card,
    CardContent,
    Grid,
    TextField,
    Typography,
    Chip,
    Avatar,
    InputAdornment,
    Stack,
    useTheme,
    useMediaQuery,
    alpha,
    Paper,
    IconButton,
    Pagination,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow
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
    ShoppingBag as DispenseIcon,
    Receipt as ReceiptIcon,
    Person as PersonIcon,
    LocalPharmacy as PharmacyIcon,
    AccessTime as TimeIcon,
    ArrowBack as ArrowBackIcon,
    ArrowForward as ArrowForwardIcon,
    Today as TodayIcon
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import pharmacyAPI from '../../../services/pharmacyAPI';
import consultationAPI from '../../../services/consultationAPI';
import { formatDate as formatDisplayDate, formatTime } from '../../../utils/formatters';
import PageHeader from '../../../components/common/PageHeader';
import { StatusChip, StatTile, StatStrip, FilterBar, EmptyState, SectionCard } from '../../../components/healthcare/HealthUI';

const DispensingList = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

    const [loading, setLoading] = useState(false);
    const [transactions, setTransactions] = useState([]);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [page, setPage] = useState(1);
    const [toDeliver, setToDeliver] = useState([]);

    // Ordonnances du médecin à délivrer (du jour, non encore délivrées)
    useEffect(() => {
        consultationAPI.getPrescriptions({ status: 'pending', today: true, page_size: 50 })
            .then((d) => setToDeliver(Array.isArray(d) ? d : d.results || []))
            .catch(() => setToDeliver([]));
    }, []);

    // Helper functions for date navigation
    const formatDate = (date) => {
        return date.toISOString().split('T')[0];
    };

    const goToPreviousDay = () => {
        const currentDate = startDate ? new Date(startDate) : new Date();
        currentDate.setDate(currentDate.getDate() - 1);
        const newDate = formatDate(currentDate);
        setStartDate(newDate);
        setEndDate(newDate);
        setStatusFilter('all');
    };

    const goToToday = () => {
        const today = formatDate(new Date());
        setStartDate(today);
        setEndDate(today);
        setStatusFilter('all');
    };

    const goToNextDay = () => {
        const currentDate = startDate ? new Date(startDate) : new Date();
        currentDate.setDate(currentDate.getDate() + 1);
        const newDate = formatDate(currentDate);
        setStartDate(newDate);
        setEndDate(newDate);
        setStatusFilter('all');
    };

    // Compute stats
    const stats = {
        all: transactions.length,
        today: transactions.filter(tx => {
            const txDate = new Date(tx.dispensed_at);
            const today = new Date();
            return txDate.toDateString() === today.toDateString();
        }).length,
        thisWeek: transactions.filter(tx => {
            const txDate = new Date(tx.dispensed_at);
            const weekAgo = new Date();
            weekAgo.setDate(weekAgo.getDate() - 7);
            return txDate >= weekAgo;
        }).length,
        totalRevenue: transactions.reduce((sum, tx) => {
            const amount = parseFloat(tx.total_amount) || 0;
            return sum + (isNaN(amount) ? 0 : amount);
        }, 0)
    };

    useEffect(() => {
        fetchDispensing();
    }, [search]);

    const fetchDispensing = async () => {
        setLoading(true);
        try {
            const data = await pharmacyAPI.getDispensingList({ search });
            setTransactions(Array.isArray(data) ? data : data.results || []);
        } catch (error) {
            console.error('Error fetching dispensing history:', error);
        } finally {
            setLoading(false);
        }
    };

    const filteredTransactions = transactions.filter(tx => {
        // Date filter
        if (startDate || endDate) {
            const txDate = new Date(tx.dispensed_at);
            if (startDate) {
                const start = new Date(startDate);
                start.setHours(0, 0, 0, 0);
                if (txDate < start) return false;
            }
            if (endDate) {
                const end = new Date(endDate);
                end.setHours(23, 59, 59, 999);
                if (txDate > end) return false;
            }
        }

        // Status filter (only applied if no custom date range)
        if (!startDate && !endDate) {
            if (statusFilter === 'all') return true;
            if (statusFilter === 'today') {
                const txDate = new Date(tx.dispensed_at);
                const today = new Date();
                return txDate.toDateString() === today.toDateString();
            }
            if (statusFilter === 'thisWeek') {
                const txDate = new Date(tx.dispensed_at);
                const weekAgo = new Date();
                weekAgo.setDate(weekAgo.getDate() - 7);
                return txDate >= weekAgo;
            }
        }

        return true;
    });

    const PAGE_SIZE = 25;
    const pageCount = Math.max(1, Math.ceil(filteredTransactions.length / PAGE_SIZE));
    const currentPage = Math.min(page, pageCount);
    const pagedTransactions = filteredTransactions.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    const fmtXAF = (v) => `${new Intl.NumberFormat('fr-FR').format(isNaN(parseFloat(v)) ? 0 : parseFloat(v))} FCFA`;
    const isToday = startDate && startDate === formatDate(new Date()) && endDate === formatDate(new Date());
    const STATUS_TONE = { dispensed: 'success', pending: 'warning', cancelled: 'error', returned: 'neutral' };
    // Même verbe que le bouton « Délivrer »
    const STATUS_LABEL = { dispensed: 'Délivré', partial: 'Partiellement délivré', pending: 'En attente', cancelled: 'Annulé', returned: 'Retourné' };

    return (
        <Box>
            <PageHeader
                title="Dispensations"
                subtitle="Sorties de médicaments : la facture et la sortie de stock sont automatiques"
                actions={(
                    <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate('/healthcare/pharmacy/dispense/new')}>
                        Nouvelle dispensation
                    </Button>
                )}
            />

            <SectionCard
                title={`Ordonnances à délivrer (${toDeliver.length})`}
                subtitle={toDeliver.length ? 'Prescrites aujourd\'hui par les médecins, pas encore délivrées' : null}
                noPadding
                sx={{ mb: 2.5 }}
            >
                {toDeliver.length === 0 ? (
                    <EmptyState title="Aucune ordonnance en attente" description="Les ordonnances des consultations du jour apparaîtront ici." mascot={null} compact />
                ) : toDeliver.map((rx, i) => (
                    <Box key={rx.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1.25, borderTop: i ? '1px solid' : 'none', borderColor: 'divider', flexWrap: { xs: 'wrap', sm: 'nowrap' } }}>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography variant="body2" fontWeight={600} noWrap>{rx.patient_name}</Typography>
                            <Typography variant="caption" color="text.secondary" component="div" noWrap title={rx.items_summary || ''}>
                                {formatTime(rx.prescribed_date)}{rx.prescriber_name ? ` · Dr ${rx.prescriber_name}` : ''} · {rx.items_summary || `${rx.items_count || 0} médicament(s)`}
                            </Typography>
                        </Box>
                        <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>{rx.prescription_number}</Typography>
                        <Button size="small" variant={i === 0 ? 'contained' : 'outlined'} sx={{ flexShrink: 0 }}
                            onClick={() => navigate(`/healthcare/pharmacy/dispense/new?prescription=${rx.id}`)}>
                            Délivrer
                        </Button>
                    </Box>
                ))}
            </SectionCard>

            <StatStrip>
                <StatTile label="Toutes" value={stats.all} active={statusFilter === 'all' && !startDate && !endDate} onClick={() => { setStartDate(''); setEndDate(''); setStatusFilter('all'); setPage(1); }} />
                <StatTile label="Aujourd'hui" value={stats.today} active={statusFilter === 'today' && !startDate && !endDate} onClick={() => { setStartDate(''); setEndDate(''); setStatusFilter('today'); setPage(1); }} />
                <StatTile label="7 derniers jours" value={stats.thisWeek} active={statusFilter === 'thisWeek' && !startDate && !endDate} onClick={() => { setStartDate(''); setEndDate(''); setStatusFilter('thisWeek'); setPage(1); }} />
                <StatTile label="Montant total" value={fmtXAF(stats.totalRevenue)} />
            </StatStrip>

            <FilterBar>
                <TextField
                    size="small"
                    sx={{ flex: '1 1 240px' }}
                    placeholder="Patient, n° de dispensation"
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                    InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" color="action" /></InputAdornment> }}
                />
                <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="fr">
                    <DatePicker
                        label="Du"
                        value={startDate ? dayjs(startDate) : null}
                        onChange={(date) => { setStartDate(date ? date.format('YYYY-MM-DD') : ''); setStatusFilter('all'); setPage(1); }}
                        slotProps={{ textField: { size: 'small', sx: { width: { xs: 'calc(50% - 4px)', sm: 160 } } } }}
                        format="DD/MM/YYYY"
                    />
                    <DatePicker
                        label="Au"
                        value={endDate ? dayjs(endDate) : null}
                        onChange={(date) => { setEndDate(date ? date.format('YYYY-MM-DD') : ''); setStatusFilter('all'); setPage(1); }}
                        slotProps={{ textField: { size: 'small', sx: { width: { xs: 'calc(50% - 4px)', sm: 160 } } } }}
                        format="DD/MM/YYYY"
                    />
                </LocalizationProvider>
                <Stack direction="row" spacing={0.5}>
                    <IconButton size="small" onClick={() => { goToPreviousDay(); setPage(1); }} title="Jour précédent"><ArrowBackIcon fontSize="small" /></IconButton>
                    <Button size="small" variant={isToday ? 'contained' : 'outlined'} onClick={() => { goToToday(); setPage(1); }}>Aujourd'hui</Button>
                    <IconButton size="small" onClick={() => { goToNextDay(); setPage(1); }} title="Jour suivant"><ArrowForwardIcon fontSize="small" /></IconButton>
                </Stack>
                {(startDate || endDate) && (
                    <Button size="small" onClick={() => { setStartDate(''); setEndDate(''); setPage(1); }}>Effacer les dates</Button>
                )}
            </FilterBar>

            <Paper variant="outlined" sx={{ borderRadius: 1.5, overflow: 'hidden' }}>
                {loading ? (
                    <EmptyState title="Chargement…" mascot="thinking" />
                ) : filteredTransactions.length === 0 ? (
                    <EmptyState title="Aucune dispensation" description="Aucune dispensation ne correspond à ces filtres." />
                ) : isMobile ? (
                    pagedTransactions.map((tx, i) => (
                        <Box key={tx.id} onClick={() => navigate(`/healthcare/pharmacy/dispensing/${tx.id}`)}
                            sx={{ px: 1.5, py: 1.25, borderTop: i ? '1px solid' : 'none', borderColor: 'divider', cursor: 'pointer', display: 'flex', gap: 1, alignItems: 'center' }}>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Typography variant="body2" fontWeight={600} noWrap>{tx.patient_name || 'Client comptoir'}</Typography>
                                <Typography variant="caption" color="text.secondary" component="div" noWrap>
                                    {formatDisplayDate(tx.dispensed_at)} {formatTime(tx.dispensed_at)} · {tx.items_count || tx.items?.length || 0} article(s)
                                </Typography>
                            </Box>
                            <Typography variant="body2" fontWeight={600} sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{fmtXAF(tx.total_amount)}</Typography>
                        </Box>
                    ))
                ) : (
                    <TableContainer sx={{ border: 'none', borderRadius: 0 }}>
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell>N°</TableCell>
                                    <TableCell>Date</TableCell>
                                    <TableCell>Patient</TableCell>
                                    <TableCell>Prescripteur</TableCell>
                                    <TableCell align="right">Articles</TableCell>
                                    <TableCell align="right">Montant</TableCell>
                                    <TableCell>Statut</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {pagedTransactions.map(tx => (
                                    <TableRow key={tx.id} hover sx={{ cursor: 'pointer' }} onClick={() => navigate(`/healthcare/pharmacy/dispensing/${tx.id}`)}>
                                        <TableCell sx={{ color: 'text.secondary', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{tx.dispensing_number || '—'}</TableCell>
                                        <TableCell sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{formatDisplayDate(tx.dispensed_at)} <Typography component="span" variant="caption" color="text.secondary">{formatTime(tx.dispensed_at)}</Typography></TableCell>
                                        <TableCell><Typography variant="body2" fontWeight={600}>{tx.patient_name || 'Client comptoir'}</Typography></TableCell>
                                        <TableCell sx={{ color: 'text.secondary' }}>{tx.prescriber_name ? `Dr ${tx.prescriber_name}` : '—'}</TableCell>
                                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{tx.items_count || tx.items?.length || 0}</TableCell>
                                        <TableCell align="right" sx={{ fontWeight: 600, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{fmtXAF(tx.total_amount)}</TableCell>
                                        <TableCell><StatusChip label={STATUS_LABEL[tx.status] || tx.status_display || 'Délivré'} tone={STATUS_TONE[tx.status] || 'neutral'} dot /></TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                )}
            </Paper>
            {filteredTransactions.length > PAGE_SIZE && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1.5, flexWrap: 'wrap', gap: 1 }}>
                    <Typography variant="caption" color="text.secondary">
                        {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filteredTransactions.length)} sur {filteredTransactions.length}
                    </Typography>
                    <Pagination count={pageCount} page={currentPage} onChange={(_, p) => setPage(p)} size="small" shape="rounded" />
                </Box>
            )}
        </Box>
    );
};

export default DispensingList;
