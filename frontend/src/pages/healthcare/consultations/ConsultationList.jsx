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
    MedicalServices as StethoscopeIcon,
    History as HistoryIcon,
    CalendarMonth as CalendarIcon,
    Person as PersonIcon,
    LocalHospital as HospitalIcon,
    ArrowBack as ArrowBackIcon,
    ArrowForward as ArrowForwardIcon,
    Today as TodayIcon,
    AccessTime as ClockIcon,
    PlayArrow as StartIcon,
    Warning as WarningIcon,
    CheckCircle as CheckIcon
} from '@mui/icons-material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useCurrentUser from '../../../hooks/useCurrentUser';
import consultationAPI from '../../../services/consultationAPI';
import { formatDate as formatDisplayDate, formatTime } from '../../../utils/formatters';
import useAutoRefresh from '../../../hooks/useAutoRefresh';
import PageHeader from '../../../components/common/PageHeader';
import { StatusChip, StatTile, StatStrip, SectionCard, FilterBar, EmptyState, formatMinutes, VISIT_STATUS, CONSULTATION_STATUS } from '../../../components/healthcare/HealthUI';
import { useSnackbar } from 'notistack';

const ConsultationList = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { user } = useCurrentUser();
    const { enqueueSnackbar } = useSnackbar();
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

    const [loading, setLoading] = useState(false);
    const [consultations, setConsultations] = useState([]);
    const [showCompleted, setShowCompleted] = useState(false);

    const [searchParams, setSearchParams] = useSearchParams();

    // Local date helpers (avoid UTC timezone bugs)
    const toLocalDateStr = (date) => {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    };
    const parseLocalDate = (str) => {
        const [y, m, d] = str.split('-').map(Number);
        return new Date(y, m - 1, d);
    };
    const getTodayStr = () => toLocalDateStr(new Date());

    const search = searchParams.get('search') || '';
    const statusFilter = searchParams.get('status') || 'all';
    const startDate = searchParams.get('startDate') || getTodayStr();
    const endDate = searchParams.get('endDate') || getTodayStr();

    const updateParam = (key, value) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            if (value && value !== 'all') next.set(key, value);
            else next.delete(key);
            return next;
        }, { replace: true });
    };
    const setSearch = (v) => updateParam('search', v);
    const setStatusFilter = (v) => updateParam('status', v);

    // Atomic date range update (avoids race condition with two separate setSearchParams)
    const setDateRange = (start, end) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            if (start) next.set('startDate', start); else next.delete('startDate');
            if (end) next.set('endDate', end); else next.delete('endDate');
            next.delete('status');
            return next;
        }, { replace: true });
    };


    const fetchConsultations = async () => {
        setLoading(true);
        try {
            const params = { search };

            // Date filters
            if (startDate) params.start_date = startDate;
            if (endDate) params.end_date = endDate;

            const data = await consultationAPI.getConsultations(params);
            setConsultations(Array.isArray(data) ? data : data.results || []);
        } catch (error) {
            console.error('Error fetching consultations:', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchConsultations();
    }, [search, startDate, endDate]);

    // Auto-refresh when notification system detects new consultation data
    useAutoRefresh('consultations', fetchConsultations);

    // Date navigation helpers
    const goToPreviousDay = () => {
        const currentDate = startDate ? parseLocalDate(startDate) : new Date();
        currentDate.setDate(currentDate.getDate() - 1);
        const newDate = toLocalDateStr(currentDate);
        setDateRange(newDate, newDate);
    };

    const goToToday = () => {
        const today = getTodayStr();
        setDateRange(today, today);
    };

    const goToNextDay = () => {
        const currentDate = startDate ? parseLocalDate(startDate) : new Date();
        currentDate.setDate(currentDate.getDate() + 1);
        const newDate = toLocalDateStr(currentDate);
        setDateRange(newDate, newDate);
    };

    const getStatusChip = (status) => {
        const config = {
            waiting: { label: 'En attente', color: 'default', bgColor: alpha(theme.palette.grey[500], 0.1) },
            vitals_pending: { label: 'Paramètres à prendre', color: 'info', bgColor: alpha(theme.palette.info.main, 0.1) },
            ready_for_doctor: { label: 'Prêt pour médecin', color: 'warning', bgColor: alpha(theme.palette.warning.main, 0.1) },
            in_consultation: { label: 'En Consultation', color: 'primary', bgColor: alpha(theme.palette.primary.main, 0.1) },
            completed: { label: 'Terminé', color: 'success', bgColor: alpha(theme.palette.success.main, 0.1) },
            cancelled: { label: 'Annulé', color: 'error', bgColor: alpha(theme.palette.error.main, 0.1) },
        }[status] || { label: status, color: 'default', bgColor: alpha(theme.palette.grey[500], 0.1) };

        return (
            <Chip
                label={config.label}
                size="small"
                sx={{
                    bgcolor: config.bgColor,
                    color: `${config.color}.main`,
                    fontWeight: 600,
                    fontSize: isMobile ? '0.688rem' : '0.75rem'
                }}
            />
        );
    };

    const periodConsultations = consultations.filter(c => {
        // Date filter (client-side for additional filtering)
        if (startDate || endDate) {
            const consultDate = new Date(c.consultation_date);
            if (startDate) {
                const start = new Date(startDate);
                start.setHours(0, 0, 0, 0);
                if (consultDate < start) return false;
            }
            if (endDate) {
                const end = new Date(endDate);
                end.setHours(23, 59, 59, 999);
                if (consultDate > end) return false;
            }
        }

        return true;
    });

    // Tuiles : même période que la liste (aujourd'hui par défaut), mêmes définitions que les sections
    const isWaiting = (c) => ['waiting', 'vitals_pending', 'ready_for_doctor'].includes(c.status);
    const stats = {
        all: periodConsultations.length,
        scheduled: periodConsultations.filter(isWaiting).length,
        in_progress: periodConsultations.filter(c => c.status === 'in_consultation').length,
        completed: periodConsultations.filter(c => c.status === 'completed').length
    };
    const filteredConsultations = periodConsultations.filter(c => {
        if (statusFilter === 'scheduled') return isWaiting(c);
        if (statusFilter === 'in_progress') return c.status === 'in_consultation';
        if (statusFilter === 'completed') return c.status === 'completed';
        return true;
    });

    // Split consultations into active and completed
    const activeConsultations = filteredConsultations.filter(c => c.status !== 'completed');
    const completedConsultations = filteredConsultations.filter(c => c.status === 'completed');

    // Salle d'attente : urgences d'abord, puis par ordre d'arrivée (numérotée selon l'ordre affiché)
    const rangPriorite = (c) => ({ emergency: 0, urgent: 1 }[c.visit_priority] ?? 2);
    const waitingQueue = consultations
        .filter(isWaiting)
        .filter(c => !c.visit_status || ['registered', 'checked_in', 'waiting_consultation', 'waiting_doctor'].includes(c.visit_status))
        .sort((a, b) => (rangPriorite(a) - rangPriorite(b)) || (new Date(a.consultation_date) - new Date(b.consultation_date)));

    // Calculate wait time helper
    const getWaitTime = (dateString) => {
        const start = new Date(dateString);
        const now = new Date();
        const diffInMinutes = Math.floor((now - start) / 60000);

        if (diffInMinutes < 0) return 'Bientôt';
        if (diffInMinutes < 60) return `${diffInMinutes} min`;
        const hours = Math.floor(diffInMinutes / 60);
        const mins = diffInMinutes % 60;
        return `${hours}h ${mins}min`;
    };

    const getWaitColor = (dateString) => {
        const start = new Date(dateString);
        const now = new Date();
        const diffInMinutes = Math.floor((now - start) / 60000);
        if (diffInMinutes > 45) return theme.palette.error.main;
        if (diffInMinutes > 20) return theme.palette.warning.main;
        return theme.palette.success.main;
    };

    // Une seule source pour l'étape du patient : la visite (comme à l'accueil),
    // sinon le statut de la consultation (consultation sans visite).
    const stepOf = (c) => {
        if (c.status === 'completed' || c.status === 'cancelled' || !c.visit_status) return CONSULTATION_STATUS[c.status] || { label: c.status, tone: 'neutral' };
        return VISIT_STATUS[c.visit_status] || CONSULTATION_STATUS[c.status] || { label: c.status, tone: 'neutral' };
    };
    const statusChip = (cOrStatus) => {
        const c = typeof cOrStatus === 'string' ? (CONSULTATION_STATUS[cOrStatus] || { label: cOrStatus, tone: 'neutral' }) : stepOf(cOrStatus);
        return <StatusChip label={c.label} tone={c.tone} dot />;
    };

    // Terminée : compte rendu en lecture seule ; sinon le formulaire
    const openConsultation = (consult) => {
        navigate(`/healthcare/consultations/${consult.id}${consult.status === 'completed' ? '' : '/edit'}`);
    };

    // « Prendre en charge » : démarre la consultation (heure de début, visite « En consultation »)
    const takeCharge = async (consult) => {
        try {
            await consultationAPI.startConsultationWorkflow(consult.id);
        } catch (error) {
            if (error.response?.status !== 403) {
                enqueueSnackbar(error.response?.data?.error || 'La consultation n\'a pas pu être démarrée', { variant: 'warning' });
            }
        }
        navigate(`/healthcare/consultations/${consult.id}/edit`);
    };

    const isToday = startDate === getTodayStr() && endDate === getTodayStr();

    const renderTable = (rows) => (
        isMobile ? (
            <Box>
                {rows.map((c, i) => (
                    <Box key={c.id} onClick={() => openConsultation(c)}
                        sx={{ px: 1.5, py: 1.25, borderTop: i ? '1px solid' : 'none', borderColor: 'divider', cursor: 'pointer' }}>
                        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                            <Typography variant="body2" fontWeight={600} noWrap>{c.patient_name}</Typography>
                            {statusChip(c)}
                        </Stack>
                        <Typography variant="caption" color="text.secondary" component="div" noWrap>
                            {formatTime(c.consultation_date)}{c.doctor_name ? ` · Dr ${c.doctor_name}` : ''}{c.chief_complaint ? ` · ${c.chief_complaint}` : ''}
                        </Typography>
                    </Box>
                ))}
            </Box>
        ) : (
            <TableContainer sx={{ border: 'none', borderRadius: 0 }}>
                <Table size="small">
                    <TableHead>
                        <TableRow>
                            <TableCell sx={{ width: 110 }}>Date</TableCell>
                            <TableCell>Patient</TableCell>
                            <TableCell>Motif</TableCell>
                            <TableCell>Médecin</TableCell>
                            <TableCell>Statut</TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {rows.map((c) => (
                            <TableRow key={c.id} hover sx={{ cursor: 'pointer' }} onClick={() => openConsultation(c)}>
                                <TableCell sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                                    {isToday ? formatTime(c.consultation_date) : `${formatDisplayDate(c.consultation_date)} ${formatTime(c.consultation_date)}`}
                                </TableCell>
                                <TableCell>
                                    <Typography variant="body2" fontWeight={600}>{c.patient_name}</Typography>
                                    <Typography variant="caption" color="text.secondary">{c.patient_number}</Typography>
                                </TableCell>
                                <TableCell sx={{ maxWidth: 320 }}>
                                    <Typography variant="body2" noWrap title={c.chief_complaint || ''}>{c.chief_complaint || '—'}</Typography>
                                </TableCell>
                                <TableCell sx={{ whiteSpace: 'nowrap' }}>{c.doctor_name ? `Dr ${c.doctor_name}` : '—'}</TableCell>
                                <TableCell>{statusChip(c)}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </TableContainer>
        )
    );

    return (
        <Box>
            <PageHeader
                title="Consultations"
                subtitle="Constantes, diagnostic, ordonnance et demandes d'examens"
                actions={(
                    <Button
                        id="manual-btn-nouvelle-consultation"
                        data-testid="consult-list-btn-new"
                        variant="contained"
                        startIcon={<AddIcon />}
                        onClick={() => navigate('/healthcare/consultations/new')}
                    >
                        Nouvelle consultation
                    </Button>
                )}
            />

            {/* Salle d'attente */}
            <SectionCard
                title="Salle d'attente"
                subtitle={waitingQueue.length ? `${waitingQueue.length} patient${waitingQueue.length > 1 ? 's' : ''} à voir · urgences d'abord, puis par ordre d'arrivée` : null}
                noPadding
                sx={{ mb: 2.5 }}
            >
                {waitingQueue.length === 0 ? (
                    <EmptyState title="La salle d'attente est vide" mascot="thumbup" compact />
                ) : (
                    waitingQueue.map((patient, index) => {
                        const waitMin = Math.floor((new Date() - new Date(patient.consultation_date)) / 60000);
                        return (
                            <Box key={patient.id} sx={{
                                display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1.25,
                                borderTop: index ? '1px solid' : 'none', borderColor: 'divider',
                                bgcolor: index === 0 ? alpha(theme.palette.primary.main, 0.03) : 'transparent',
                                flexWrap: { xs: 'wrap', sm: 'nowrap' },
                            }}>
                                <Box sx={{
                                    width: 28, height: 28, borderRadius: 1, flexShrink: 0, display: 'grid', placeItems: 'center',
                                    fontSize: '0.75rem', fontWeight: 600,
                                    bgcolor: index === 0 ? 'primary.main' : 'grey.100', color: index === 0 ? '#fff' : 'text.secondary',
                                }}>
                                    {index + 1}
                                </Box>
                                <Box sx={{ flex: 1, minWidth: 0 }}>
                                    <Stack direction="row" spacing={0.75} alignItems="center">
                                        <Typography variant="body2" fontWeight={600} noWrap>{patient.patient_name}</Typography>
                                        {['urgent', 'emergency'].includes(patient.visit_priority) && (
                                            <StatusChip label={patient.visit_priority === 'emergency' ? 'Urgence vitale' : 'Urgent'} tone={patient.visit_priority === 'emergency' ? 'error' : 'warning'} />
                                        )}
                                    </Stack>
                                    <Typography variant="caption" color="text.secondary" noWrap component="div">
                                        {patient.chief_complaint || 'Motif non renseigné'}
                                    </Typography>
                                </Box>
                                <Typography variant="body2" sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: waitMin > 45 ? 'warning.dark' : 'text.secondary', minWidth: 64 }}>
                                    {waitMin < 0 ? 'Bientôt' : formatMinutes(waitMin)}
                                </Typography>
                                <Box sx={{ minWidth: { sm: 150 } }}>{statusChip(patient)}</Box>
                                <Button
                                    size="small"
                                    variant={index === 0 ? 'contained' : 'outlined'}
                                    startIcon={<StartIcon />}
                                    onClick={(e) => { e.stopPropagation(); takeCharge(patient); }}
                                    sx={{ flexShrink: 0, ml: { xs: 'auto', sm: 0 } }}
                                >
                                    Prendre en charge
                                </Button>
                            </Box>
                        );
                    })
                )}
            </SectionCard>

            <StatStrip>
                <StatTile label="Toutes" value={stats.all} active={statusFilter === 'all'} onClick={() => setStatusFilter('all')} />
                <StatTile label="En attente" value={stats.scheduled} tone="warning" active={statusFilter === 'scheduled'} onClick={() => setStatusFilter('scheduled')} />
                <StatTile label="En cours" value={stats.in_progress} tone="primary" active={statusFilter === 'in_progress'} onClick={() => setStatusFilter('in_progress')} />
                <StatTile label="Terminées" value={stats.completed} tone="success" active={statusFilter === 'completed'} onClick={() => setStatusFilter('completed')} />
            </StatStrip>

            <FilterBar>
                <TextField
                    size="small"
                    sx={{ flex: '1 1 240px' }}
                    placeholder="Patient, motif, médecin"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" color="action" /></InputAdornment> }}
                />
                <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="fr">
                    <DatePicker
                        label="Du"
                        value={startDate ? dayjs(startDate) : null}
                        onChange={(date) => setDateRange(date ? date.format('YYYY-MM-DD') : '', endDate)}
                        slotProps={{ textField: { size: 'small', sx: { width: { xs: 'calc(50% - 4px)', sm: 160 } } } }}
                        format="DD/MM/YYYY"
                    />
                    <DatePicker
                        label="Au"
                        value={endDate ? dayjs(endDate) : null}
                        onChange={(date) => setDateRange(startDate, date ? date.format('YYYY-MM-DD') : '')}
                        slotProps={{ textField: { size: 'small', sx: { width: { xs: 'calc(50% - 4px)', sm: 160 } } } }}
                        format="DD/MM/YYYY"
                    />
                </LocalizationProvider>
                <Stack direction="row" spacing={0.5}>
                    <IconButton size="small" onClick={goToPreviousDay} title="Jour précédent"><ArrowBackIcon fontSize="small" /></IconButton>
                    <Button size="small" variant={isToday ? 'contained' : 'outlined'} onClick={goToToday}>Aujourd'hui</Button>
                    <IconButton size="small" onClick={goToNextDay} title="Jour suivant"><ArrowForwardIcon fontSize="small" /></IconButton>
                </Stack>
                {(startDate || endDate) && !isToday && (
                    <Button size="small" onClick={() => setDateRange('', '')}>Toutes les dates</Button>
                )}
            </FilterBar>

            {loading ? (
                <Paper variant="outlined" sx={{ borderRadius: 1.5 }}><EmptyState title="Chargement des consultations…" mascot="thinking" /></Paper>
            ) : filteredConsultations.length === 0 ? (
                <Paper variant="outlined" sx={{ borderRadius: 1.5 }}>
                    <EmptyState title="Aucune consultation" description="Aucune consultation sur cette période." />
                </Paper>
            ) : (
                <>
                    {activeConsultations.length > 0 && (
                        <SectionCard title={`À voir et en cours (${activeConsultations.length})`} noPadding sx={{ mb: 2 }}>
                            {renderTable(activeConsultations)}
                        </SectionCard>
                    )}
                    {completedConsultations.length > 0 && (
                        <SectionCard
                            title={`Consultations terminées (${completedConsultations.length})`}
                            actions={(
                                <Button size="small" onClick={() => setShowCompleted(!showCompleted)}>
                                    {showCompleted ? 'Masquer' : 'Afficher'}
                                </Button>
                            )}
                            noPadding
                        >
                            {showCompleted && renderTable(completedConsultations)}
                        </SectionCard>
                    )}
                </>
            )}
        </Box>
    );
};

export default ConsultationList;
