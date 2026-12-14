import React, { useState, useEffect } from 'react';
import {
    Box,
    Button,
    Card,
    CardContent,
    Grid,
    Typography,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Chip,
    Paper,
    Avatar,
    Tooltip
} from '@mui/material';
import {
    Add as AddIcon,
    Refresh as RefreshIcon,
    AccessTime as WaitingIcon,
    CheckCircle as CompletedIcon,
    PlayArrow as InProgressIcon,
    LocalHospital as HospitalIcon,
    Done as DoneIcon
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import patientAPI from '../../../services/patientAPI';
import TriageModal from './TriageModal';
import { useSnackbar } from 'notistack';
import { formatTime } from '../../../utils/formatters';
import PageHeader from '../../../components/common/PageHeader';
import { StatusChip, StatTile, StatStrip, SectionCard, EmptyState, VISIT_STATUS, humanize, formatMinutes } from '../../../components/healthcare/HealthUI';

const VisitsDashboard = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { enqueueSnackbar } = useSnackbar();
    const [loading, setLoading] = useState(false);
    const [visits, setVisits] = useState([]);

    // Triage Modal State
    const [triageModalOpen, setTriageModalOpen] = useState(false);
    const [selectedVisit, setSelectedVisit] = useState(null);

    const [stats, setStats] = useState({
        total: 0,
        waiting: 0,
        in_progress: 0,
        completed: 0
    });

    useEffect(() => {
        fetchVisits();
        const interval = setInterval(fetchVisits, 60000);
        return () => clearInterval(interval);
    }, []);

    const fetchVisits = async () => {
        setLoading(true);
        try {
            const data = await patientAPI.getTodayVisits();

            // API returns { total, waiting, in_consultation, at_lab, at_pharmacy, completed, cancelled, active_visits }
            const visitList = data.active_visits || [];
            setVisits(visitList);

            const newStats = {
                total: data.total || 0,
                waiting: data.waiting || 0,
                in_progress: (data.in_consultation || 0) + (data.at_lab || 0) + (data.at_pharmacy || 0),
                completed: data.completed || 0
            };
            setStats(newStats);

        } catch (error) {
            console.error('Error fetching visits:', error);
        } finally {
            setLoading(false);
        }
    };

    const getStatusChip = (status, display) => {
        const config = VISIT_STATUS[status] || { label: display || humanize(status), tone: 'neutral' };
        return <StatusChip label={config.label} tone={config.tone} dot />;
    };

    const priorityChip = (priority) => {
        if (priority === 'emergency') return <StatusChip label="Urgence" tone="error" />;
        if (priority === 'urgent') return <StatusChip label="Urgent" tone="warning" />;
        return <Typography variant="body2" color="text.secondary">Normale</Typography>;
    };

    const handleOpenTriage = (visit) => {
        setSelectedVisit(visit);
        setTriageModalOpen(true);
    };

    const handleCompleteVisit = async (visit) => {
        try {
            await patientAPI.updateVisitStatus(visit.id, 'complete');
            enqueueSnackbar('Visite terminée', { variant: 'success' });
            fetchVisits();
        } catch (error) {
            console.error('Error completing visit:', error);
            enqueueSnackbar('Erreur lors de la clôture', { variant: 'error' });
        }
    };

    // Séparer visites actives et terminées
    const activeVisits = visits.filter(v => !['completed', 'cancelled', 'no_show'].includes(v.status));
    const completedVisits = visits.filter(v => ['completed', 'cancelled', 'no_show'].includes(v.status));

    const hasComplaint = visits.some(v => v.chief_complaint);
    const todayLabel = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

    return (
        <Box>
            <PageHeader
                title="Visites du jour"
                subtitle={todayLabel.charAt(0).toUpperCase() + todayLabel.slice(1)}
                actions={(
                    <>
                        <Button startIcon={<RefreshIcon />} onClick={fetchVisits} variant="outlined" disabled={loading}>
                            Actualiser
                        </Button>
                        <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate('/healthcare/visits/new')}>
                            Nouvelle visite
                        </Button>
                    </>
                )}
            />

            <StatStrip>
                <StatTile label="Total aujourd'hui" value={stats.total} />
                <StatTile label="En attente" value={stats.waiting} tone="warning" />
                <StatTile label="En cours" value={stats.in_progress} tone="primary" />
                <StatTile label="Terminées" value={stats.completed} tone="success" />
            </StatStrip>

            <SectionCard title={`File d'attente (${activeVisits.length})`} subtitle="Patients présents, du plus récent au plus ancien" noPadding sx={{ mb: 2.5 }}>
                <TableContainer sx={{ border: 'none', borderRadius: 0 }}>
                    <Table size="small" sx={{ minWidth: 720 }}>
                        <TableHead>
                            <TableRow>
                                <TableCell sx={{ width: 70 }}>Arrivée</TableCell>
                                <TableCell>Patient</TableCell>
                                <TableCell>Type</TableCell>
                                {hasComplaint && <TableCell>Motif</TableCell>}
                                <TableCell>Priorité</TableCell>
                                <TableCell>Étape</TableCell>
                                <TableCell sx={{ width: 90 }}>Attente</TableCell>
                                <TableCell align="right">Actions</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {loading && activeVisits.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={8} align="center" sx={{ py: 4, color: 'text.secondary' }}>Chargement…</TableCell>
                                </TableRow>
                            ) : activeVisits.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={8} sx={{ borderBottom: 0 }}><EmptyState title="Aucun patient en attente" description="Les patients enregistrés à l'accueil apparaîtront ici." mascot="thumbup" compact /></TableCell>
                                </TableRow>
                            ) : (
                                activeVisits.map((visit) => (
                                    <TableRow key={visit.id} hover>
                                        <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatTime(visit.arrived_at || visit.created_at)}</TableCell>
                                        <TableCell>
                                            <Typography
                                                variant="body2"
                                                sx={{ fontWeight: 600, cursor: visit.patient ? 'pointer' : 'default', '&:hover': visit.patient ? { color: 'primary.main' } : {} }}
                                                onClick={() => visit.patient && navigate(`/healthcare/patients/${visit.patient}`)}
                                            >
                                                {visit.patient_name}
                                            </Typography>
                                            {visit.visit_number && (
                                                <Typography variant="caption" color="text.secondary">{visit.visit_number}</Typography>
                                            )}
                                        </TableCell>
                                        <TableCell>{visit.visit_type_display || humanize(visit.visit_type) || 'Visite'}</TableCell>
                                        {hasComplaint && <TableCell sx={{ maxWidth: 220 }}>{visit.chief_complaint || '—'}</TableCell>}
                                        <TableCell>{priorityChip(visit.priority)}</TableCell>
                                        <TableCell>{getStatusChip(visit.status, visit.status_display)}</TableCell>
                                        <TableCell sx={{ fontVariantNumeric: 'tabular-nums', color: visit.wait_time > 60 ? 'warning.dark' : 'text.primary' }}>
                                            {formatMinutes(visit.wait_time)}
                                        </TableCell>
                                        <TableCell align="right">
                                            <Box sx={{ display: 'flex', gap: 0.75, justifyContent: 'flex-end' }}>
                                                {['checked_in', 'registered'].includes(visit.status) && (
                                                    <Button size="small" variant="contained" onClick={() => handleOpenTriage(visit)}>
                                                        Constantes
                                                    </Button>
                                                )}
                                                {!['completed', 'cancelled'].includes(visit.status) && (
                                                    <Button
                                                        size="small"
                                                        variant="outlined"
                                                        color="inherit"
                                                        onClick={() => handleCompleteVisit(visit)}
                                                        startIcon={<DoneIcon />}
                                                        title="Terminer la visite"
                                                    >
                                                        Terminer
                                                    </Button>
                                                )}
                                            </Box>
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </TableContainer>
            </SectionCard>

            {completedVisits.length > 0 && (
                <SectionCard title={`Terminées (${completedVisits.length})`} noPadding>
                    <TableContainer sx={{ border: 'none', borderRadius: 0 }}>
                        <Table size="small" sx={{ minWidth: 560 }}>
                            <TableHead>
                                <TableRow>
                                    <TableCell sx={{ width: 70 }}>Arrivée</TableCell>
                                    <TableCell>Patient</TableCell>
                                    <TableCell>Type</TableCell>
                                    {hasComplaint && <TableCell>Motif</TableCell>}
                                    <TableCell>Statut</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {completedVisits.map((visit) => (
                                    <TableRow key={visit.id}>
                                        <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatTime(visit.arrived_at || visit.created_at)}</TableCell>
                                        <TableCell>{visit.patient_name}</TableCell>
                                        <TableCell>{visit.visit_type_display || humanize(visit.visit_type) || 'Visite'}</TableCell>
                                        {hasComplaint && <TableCell>{visit.chief_complaint || '—'}</TableCell>}
                                        <TableCell>{getStatusChip(visit.status, visit.status_display)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                </SectionCard>
            )}

            {/* Triage Modal */}
            {selectedVisit && (
                <TriageModal
                    open={triageModalOpen}
                    onClose={() => setTriageModalOpen(false)}
                    visit={selectedVisit}
                    onVitalsSaved={fetchVisits}
                />
            )}
        </Box>
    );
};

export default VisitsDashboard;
