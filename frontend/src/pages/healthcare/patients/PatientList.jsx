import React, { useState, useEffect, useCallback, useRef } from 'react';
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
    alpha,
    Paper,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Autocomplete,
    CircularProgress,
    Alert,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Pagination
} from '@mui/material';
import {
    Add as AddIcon,
    Search as SearchIcon,
    Edit as EditIcon,
    History as HistoryIcon,
    LocalHospital as VisitIcon,
    Person as PersonIcon,
    CheckCircle,
    Block,
    FiberNew,
    Male,
    Female,
    MergeType as MergeIcon
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import patientAPI from '../../../services/patientAPI';
import api from '../../../services/api';
import LoadingState from '../../../components/LoadingState';
import ErrorState from '../../../components/ErrorState';
import { formatDate } from '../../../utils/formatters';
import PageHeader from '../../../components/common/PageHeader';
import { StatTile, StatStrip, FilterBar, EmptyState } from '../../../components/healthcare/HealthUI';

const PatientRowActions = ({ patient, onMerge }) => {
    const navigate = useNavigate();
    return (
        <Stack direction="row" spacing={0.25} justifyContent="flex-end" onClick={(e) => e.stopPropagation()}>
            <Tooltip title="Nouvelle visite">
                <IconButton size="small" onClick={() => navigate(`/healthcare/visits/new?patient=${patient.id}`)}>
                    <VisitIcon fontSize="small" />
                </IconButton>
            </Tooltip>
            <Tooltip title="Modifier">
                <IconButton size="small" onClick={() => navigate(`/healthcare/patients/${patient.id}/edit`)}>
                    <EditIcon fontSize="small" />
                </IconButton>
            </Tooltip>
            <Tooltip title="Fusionner avec un doublon">
                <IconButton size="small" onClick={() => onMerge(patient)}>
                    <MergeIcon fontSize="small" />
                </IconButton>
            </Tooltip>
        </Stack>
    );
};

const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

const PatientAvatar = ({ name }) => (
    <Avatar sx={{ width: 32, height: 32, fontSize: '0.75rem', fontWeight: 600, bgcolor: 'grey.100', color: 'grey.700' }}>
        {initials(name)}
    </Avatar>
);

const PatientTable = ({ patients, onMerge }) => {
    const navigate = useNavigate();
    return (
        <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 1.5 }}>
            <Table size="small">
                <TableHead>
                    <TableRow>
                        <TableCell>Patient</TableCell>
                        <TableCell>N° dossier</TableCell>
                        <TableCell>Âge</TableCell>
                        <TableCell>Sexe</TableCell>
                        <TableCell>Téléphone</TableCell>
                        <TableCell>Inscrit le</TableCell>
                        <TableCell align="right">Actions</TableCell>
                    </TableRow>
                </TableHead>
                <TableBody>
                    {patients.map((patient) => (
                        <TableRow key={patient.id} hover sx={{ cursor: 'pointer' }} onClick={() => navigate(`/healthcare/patients/${patient.id}`)}>
                            <TableCell>
                                <Stack direction="row" spacing={1.25} alignItems="center">
                                    <PatientAvatar name={patient.name} />
                                    <Box sx={{ minWidth: 0 }}>
                                        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>{patient.name}</Typography>
                                        {patient.has_privilege_card && (
                                            <Typography variant="caption" color="primary.main">Carte privilège</Typography>
                                        )}
                                    </Box>
                                </Stack>
                            </TableCell>
                            <TableCell sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{patient.patient_number}</TableCell>
                            <TableCell>{patient.age != null ? `${patient.age} ans` : '—'}</TableCell>
                            <TableCell>{patient.gender === 'M' ? 'Homme' : patient.gender === 'F' ? 'Femme' : '—'}</TableCell>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>{patient.phone || '—'}</TableCell>
                            <TableCell sx={{ color: 'text.secondary' }}>{patient.created_at ? formatDate(patient.created_at) : '—'}</TableCell>
                            <TableCell align="right"><PatientRowActions patient={patient} onMerge={onMerge} /></TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </TableContainer>
    );
};

const PatientMobileList = ({ patients }) => {
    const navigate = useNavigate();
    return (
        <Paper variant="outlined" sx={{ borderRadius: 1.5, overflow: 'hidden' }}>
            {patients.map((patient, i) => (
                <Box
                    key={patient.id}
                    onClick={() => navigate(`/healthcare/patients/${patient.id}`)}
                    sx={{
                        display: 'flex', alignItems: 'center', gap: 1.25, px: 1.5, py: 1.25, cursor: 'pointer',
                        borderTop: i ? '1px solid' : 'none', borderColor: 'divider',
                        '&:active': { bgcolor: 'action.hover' },
                    }}
                >
                    <PatientAvatar name={patient.name} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>{patient.name}</Typography>
                        <Typography variant="caption" color="text.secondary" noWrap component="div">
                            {[patient.patient_number, patient.age != null ? `${patient.age} ans` : null, patient.gender === 'M' ? 'H' : patient.gender === 'F' ? 'F' : null].filter(Boolean).join(' · ')}
                        </Typography>
                    </Box>
                    <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>{patient.phone || ''}</Typography>
                </Box>
            ))}
        </Paper>
    );
};

const PatientList = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { enqueueSnackbar } = useSnackbar();
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

    const [loading, setLoading] = useState(false);
    const [patients, setPatients] = useState([]);
    const [stats, setStats] = useState({
        total: 0,
        newLast7Days: 0,
        male: 0,
        female: 0,
    });
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [page, setPage] = useState(1);
    const [totalCount, setTotalCount] = useState(0);
    const [quickFilter, setQuickFilter] = useState('');
    const [premierChargementFait, setPremierChargementFait] = useState(false);
    const derniereRequete = useRef(0);

    // Debounce 300ms — stats ne se rechargent qu'à l'init (search vide)
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(search.length >= 2 ? search : search.length === 0 ? '' : debouncedSearch);
        }, 300);
        return () => clearTimeout(timer);
    }, [search]);

    useEffect(() => {
        fetchPatients();
    }, [page, debouncedSearch, quickFilter]);

    const fetchPatients = async () => {
        const numero = ++derniereRequete.current;
        setLoading(true);
        try {
            const params = { page, page_size: 50 };
            if (debouncedSearch) params.search = debouncedSearch;
            if (quickFilter === 'male') params.gender = 'M';
            if (quickFilter === 'female') params.gender = 'F';
            if (quickFilter === 'new') {
                const d = new Date();
                d.setDate(d.getDate() - 7);
                params.created_after = d.toISOString().slice(0, 10);
            }

            const listResponse = await patientAPI.getPatients(params);
            if (numero !== derniereRequete.current) return; // une recherche plus récente est partie
            setPatients(listResponse.results || []);
            setTotalCount(listResponse.count || 0);

            // Stats globales uniquement au premier chargement (sans filtre)
            if (!debouncedSearch && !quickFilter && page === 1) {
                const sevenDaysAgo = new Date();
                sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
                const sevenDaysAgoStr = sevenDaysAgo.toISOString().slice(0, 10);
                const [totalResponse, newResponse, maleResponse, femaleResponse] = await Promise.all([
                    patientAPI.getPatients({ page: 1, page_size: 1 }),
                    patientAPI.getPatients({ page: 1, page_size: 1, created_after: sevenDaysAgoStr }),
                    patientAPI.getPatients({ page: 1, page_size: 1, gender: 'M' }),
                    patientAPI.getPatients({ page: 1, page_size: 1, gender: 'F' }),
                ]);
                setStats({
                    total: totalResponse.count || 0,
                    newLast7Days: newResponse.count || 0,
                    male: maleResponse.count || 0,
                    female: femaleResponse.count || 0,
                });
            }
        } catch (error) {
            console.error('Error fetching patients:', error);
            enqueueSnackbar(t('common.error'), { variant: 'error' });
        } finally {
            if (numero === derniereRequete.current) {
                setLoading(false);
                setPremierChargementFait(true);
            }
        }
    };

    const handleSearchChange = (e) => {
        setSearch(e.target.value);
        setPage(1);
    };

    const handleQuickFilterClick = useCallback((filterValue) => {
        setQuickFilter(prev => (prev === filterValue ? '' : filterValue));
        setPage(1);
    }, []);

    const openMerge = useCallback((patient) => {
        setMergeDialog({ open: true, primary: patient });
        setMergeSecondary(null);
        setMergeSearch('');
    }, []);

    // === Merge patients dialog ===
    const [mergeDialog, setMergeDialog] = useState({ open: false, primary: null });
    const [mergeSecondary, setMergeSecondary] = useState(null);
    const [mergeSearch, setMergeSearch] = useState('');
    const [mergeOptions, setMergeOptions] = useState([]);
    const [mergeSaving, setMergeSaving] = useState(false);

    useEffect(() => {
        if (!mergeDialog.open) return;
        const timer = setTimeout(async () => {
            try {
                const data = await patientAPI.getPatients({ search: mergeSearch, page_size: 20 });
                setMergeOptions((data.results || []).filter(p => p.id !== mergeDialog.primary?.id));
            } catch {}
        }, 300);
        return () => clearTimeout(timer);
    }, [mergeSearch, mergeDialog.open, mergeDialog.primary]);

    const handleMergeSubmit = async () => {
        if (!mergeDialog.primary || !mergeSecondary) return;
        if (!window.confirm(
            `Fusionner "${mergeSecondary.name}" → "${mergeDialog.primary.name}" ?\n\nToutes les factures, commandes labo et consultations seront transférées. Le doublon sera désactivé. Cette action est irréversible.`
        )) return;
        setMergeSaving(true);
        try {
            await api.post(`/healthcare/patients/${mergeDialog.primary.id}/merge/`, {
                secondary_patient_id: mergeSecondary.id
            });
            enqueueSnackbar(`Fusion réussie : "${mergeSecondary.name}" fusionné dans "${mergeDialog.primary.name}"`, { variant: 'success' });
            setMergeDialog({ open: false, primary: null });
            setMergeSecondary(null);
            fetchPatients();
        } catch (err) {
            const msg = err.response?.data?.error || 'Erreur lors de la fusion';
            enqueueSnackbar(msg, { variant: 'error' });
        } finally {
            setMergeSaving(false);
        }
    };

    // Filtrage géré côté API — patients est déjà filtré
    const filteredPatients = patients;

    // Stats Calculation (global backend counts)
    const totalPatients = stats.total;
    const newPatients = stats.newLast7Days;
    const malePatients = stats.male;
    const femalePatients = stats.female;

    // Loading & Error States
    if (!premierChargementFait && loading) return <LoadingState message={t('patients.loading', 'Chargement des patients...')} />;

    return (
        <Box>
            <PageHeader
                title={t('patients.title', 'Patients')}
                subtitle="Dossier unique : identité, antécédents, visites, examens et factures"
                actions={(
                    <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate('/healthcare/patients/new')}>
                        Nouveau patient
                    </Button>
                )}
            />

            <StatStrip>
                <StatTile label="Tous les patients" value={totalPatients} active={quickFilter === ''} onClick={() => handleQuickFilterClick('')} />
                <StatTile label="Nouveaux (7 j)" value={newPatients} active={quickFilter === 'new'} onClick={() => handleQuickFilterClick('new')} />
                <StatTile label="Hommes" value={malePatients} active={quickFilter === 'male'} onClick={() => handleQuickFilterClick('male')} />
                <StatTile label="Femmes" value={femalePatients} active={quickFilter === 'female'} onClick={() => handleQuickFilterClick('female')} />
            </StatStrip>

            <FilterBar>
                <TextField
                    id="manual-input-search-patients"
                    size="small"
                    sx={{ flex: 1, minWidth: 220 }}
                    placeholder="Rechercher par nom, n° de dossier ou téléphone"
                    value={search}
                    onChange={handleSearchChange}
                    InputProps={{
                        startAdornment: (
                            <InputAdornment position="start">
                                <SearchIcon fontSize="small" color="action" />
                            </InputAdornment>
                        ),
                        endAdornment: loading ? <CircularProgress size={16} /> : null,
                    }}
                />
                <Typography variant="body2" color="text.secondary" sx={{ px: 0.5, whiteSpace: 'nowrap' }}>
                    {totalCount} résultat{totalCount > 1 ? 's' : ''}
                </Typography>
            </FilterBar>

            {filteredPatients.length > 0 && (
                isMobile
                    ? <PatientMobileList patients={filteredPatients} />
                    : <PatientTable patients={filteredPatients} onMerge={openMerge} />
            )}

            {totalCount > 50 && (
                <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
                    <Pagination count={Math.ceil(totalCount / 50)} page={page} onChange={(_, p) => setPage(p)} size="small" shape="rounded" />
                </Box>
            )}

            {!loading && filteredPatients.length === 0 && (
                <Paper variant="outlined" sx={{ borderRadius: 1.5 }}>
                    <EmptyState
                        title="Aucun patient trouvé"
                        mascot="thinking"
                        description="Modifiez la recherche ou retirez le filtre."
                        action={<Button variant="outlined" onClick={() => { setSearch(''); setQuickFilter(''); }}>Effacer les filtres</Button>}
                    />
                </Paper>
            )}

            {/* Merge Dialog */}
            <Dialog open={mergeDialog.open} onClose={() => setMergeDialog({ open: false, primary: null })} maxWidth="sm" fullWidth>
                <DialogTitle>Fusionner un doublon patient</DialogTitle>
                <DialogContent>
                    <Alert severity="warning" sx={{ mb: 2 }}>
                        Toutes les données du doublon (factures, labo, consultations) seront transférées vers le patient principal. Le doublon sera désactivé.
                    </Alert>
                    <Typography variant="body2" sx={{ mb: 2 }}>
                        <strong>Patient principal (conservé) :</strong> {mergeDialog.primary?.name}
                    </Typography>
                    <Autocomplete
                        options={mergeOptions}
                        getOptionLabel={p => p.name || ''}
                        value={mergeSecondary}
                        onChange={(_, v) => setMergeSecondary(v)}
                        onInputChange={(_, v) => setMergeSearch(v)}
                        isOptionEqualToValue={(a, b) => a.id === b.id}
                        renderInput={params => (
                            <TextField {...params} label="Doublon à fusionner *" size="small" fullWidth
                                helperText="Recherchez le doublon — il sera désactivé après fusion"
                            />
                        )}
                        noOptionsText="Aucun patient trouvé"
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setMergeDialog({ open: false, primary: null })}>Annuler</Button>
                    <Button
                        variant="contained"
                        color="warning"
                        onClick={handleMergeSubmit}
                        disabled={!mergeSecondary || mergeSaving}
                        startIcon={mergeSaving ? <CircularProgress size={16} /> : <MergeIcon />}
                    >
                        Fusionner
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default PatientList;
