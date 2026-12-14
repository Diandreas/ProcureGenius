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
    Tooltip,
    IconButton,
    Menu,
    MenuItem,
    ListItemIcon,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogContentText,
    DialogActions
} from '@mui/material';
import {
    Add as AddIcon,
    Refresh as RefreshIcon,
    AccessTime as WaitingIcon,
    CheckCircle as CompletedIcon,
    PlayArrow as InProgressIcon,
    LocalHospital as HospitalIcon,
    Done as DoneIcon,
    MoreVert as MoreIcon,
    Person as PersonIcon
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useModules } from '../../../contexts/ModuleContext';
import { useTranslation } from 'react-i18next';
import patientAPI from '../../../services/patientAPI';
import TriageModal from './TriageModal';
import { useSnackbar } from 'notistack';
import { formatTime } from '../../../utils/formatters';
import PageHeader from '../../../components/common/PageHeader';
import { StatusChip, StatTile, StatStrip, SectionCard, EmptyState, VISIT_STATUS, VISIT_TYPE_LABELS, humanize, formatMinutes } from '../../../components/healthcare/HealthUI';

const VisitsDashboard = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { enqueueSnackbar } = useSnackbar();
    const [loading, setLoading] = useState(false);
    const [visits, setVisits] = useState([]);
    const [finishedVisits, setFinishedVisits] = useState([]);
    const [showFinished, setShowFinished] = useState(false);
    const [menu, setMenu] = useState({ anchor: null, visit: null });
    const [toClose, setToClose] = useState(null);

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
            setFinishedVisits(data.completed_visits || []);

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
        if (priority === 'emergency') return <StatusChip label="Urgence vitale" tone="error" />;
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
        } finally {
            setToClose(null);
        }
    };

    // Action principale : elle dépend de l'étape du patient, et n'est proposée que si
    // le compte a accès au module visé (sinon la ligne ouvre simplement la fiche patient).
    const { hasModule } = useModules();
    const MODULE_OF = [['/healthcare/laboratory', 'laboratory'], ['/healthcare/imaging', 'imaging'], ['/healthcare/pharmacy', 'pharmacy'],
        ['/healthcare/consultations', 'consultations'], ['/healthcare/vaccination', 'vaccination'], ['/invoices', 'invoices']];
    const mainAction = (visit) => {
        const action = mainActionFor(visit);
        if (!action || !action.path) return action;
        const mod = MODULE_OF.find(([p]) => action.path.startsWith(p));
        if (mod && !hasModule(mod[1])) return null;
        return { ...action, run: () => navigate(action.path) };
    };
    const mainActionFor = (visit) => {
        const n = visit.next_step || {};
        switch (visit.status) {
            case 'checked_in':
            case 'registered':
                // Le premier geste dépend du motif de venue
                if (visit.visit_type === 'vaccination') return { label: 'Vacciner', path: '/healthcare/vaccination' };
                if (['laboratory', 'lab_results'].includes(visit.visit_type)) {
                    return n.lab_order_id
                        ? { label: 'Voir la demande labo', path: `/healthcare/laboratory/${n.lab_order_id}` }
                        : { label: 'Demande labo', path: `/healthcare/laboratory/new?patientId=${visit.patient}` };
                }
                if (['pharmacy', 'prescription_renewal'].includes(visit.visit_type)) {
                    return { label: 'Délivrer', path: `/healthcare/pharmacy/dispense/new?patientId=${visit.patient}` };
                }
                return { label: 'Constantes', run: () => handleOpenTriage(visit) };
            case 'waiting_consultation':
            case 'waiting_doctor':
            case 'in_consultation':
                return {
                    label: visit.status === 'in_consultation' ? 'Voir la consultation' : 'Consulter',
                    path: n.consultation_id ? `/healthcare/consultations/${n.consultation_id}/edit` : `/healthcare/consultations/new?patientId=${visit.patient}`,
                };
            case 'waiting_lab':
            case 'in_lab':
            case 'waiting_results':
                if (n.lab_order_id) return { label: 'Voir la demande labo', path: `/healthcare/laboratory/${n.lab_order_id}` };
                if (n.imaging_order_id) return { label: "Voir l'imagerie", path: `/healthcare/imaging/${n.imaging_order_id}` };
                return { label: 'Voir le labo', path: '/healthcare/laboratory/orders' };
            case 'waiting_pharmacy':
                return {
                    label: 'Délivrer',
                    path: n.prescription_id ? `/healthcare/pharmacy/dispense/new?prescription=${n.prescription_id}` : `/healthcare/pharmacy/dispense/new?patientId=${visit.patient}`,
                };
            case 'at_pharmacy':
                return { label: 'Encaisser', path: `/invoices?search=${encodeURIComponent(visit.patient_name || '')}` };
            default:
                return null;
        }
    };

    const activeVisits = visits.filter(v => !['completed', 'cancelled', 'no_show'].includes(v.status));
    const completedVisits = finishedVisits;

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

            <SectionCard title={`File d'attente (${activeVisits.length})`} subtitle="Urgences d'abord, puis par ordre d'arrivée" noPadding sx={{ mb: 2.5 }}>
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
                                activeVisits.map((visit) => {
                                    const action = mainAction(visit);
                                    return (
                                    <TableRow key={visit.id} hover sx={{ cursor: 'pointer' }}
                                        onClick={() => (action ? action.run() : visit.patient && navigate(`/healthcare/patients/${visit.patient}`))}>
                                        <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatTime(visit.arrived_at || visit.created_at)}</TableCell>
                                        <TableCell>
                                            <Typography
                                                variant="body2"
                                                sx={{ fontWeight: 600 }}
                                            >
                                                {visit.patient_name}
                                            </Typography>
                                            {visit.visit_number && (
                                                <Typography variant="caption" color="text.secondary">{visit.visit_number}</Typography>
                                            )}
                                        </TableCell>
                                        <TableCell>{VISIT_TYPE_LABELS[visit.visit_type] || visit.visit_type_display || humanize(visit.visit_type) || 'Visite'}</TableCell>
                                        {hasComplaint && <TableCell sx={{ maxWidth: 220 }}>{visit.chief_complaint || '—'}</TableCell>}
                                        <TableCell>{priorityChip(visit.priority)}</TableCell>
                                        <TableCell>{getStatusChip(visit.status, visit.status_display)}</TableCell>
                                        <TableCell sx={{ fontVariantNumeric: 'tabular-nums', color: visit.wait_time > 60 ? 'warning.dark' : 'text.primary' }}>
                                            {formatMinutes(visit.wait_time)}
                                        </TableCell>
                                        <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                                            <Box sx={{ display: 'flex', gap: 0.5, justifyContent: 'flex-end', alignItems: 'center' }}>
                                                {action && (
                                                    <Button size="small" variant={['registered', 'checked_in', 'waiting_consultation', 'waiting_pharmacy'].includes(visit.status) ? 'contained' : 'outlined'}
                                                        onClick={action.run} sx={{ whiteSpace: 'nowrap' }}>
                                                        {action.label}
                                                    </Button>
                                                )}
                                                <IconButton size="small" aria-label="Plus d'actions" onClick={(e) => setMenu({ anchor: e.currentTarget, visit })}>
                                                    <MoreIcon fontSize="small" />
                                                </IconButton>
                                            </Box>
                                        </TableCell>
                                    </TableRow>
                                    );
                                })
                            )}
                        </TableBody>
                    </Table>
                </TableContainer>
            </SectionCard>

            {completedVisits.length > 0 && (
                <SectionCard title={`Terminées (${completedVisits.length})`} noPadding
                    actions={<Button size="small" onClick={() => setShowFinished(!showFinished)}>{showFinished ? 'Masquer' : 'Afficher'}</Button>}>
                    {showFinished && (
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
                                    <TableRow key={visit.id} hover sx={{ cursor: 'pointer' }} onClick={() => visit.patient && navigate(`/healthcare/patients/${visit.patient}`)}>
                                        <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatTime(visit.arrived_at || visit.created_at)}</TableCell>
                                        <TableCell sx={{ fontWeight: 600 }}>{visit.patient_name}</TableCell>
                                        <TableCell>{VISIT_TYPE_LABELS[visit.visit_type] || visit.visit_type_display || humanize(visit.visit_type) || 'Visite'}</TableCell>
                                        {hasComplaint && <TableCell>{visit.chief_complaint || '—'}</TableCell>}
                                        <TableCell>{getStatusChip(visit.status, visit.status_display)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                    )}
                </SectionCard>
            )}

            <Menu anchorEl={menu.anchor} open={Boolean(menu.anchor)} onClose={() => setMenu({ anchor: null, visit: null })}>
                <MenuItem onClick={() => { const v = menu.visit; setMenu({ anchor: null, visit: null }); navigate(`/healthcare/patients/${v.patient}`); }}>
                    <ListItemIcon><PersonIcon fontSize="small" /></ListItemIcon>Fiche du patient
                </MenuItem>
                {menu.visit && !(['registered', 'checked_in'].includes(menu.visit.status) && mainAction(menu.visit)?.label === 'Constantes') && (
                    <MenuItem onClick={() => { const v = menu.visit; setMenu({ anchor: null, visit: null }); handleOpenTriage(v); }}>
                        <ListItemIcon><WaitingIcon fontSize="small" /></ListItemIcon>Constantes et priorité
                    </MenuItem>
                )}
                <MenuItem onClick={() => { const v = menu.visit; setMenu({ anchor: null, visit: null }); setToClose(v); }}>
                    <ListItemIcon><DoneIcon fontSize="small" /></ListItemIcon>Terminer la visite…
                </MenuItem>
            </Menu>

            <Dialog open={Boolean(toClose)} onClose={() => setToClose(null)} maxWidth="xs" fullWidth>
                <DialogTitle>Terminer la visite ?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        La visite de {toClose?.patient_name} sera close et sortira de la file d'attente.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setToClose(null)} color="inherit">Annuler</Button>
                    <Button variant="contained" onClick={() => handleCompleteVisit(toClose)}>Terminer la visite</Button>
                </DialogActions>
            </Dialog>

            {/* Triage Modal */}
            {selectedVisit && (
                <TriageModal key={selectedVisit.id}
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
