import React, { useState, useEffect } from 'react';
import {
    Box, Card, CardContent, Grid, TextField, Typography, Chip, IconButton,
    InputAdornment, Stack, useTheme, Button, Paper,
} from '@mui/material';
import {
    Add as AddIcon, Search as SearchIcon, PregnantWoman as MaternityIcon,
    ArrowForward,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import dayjs from 'dayjs';
import 'dayjs/locale/fr';
import maternityAPI from '../../../services/maternityAPI';
import LoadingState from '../../../components/LoadingState';
import { formatDate as formatDisplayDate } from '../../../utils/formatters';
import { StatusChip, EmptyState } from '../../../components/healthcare/HealthUI';

dayjs.locale('fr');

const STATUS_LABELS = { ongoing: 'En cours', delivered: 'Accouchée', terminated: 'Interrompue' };
const STATUS_COLORS = { ongoing: 'info', delivered: 'success', terminated: 'default' };

// Terme actuel en semaines d'aménorrhée (SA) depuis la date des dernières règles
const termeActuel = (ddr) => {
    if (!ddr) return '';
    const jours = Math.floor((new Date() - new Date(`${String(ddr).slice(0, 10)}T00:00:00`)) / 86400000);
    if (jours < 0) return '';
    const sa = Math.floor(jours / 7);
    const j = jours % 7;
    return `${sa} SA${j ? ` + ${j} j` : ''}`;
};

export default function PregnancyList() {
    const theme = useTheme();
    const navigate = useNavigate();
    const { enqueueSnackbar } = useSnackbar();
    const [pregnancies, setPregnancies] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');

    useEffect(() => {
        maternityAPI.getPregnancies({ search, page_size: 50 }).then(data => {
            setPregnancies(Array.isArray(data) ? data : data.results || []);
        }).catch(() => {
            enqueueSnackbar('Erreur lors du chargement des dossiers de grossesse', { variant: 'error' });
        }).finally(() => setLoading(false));
    }, [search]);

    if (loading) return <LoadingState />;

    return (
        <Box sx={{ p: { xs: 2, md: 3 } }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                <Box>
                    <Typography variant="h5" fontWeight={600}>Maternité</Typography>
                    <Typography variant="body2" color="text.secondary">
                        {pregnancies.length} dossier{pregnancies.length > 1 ? 's' : ''} de grossesse
                    </Typography>
                </Box>
                <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate('/healthcare/maternity/new')}>
                    Nouveau dossier
                </Button>
            </Stack>

            <TextField
                fullWidth placeholder="Rechercher une patiente..." value={search}
                onChange={(e) => setSearch(e.target.value)}
                InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }}
                sx={{ mb: 3 }}
            />

            <Grid container spacing={2}>
                {pregnancies.map(p => (
                    <Grid item xs={12} sm={6} md={4} key={p.id}>
                        <Card
                            sx={{ cursor: 'pointer', '&:hover': { borderColor: 'primary.main' } }}
                            onClick={() => navigate(`/healthcare/maternity/${p.id}`)}
                        >
                            <CardContent>
                                <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                                    <Stack direction="row" alignItems="center" spacing={1}>

                                        <Typography variant="subtitle1" fontWeight="700">
                                            {p.patient_details?.name}
                                        </Typography>
                                    </Stack>
                                    <StatusChip label={STATUS_LABELS[p.status] || p.status} tone={STATUS_COLORS[p.status]} dot />
                                </Stack>
                                {p.status === 'ongoing' && termeActuel(p.lmp_date) && (
                                    <Typography variant="body2" fontWeight={600} sx={{ mt: 1 }}>
                                        {termeActuel(p.lmp_date)}
                                    </Typography>
                                )}
                                <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                                    DPA : {p.expected_delivery_date ? formatDisplayDate(p.expected_delivery_date) : 'Non renseignée'}
                                </Typography>
                                {p.status === 'ongoing' && (
                                    <Typography variant="caption" display="block"
                                        color={p.next_visit_date && p.next_visit_date < new Date().toISOString().slice(0, 10) ? 'error.main' : 'text.secondary'}>
                                        Prochaine CPN : {p.next_visit_date ? formatDisplayDate(p.next_visit_date) : 'à programmer'}
                                        {p.next_visit_date && p.next_visit_date < new Date().toISOString().slice(0, 10) ? ' (dépassée)' : ''}
                                    </Typography>
                                )}
                                {p.last_visit_date && (
                                    <Typography variant="caption" color="text.secondary" display="block">
                                        Dernière CPN : {formatDisplayDate(p.last_visit_date)}
                                    </Typography>
                                )}
                                {(p.overdue_vaccines || []).map((v, i) => (
                                    <StatusChip key={i} sx={{ mt: 0.75, mr: 0.5 }} tone="error"
                                        label={`${v.vaccine}${v.dose ? ` dose ${v.dose}` : ''} en retard de ${v.days_late} j`} />
                                ))}
                                <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1 }}>
                                    <IconButton size="small"><ArrowForward fontSize="small" /></IconButton>
                                </Stack>
                            </CardContent>
                        </Card>
                    </Grid>
                ))}
                {pregnancies.length === 0 && (
                    <Grid item xs={12}>
                        <Paper variant="outlined" sx={{ borderRadius: 1.5 }}>
                            <EmptyState title="Aucun dossier de grossesse" description="Les suivis de grossesse créés apparaîtront ici." />
                        </Paper>
                    </Grid>
                )}
            </Grid>
        </Box>
    );
}
