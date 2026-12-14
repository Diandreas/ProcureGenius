import React, { useState, useEffect, useRef } from 'react';
import {
    Box,
    Button,
    Grid,
    TextField,
    Typography,
    MenuItem,
    CircularProgress,
    Autocomplete,
    ToggleButton,
    ToggleButtonGroup,
} from '@mui/material';
import { PersonAddAlt as PersonAddIcon } from '@mui/icons-material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import patientAPI from '../../../services/patientAPI';
import api from '../../../services/api';
import PatientQuickViewButton from '../../../components/patients/PatientQuickView';
import PageHeader from '../../../components/common/PageHeader';
import { SectionCard } from '../../../components/healthcare/HealthUI';
import { formatAge } from '../../../utils/formatters';

const VISIT_TYPES = [
    { value: 'consultation', label: 'Consultation médicale' },
    { value: 'follow_up', label: 'Consultation de suivi' },
    { value: 'emergency', label: 'Urgence' },
    { value: 'lab_results', label: 'Retrait de résultats' },
    { value: 'laboratory', label: 'Examens de laboratoire' },
    { value: 'imaging', label: 'Imagerie médicale' },
    { value: 'vaccination', label: 'Vaccination' },
    { value: 'pharmacy', label: 'Dispensation pharmacie' },
    { value: 'prescription_renewal', label: "Renouvellement d'ordonnance" },
    { value: 'follow_up_exam', label: 'Suivi après examens' },
    { value: 'wound_care', label: 'Soins infirmiers' },
    { value: 'physiotherapy', label: 'Kinésithérapie' },
    { value: 'administrative', label: 'Démarche administrative' },
    { value: 'other', label: 'Autre' },
];

// Motifs fréquents proposés au guichet (saisie libre possible)
const MOTIFS = [
    'Fièvre', 'Fièvre et céphalées', 'Toux', 'Douleurs abdominales', 'Diarrhée, vomissements',
    'Contrôle tension artérielle', 'Suivi diabète', 'Douleurs articulaires', 'Fatigue, vertiges',
    'Maux de gorge', 'Éruption cutanée', 'Plaie à panser', 'Contrôle de grossesse', "Résultats d'analyses",
];

const MEDICAL_TYPES = ['consultation', 'follow_up', 'emergency'];

const VisitForm = () => {
    const navigate = useNavigate();
    const { enqueueSnackbar } = useSnackbar();
    const [searchParams] = useSearchParams();
    const patientId = searchParams.get('patientId') || searchParams.get('patient');

    const [loading, setLoading] = useState(false);
    const [patient, setPatient] = useState(null);
    const [doctors, setDoctors] = useState([]);
    const [formData, setFormData] = useState({
        visit_type: 'consultation',
        priority: 'routine',
        chief_complaint: '',
        doctor: '',
        notes: '',
    });

    const [patientOptions, setPatientOptions] = useState([]);
    const [patientInput, setPatientInput] = useState('');
    const [searching, setSearching] = useState(false);
    const searchTimer = useRef(null);

    useEffect(() => {
        api.get('/healthcare/consultations/doctors/').then(r => setDoctors(r.data || [])).catch(() => setDoctors([]));
    }, []);

    const searchPatients = (query) => {
        clearTimeout(searchTimer.current);
        searchTimer.current = setTimeout(async () => {
            setSearching(true);
            try {
                const response = await patientAPI.getPatients({ search: query, page_size: 20 });
                setPatientOptions(response.results || []);
            } catch (error) {
                console.error('Error searching patients:', error);
            } finally {
                setSearching(false);
            }
        }, 250);
    };

    useEffect(() => {
        if (!patientId) { setPatient(null); searchPatients(''); return; }
        patientAPI.getPatient(patientId)
            .then(setPatient)
            .catch(() => enqueueSnackbar('Erreur lors du chargement du patient', { variant: 'error' }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [patientId]);

    const set = (name, value) => setFormData(prev => ({ ...prev, [name]: value }));

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!patient) return;
        setLoading(true);
        try {
            await patientAPI.registerVisit({
                patient_id: patient.id,
                visit_type: formData.visit_type,
                chief_complaint: formData.chief_complaint.trim(),
                priority: formData.priority,
                assigned_doctor_id: formData.doctor || null,
                notes: formData.notes,
            });
            enqueueSnackbar(`${patient.name} est dans la file d'attente`, { variant: 'success' });
            navigate('/healthcare/visits');
        } catch (error) {
            console.error('Error registering visit:', error);
            const d = error?.response?.data;
            enqueueSnackbar(d?.message || d?.error || "La visite n'a pas pu être enregistrée", { variant: 'error' });
        } finally {
            setLoading(false);
        }
    };

    const createPatientUrl = '/healthcare/patients/new?next=visit';
    const isMedical = MEDICAL_TYPES.includes(formData.visit_type);

    return (
        <Box>
            <PageHeader
                title="Nouvelle visite"
                subtitle="Enregistrez l'arrivée du patient : il rejoint la file d'attente de l'accueil."
                actions={patient?.id ? <PatientQuickViewButton patientId={patient.id} patientName={patient.name} /> : null}
            />

            <form onSubmit={handleSubmit}>
                <SectionCard title="Patient" sx={{ mb: 2 }}>
                    {patientId && patient ? (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Typography variant="body1" fontWeight={600}>{patient.name}</Typography>
                                <Typography variant="body2" color="text.secondary">
                                    {[patient.patient_number, formatAge(patient.date_of_birth, patient.age), patient.phone].filter(Boolean).join(' · ')}
                                </Typography>
                            </Box>
                            <Button size="small" onClick={() => navigate('/healthcare/visits/new', { replace: true })}>Changer de patient</Button>
                        </Box>
                    ) : (
                        <>
                            <Autocomplete
                                options={patientOptions}
                                value={patient}
                                filterOptions={(x) => x}
                                getOptionLabel={(option) => `${option.name}${option.patient_number ? ` (${option.patient_number})` : ''}`}
                                isOptionEqualToValue={(o, v) => o.id === v?.id}
                                loading={searching}
                                loadingText="Recherche…"
                                noOptionsText={(
                                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                                        <span>Aucun patient trouvé</span>
                                        <Button size="small" variant="outlined" startIcon={<PersonAddIcon />}
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={() => navigate(createPatientUrl)}>
                                            Créer le patient
                                        </Button>
                                    </Box>
                                )}
                                inputValue={patientInput}
                                onInputChange={(e, value, reason) => {
                                    setPatientInput(value);
                                    if (reason === 'input') searchPatients(value);
                                }}
                                onChange={(e, value) => setPatient(value)}
                                renderInput={(params) => (
                                    <TextField
                                        {...params}
                                        autoFocus
                                        size="small"
                                        label="Patient"
                                        placeholder="Nom, numéro de dossier ou téléphone"
                                        required
                                        InputProps={{
                                            ...params.InputProps,
                                            endAdornment: (
                                                <>
                                                    {searching ? <CircularProgress color="inherit" size={18} /> : null}
                                                    {params.InputProps.endAdornment}
                                                </>
                                            ),
                                        }}
                                    />
                                )}
                            />
                            <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
                                Nouveau patient ?{' '}
                                <Button size="small" sx={{ p: 0, minWidth: 0, verticalAlign: 'baseline' }} onClick={() => navigate(createPatientUrl)}>Créez sa fiche</Button>
                                , vous reviendrez ici.
                            </Typography>
                        </>
                    )}
                </SectionCard>

                <SectionCard title="Visite" sx={{ mb: 2 }}>
                    <Grid container spacing={2}>
                        <Grid item xs={12} md={6}>
                            <TextField fullWidth select required size="small" label="Type de visite"
                                value={formData.visit_type} onChange={(e) => set('visit_type', e.target.value)}>
                                {VISIT_TYPES.map(type => (
                                    <MenuItem key={type.value} value={type.value}>{type.label}</MenuItem>
                                ))}
                            </TextField>
                        </Grid>
                        <Grid item xs={12} md={6}>
                            <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.5 }}>Priorité</Typography>
                            <ToggleButtonGroup size="small" exclusive value={formData.priority} onChange={(e, v) => v && set('priority', v)}>
                                <ToggleButton value="routine">Normale</ToggleButton>
                                <ToggleButton value="urgent" color="warning">Urgent</ToggleButton>
                                <ToggleButton value="emergency" color="error">Urgence vitale</ToggleButton>
                            </ToggleButtonGroup>
                        </Grid>
                        <Grid item xs={12} md={isMedical ? 8 : 12}>
                            <Autocomplete
                                freeSolo
                                options={MOTIFS}
                                inputValue={formData.chief_complaint}
                                onInputChange={(e, v) => set('chief_complaint', v)}
                                renderInput={(params) => (
                                    <TextField {...params} size="small" label="Motif de venue"
                                        placeholder="Ce que décrit le patient (ex. fièvre depuis 3 jours)"
                                        helperText="Repris comme motif dans la consultation" />
                                )}
                            />
                        </Grid>
                        {isMedical && (
                            <Grid item xs={12} md={4}>
                                <TextField fullWidth select size="small" label="Médecin (facultatif)"
                                    value={formData.doctor} onChange={(e) => set('doctor', e.target.value)}
                                    SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}>
                                    <MenuItem value="">Premier médecin disponible</MenuItem>
                                    {doctors.map(d => <MenuItem key={d.id} value={d.id}>Dr {d.name}</MenuItem>)}
                                </TextField>
                            </Grid>
                        )}
                        <Grid item xs={12}>
                            <TextField fullWidth size="small" label="Notes (facultatif)" multiline minRows={2}
                                value={formData.notes} onChange={(e) => set('notes', e.target.value)}
                                placeholder="Accompagnant, assurance, information pour l'équipe…" />
                        </Grid>
                    </Grid>
                </SectionCard>

                <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
                    <Button variant="outlined" color="inherit" onClick={() => navigate(-1)} disabled={loading}>Annuler</Button>
                    <Button type="submit" variant="contained" disabled={loading || !patient}>
                        {loading ? <CircularProgress size={18} color="inherit" /> : 'Enregistrer la visite'}
                    </Button>
                </Box>
            </form>
        </Box>
    );
};

export default VisitForm;
