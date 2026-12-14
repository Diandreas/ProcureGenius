import React, { useState, useEffect } from 'react';
import {
    Box,
    Button,
    Card,
    CardContent,
    Grid,
    TextField,
    Typography,
    MenuItem,
    Divider,
    Stack,
    Accordion,
    AccordionSummary,
    AccordionDetails,
    Checkbox,
    FormControlLabel
} from '@mui/material';
import {
    Save as SaveIcon,
    ArrowBack as ArrowBackIcon,
    Add as AddIcon,
    ExpandMore as ExpandMoreIcon
} from '@mui/icons-material';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import patientAPI from '../../../services/patientAPI';
import crmAPI from '../../../services/crmAPI';
import ProvenanceChips from '../../../components/crm/ProvenanceChips';
import QuartierChips from '../../../components/crm/QuartierChips';
import { formatDate } from '../../../utils/formatters';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';
import 'dayjs/locale/fr';

// Initialize dayjs locale
dayjs.locale('fr');

const PatientForm = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { id } = useParams();
    const [searchParams] = useSearchParams();
    const { enqueueSnackbar } = useSnackbar();

    const isEdit = Boolean(id);
    const [loading, setLoading] = useState(false);
    const [provenance, setProvenance] = useState('');
    const [campagne, setCampagne] = useState('');
    const [quartier, setQuartier] = useState('');
    const [parrain, setParrain] = useState(null);

    const [formData, setFormData] = useState({
        name: '',
        date_of_birth: '',
        gender: 'M',
        phone: '',
        email: '',
        address: '',
        marital_status: '',
        profession: '',
        blood_type: '',
        allergies: '',
        chronic_conditions: '',
        emergency_contact_name: '',
        emergency_contact_phone: '',
        has_privilege_card: false,
        privilege_card_number: '',
        privilege_card_assigned_at: '',
    });

    useEffect(() => {
        if (isEdit) {
            fetchPatient();
        }
    }, [id]);

    const fetchPatient = async () => {
        try {
            setLoading(true);
            const data = await patientAPI.getPatient(id);
            setFormData({
                name: data.name || '',
                date_of_birth: data.date_of_birth || '',
                gender: data.gender || 'M',
                phone: data.phone || '',
                email: data.email || '',
                address: data.address || '',
                blood_type: data.blood_type || '',
                allergies: data.allergies || '',
                chronic_conditions: data.chronic_conditions || '',
                marital_status: data.marital_status || '',
                profession: data.profession || '',
                emergency_contact_name: data.emergency_contact_name || '',
                emergency_contact_phone: data.emergency_contact_phone || '',
                has_privilege_card: data.has_privilege_card || false,
                privilege_card_number: data.privilege_card_number || '',
                privilege_card_assigned_at: data.privilege_card_assigned_at || '',
            });
        } catch (error) {
            console.error('Error fetching patient:', error);
            enqueueSnackbar(t('common.error'), { variant: 'error' });
        } finally {
            setLoading(false);
        }
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleDateChange = (date) => {
        setFormData(prev => ({
            ...prev,
            date_of_birth: date ? date.format('YYYY-MM-DD') : ''
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        // Basic validation
        if (!formData.name || !formData.date_of_birth) {
            enqueueSnackbar(t('validation.required_fields'), { variant: 'warning' });
            return;
        }

        // NOUVEAU: Validation téléphone obligatoire pour les patients
        if (!formData.phone || !formData.phone.trim()) {
            enqueueSnackbar('Le numéro de téléphone est obligatoire pour les patients', { variant: 'warning' });
            return;
        }

        // Un champ date laissé vide ne doit pas partir en chaîne vide : le serveur la refuse.
        const donnees = { ...formData };
        if (!donnees.privilege_card_assigned_at) {
            delete donnees.privilege_card_assigned_at;
        }

        setLoading(true);
        try {
            if (isEdit) {
                await patientAPI.updatePatient(id, donnees);
                enqueueSnackbar(t('patients.update_success', 'Patient mis à jour avec succès'), { variant: 'success' });
                navigate(`/healthcare/patients/${id}`);
            } else {
                const response = await patientAPI.createPatient(donnees);
                await crmAPI.saveProvenanceAfterCreate(response.id, provenance, campagne,
                    { quartier, referred_by_id: parrain ? parrain.id : '' });
                enqueueSnackbar(t('patients.create_success', 'Patient créé avec succès'), { variant: 'success' });
                // Créé depuis le guichet (Nouvelle visite) : on y revient, patient pré-sélectionné
                if (searchParams.get('next') === 'visit') navigate(`/healthcare/visits/new?patientId=${response.id}`, { replace: true });
                else navigate(`/healthcare/patients/${response.id}`);
            }
        } catch (error) {
            console.error('Error saving patient:', error);
            // Show more specific error message if available
            // On remonte aussi les erreurs par champ, sinon l'utilisateur ne voit qu'un message vague.
            const corps = error.response?.data;
            const parChamp = corps && typeof corps === 'object'
                ? Object.entries(corps)
                    .filter(([champ]) => champ !== 'detail' && champ !== 'non_field_errors')
                    .map(([champ, msg]) => `${champ} : ${Array.isArray(msg) ? msg[0] : msg}`)
                    .slice(0, 2)
                    .join(' — ')
                : '';
            const errorMessage = corps?.detail || corps?.non_field_errors?.[0] || parChamp || t('common.error_saving');
            enqueueSnackbar(errorMessage, { variant: 'error' });
        } finally {
            setLoading(false);
        }
    };

    return (
        <Box component="form" onSubmit={handleSubmit} noValidate>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3, alignItems: 'center' }}>
                <Stack direction="row" spacing={1} alignItems="center">
                    <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/healthcare/patients')}>
                        {t('common.back', 'Retour')}
                    </Button>
                    <Typography variant="h4" component="h1" sx={{ fontWeight: 600 }}>
                        {isEdit ? t('patients.edit', 'Modifier le patient') : t('patients.new', 'Nouveau patient')}
                    </Typography>
                    {!isEdit && (
                        <Typography variant="body2" color="text.secondary">
                            Date: {formatDate(new Date())}
                        </Typography>
                    )}
                </Stack>
                <Button
                    id="manual-btn-enregistrer-patient"
                    type="submit"
                    variant="contained"
                    startIcon={<SaveIcon />}
                    disabled={loading}
                    sx={{ borderRadius: 1.5 }}
                    data-testid="patient-btn-submit"
                >
                    {t('common.save', 'Enregistrer')}
                </Button>
            </Box>

            <Card sx={{ borderRadius: 1.5, mb: 3 }}>
                <CardContent sx={{ p: 4 }}>
                    <Typography variant="h6" gutterBottom color="primary">Informations personnelles</Typography>
                    <Divider sx={{ mb: 3 }} />

                    <Grid container spacing={3}>
                        <Grid item xs={12}>
                            <TextField
                                id="manual-input-patient-name"
                                required
                                fullWidth
                                label={t('patients.full_name', 'Nom complet')}
                                name="name"
                                value={formData.name}
                                onChange={handleChange}
                                inputProps={{'data-testid': 'patient-input-name'}}
                            />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="fr">
                                <DatePicker
                                    label={t('patients.dob', 'Date de naissance')}
                                    value={formData.date_of_birth ? dayjs(formData.date_of_birth) : null}
                                    onChange={handleDateChange}
                                    slotProps={{
                                        textField: {
                                            fullWidth: true,
                                            required: true,
                                            variant: 'outlined'
                                        }
                                    }}
                                    format="DD/MM/YYYY"
                                />
                            </LocalizationProvider>
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                select
                                fullWidth
                                label={t('patients.gender', 'Sexe')}
                                name="gender"
                                value={formData.gender}
                                onChange={handleChange}
                                inputProps={{'data-testid': 'patient-select-gender'}}
                            >
                                <MenuItem value="M">Masculin</MenuItem>
                                <MenuItem value="F">Féminin</MenuItem>
                            </TextField>
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                select
                                fullWidth
                                label="Situation matrimoniale"
                                name="marital_status"
                                value={formData.marital_status}
                                onChange={handleChange}
                            >
                                <MenuItem value="">Non renseigné</MenuItem>
                                <MenuItem value="single">Célibataire</MenuItem>
                                <MenuItem value="married">Marié(e)</MenuItem>
                                <MenuItem value="divorced">Divorcé(e)</MenuItem>
                                <MenuItem value="widowed">Veuf/Veuve</MenuItem>
                            </TextField>
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                fullWidth
                                label="Profession"
                                name="profession"
                                value={formData.profession}
                                onChange={handleChange}
                                placeholder="Ex: Enseignant, Médecin, Commerçant..."
                            />
                        </Grid>
                    </Grid>

                    <Typography variant="h6" gutterBottom color="primary" sx={{ mt: 4 }}>Coordonnées</Typography>
                    <Divider sx={{ mb: 3 }} />

                    <Grid container spacing={3}>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                fullWidth
                                required
                                label={t('patients.phone', 'Téléphone')}
                                name="phone"
                                value={formData.phone}
                                onChange={handleChange}
                                helperText="Obligatoire pour les patients"
                                inputProps={{'data-testid': 'patient-input-phone'}}
                            />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                fullWidth
                                label={t('patients.email', 'Email')}
                                name="email"
                                type="email"
                                value={formData.email}
                                onChange={handleChange}
                            />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField
                                fullWidth
                                label={t('patients.address', 'Adresse')}
                                name="address"
                                value={formData.address}
                                onChange={handleChange}
                                multiline
                                rows={2}
                            />
                        </Grid>
                        {!isEdit && (
                            <Grid item xs={12}>
                                <ProvenanceChips value={provenance} onChange={setProvenance} campaign={campagne} onCampaignChange={setCampagne}
                                    referrer={parrain} onReferrerChange={setParrain} />
                                <Box sx={{ mt: 1.5 }}>
                                    <QuartierChips value={quartier} onChange={setQuartier} />
                                </Box>
                            </Grid>
                        )}
                        <Grid item xs={12} sm={6}>
                            <FormControlLabel
                                control={
                                    <Checkbox
                                        checked={formData.has_privilege_card || false}
                                        onChange={(e) => setFormData(prev => ({ ...prev, has_privilege_card: e.target.checked }))}
                                    />
                                }
                                label="Carte privilège"
                            />
                        </Grid>
                        {formData.has_privilege_card && (
                            <>
                                <Grid item xs={12} sm={6}>
                                    <TextField
                                        fullWidth
                                        required
                                        label="Numéro de carte"
                                        name="privilege_card_number"
                                        value={formData.privilege_card_number || ''}
                                        onChange={handleChange}
                                        error={!String(formData.privilege_card_number || '').trim()}
                                        helperText={!String(formData.privilege_card_number || '').trim()
                                            ? 'Obligatoire : sans numéro, la carte ne peut pas être suivie.'
                                            : ' '}
                                    />
                                </Grid>
                                <Grid item xs={12} sm={6}>
                                    {/* Date de remise réelle : posée automatiquement à l'activation,
                                        modifiable si la carte a été remise un autre jour. */}
                                    <TextField
                                        fullWidth
                                        type="date"
                                        label="Carte attribuée le"
                                        name="privilege_card_assigned_at"
                                        InputLabelProps={{ shrink: true }}
                                        value={(formData.privilege_card_assigned_at || '').slice(0, 10)}
                                        onChange={(e) => setFormData(prev => ({
                                            ...prev,
                                            privilege_card_assigned_at: e.target.value,
                                        }))}
                                        helperText="Sert à compter les nouvelles cartes de la semaine."
                                    />
                                </Grid>
                            </>
                        )}
                    </Grid>

                    <Accordion
                        elevation={0}
                        sx={{
                            '&:before': { display: 'none' },
                            backgroundColor: 'transparent',
                            mt: 2
                        }}
                    >
                        <AccordionSummary
                            expandIcon={<ExpandMoreIcon color="primary" />}
                            sx={{ px: 0 }}
                        >
                            <Typography variant="h6" color="primary">
                                {t('patients.medical_info_optional', 'Informations médicales (facultatif)')}
                            </Typography>
                        </AccordionSummary>
                        <AccordionDetails sx={{ px: 0, pb: 2 }}>
                            <Grid container spacing={3}>
                                <Grid item xs={12} sm={4}>
                                    <TextField
                                        select
                                        fullWidth
                                        label={t('patients.blood_type', 'Groupe sanguin')}
                                        name="blood_type"
                                        value={formData.blood_type}
                                        onChange={handleChange}
                                    >
                                        {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(type => (
                                            <MenuItem key={type} value={type}>{type}</MenuItem>
                                        ))}
                                    </TextField>
                                </Grid>
                                <Grid item xs={12} sm={8}>
                                    <TextField
                                        fullWidth
                                        label={t('patients.allergies', 'Allergies Connues')}
                                        name="allergies"
                                        value={formData.allergies}
                                        onChange={handleChange}
                                        placeholder="Ex: Pénicilline, Arachides..."
                                    />
                                </Grid>
                                <Grid item xs={12}>
                                    <TextField
                                        fullWidth
                                        label={t('patients.chronic', 'Conditions Chroniques / Antécédents')}
                                        name="chronic_conditions"
                                        value={formData.chronic_conditions}
                                        onChange={handleChange}
                                        multiline
                                        rows={2}
                                        placeholder="Ex: Diabète, Hypertension..."
                                    />
                                </Grid>
                            </Grid>
                        </AccordionDetails>
                    </Accordion>
                </CardContent>
            </Card>

        </Box>
    );
};

export default PatientForm;
