import React, { useState, useEffect } from 'react';
import {
    Box,
    Button,
    Card,
    CardContent,
    Grid,
    TextField,
    Typography,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    IconButton,
    MenuItem,
    Autocomplete,
    Divider,
    Stack,
    Alert,
    Chip,
} from '@mui/material';
import {
    Save as SaveIcon,
    Delete as DeleteIcon,
    Add as AddIcon,
    ArrowBack as ArrowBackIcon
} from '@mui/icons-material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import pharmacyAPI from '../../../services/pharmacyAPI';
import patientAPI from '../../../services/patientAPI';
import consultationAPI from '../../../services/consultationAPI';
import batchAPI from '../../../services/batchAPI';
import { settingsAPI } from '../../../services/settingsAPI';
import dayjs from 'dayjs';

// Unités saisies en anglais dans le catalogue (box, tablet…) : affichées en français
const UNIT_FR = { box: 'boîte', boxes: 'boîtes', unit: 'unité', units: 'unités', tablet: 'comprimé', tablets: 'comprimés', bottle: 'flacon', vial: 'flacon', ampoule: 'ampoule', sachet: 'sachet', tube: 'tube', piece: 'pièce', strip: 'plaquette' };
const uniteFr = (u, defaut) => (u ? (UNIT_FR[String(u).toLowerCase()] || u) : defaut);
const nombreFr = (n) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 1 });

// Reflète MEDICATION_CATEGORY_NAMES côté backend (apps/accounts/privilege_card.py) —
// seuls les produits de cette catégorie donnent droit à la réduction carte privilège.
const MEDICATION_CATEGORY_NAMES = ['medicaments', 'médicaments', 'medicament', 'médicament'];
const isMedicationItem = (item) => MEDICATION_CATEGORY_NAMES.includes(
    (item.medication?.category_name || '').trim().toLowerCase()
);

const DispensingForm = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { enqueueSnackbar } = useSnackbar();

    const [loading, setLoading] = useState(false);
    const [patients, setPatients] = useState([]);
    const [medications, setMedications] = useState([]);
    const [medicationBatches, setMedicationBatches] = useState({}); // { medicationId: [batches] }
    const [privilegeCardSettings, setPrivilegeCardSettings] = useState({ enabled: false, pharmacyDiscountPercent: 0 });

    const [prescription, setPrescription] = useState(null);
    const [externalItems, setExternalItems] = useState([]);
    const [formData, setFormData] = useState({
        patient: null,
        items: [], // { medication, quantity, price, batch }
        notes: ''
    });

    useEffect(() => {
        const initializeForm = async () => {
            await fetchOptions();

            // If creating new dispensing with preselected patient from URL
            const preselectedPatientId = searchParams.get('patientId');
            if (preselectedPatientId) {
                try {
                    const patientData = await patientAPI.getPatient(preselectedPatientId);
                    setFormData(prev => ({
                        ...prev,
                        patient: patientData
                    }));
                } catch (error) {
                    console.error('Error loading preselected patient:', error);
                }
            }
        };

        initializeForm();
    }, []);

    // Ordonnance du médecin : patient, lignes et prescripteur pré-remplis
    useEffect(() => {
        const rxId = searchParams.get('prescription');
        if (!rxId) return;
        (async () => {
            try {
                const rx = await consultationAPI.getPrescription(rxId);
                setPrescription(rx);
                const patientData = await patientAPI.getPatient(rx.patient).catch(() => ({ id: rx.patient, name: rx.patient_name }));
                const lignes = [];
                const externes = [];
                for (const it of rx.items || []) {
                    if (!it.medication) { externes.push(it); continue; }
                    let med = null;
                    try { med = await pharmacyAPI.getMedication(it.medication); } catch { med = null; }
                    if (!med) { externes.push(it); continue; }
                    let batches = [];
                    try {
                        batches = (await batchAPI.getProductBatches(med.id))
                            .filter(b => b.status !== 'depleted' && b.quantity_remaining > 0)
                            .sort((a, b) => dayjs(a.expiry_date).diff(dayjs(b.expiry_date)));
                        setMedicationBatches(prev => ({ ...prev, [med.id]: batches }));
                    } catch { /* lots facultatifs */ }
                    lignes.push({
                        medication: med, quantity: it.remaining_quantity || it.quantity_prescribed || 1, unit: 'sell',
                        price: parseFloat(med.price ?? med.unit_price) || 0, batch: batches[0] || null,
                        posologie: [it.dosage, it.frequency, it.duration].filter(Boolean).join(' · '),
                    });
                }
                setExternalItems(externes);
                setFormData(prev => ({ ...prev, patient: patientData, items: lignes }));
            } catch (error) {
                console.error('Error loading prescription:', error);
                enqueueSnackbar("L'ordonnance n'a pas pu être chargée", { variant: 'error' });
            }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const fetchOptions = async () => {
        try {
            const [patData, medData] = await Promise.all([
                patientAPI.getPatients({ page_size: 100 }),
                pharmacyAPI.getMedications({ page_size: 100 })
            ]);
            setPatients(patData.results || []);
            setMedications(medData.results || []);

            settingsAPI.getAll().then(res => {
                setPrivilegeCardSettings({
                    enabled: !!res.data.privilegeCardEnabled,
                    pharmacyDiscountPercent: parseFloat(res.data.privilegeCardPharmacyDiscountPercent) || 0,
                });
            }).catch(() => {});
        } catch (error) {
            console.error('Error fetching options:', error);
        }
    };

    const addItem = () => {
        setFormData(prev => ({
            ...prev,
            items: [...prev.items, { medication: null, quantity: 1, unit: 'sell', price: 0, batch: null }]
        }));
    };

    const removeItem = (index) => {
        setFormData(prev => ({
            ...prev,
            items: prev.items.filter((_, i) => i !== index)
        }));
    };

    const handleItemChange = async (index, field, value) => {
        const newItems = [...formData.items];

        if (field === 'quantity') {
            newItems[index][field] = parseFloat(value) || 0;
        } else if (field === 'unit') {
            newItems[index][field] = value;
            // Update price based on unit
            if (newItems[index].medication) {
                const med = newItems[index].medication;
                if (value === 'sell') {
                    newItems[index].price = parseFloat(med.price) || 0;
                } else {
                    const priceBase = parseFloat(med.price) / (parseFloat(med.conversion_factor) || 1);
                    newItems[index].price = priceBase;
                }
            }
        } else if (field === 'medication') {
            newItems[index][field] = value;
            if (value) {
                newItems[index].unit = 'sell';
                newItems[index].price = parseFloat(value.price) || 0;
                newItems[index].quantity = 1;
                newItems[index].batch = null;

                // Fetch batches for this medication
                try {
                    const batches = await batchAPI.getProductBatches(value.id);
                    // Filter available batches and sort by expiry (FEFO)
                    const availableBatches = batches
                        .filter(b => b.status !== 'depleted' && b.quantity_remaining > 0)
                        .sort((a, b) => dayjs(a.expiry_date).diff(dayjs(b.expiry_date)));
                    
                    setMedicationBatches(prev => ({
                        ...prev,
                        [value.id]: availableBatches
                    }));
                } catch (error) {
                    console.error('Error fetching batches:', error);
                }
            }
        } else {
            newItems[index][field] = value;
        }

        setFormData(prev => ({ ...prev, items: newItems }));
    };

    const calculateSubtotal = () => {
        return formData.items.reduce((sum, item) => {
            const quantity = parseFloat(item.quantity) || 0;
            const price = parseFloat(item.price) || 0;
            return sum + (quantity * price);
        }, 0);
    };

    // Carte Privilège : sur tous les produits délivrés (règle du 16/10/2026).
    const privilegeCardDiscount = () => {
        if (!privilegeCardSettings.enabled || !formData.patient?.has_privilege_card) return 0;
        const medicationTotal = formData.items.reduce((sum, item) => {
            const quantity = parseFloat(item.quantity) || 0;
            const price = parseFloat(item.price) || 0;
            return sum + (quantity * price);
        }, 0);
        return Math.round(medicationTotal * privilegeCardSettings.pharmacyDiscountPercent) / 100;
    };

    const calculateTotal = () => {
        return Math.max(0, calculateSubtotal() - privilegeCardDiscount());
    };

    const handleSubmit = async () => {
        if (formData.items.length === 0) {
            enqueueSnackbar('Veuillez ajouter au moins un médicament', { variant: 'warning' });
            return;
        }

        setLoading(true);
        try {
            const payload = {
                patient_id: formData.patient?.id || null,
                prescription_id: prescription?.id || null,
                items: formData.items.map(item => ({
                    medication_id: item.medication.id,
                    batch_id: item.batch?.id || null,
                    quantity: item.quantity,
                    unit: item.unit,
                    price: item.price,
                    dosage_instructions: item.posologie || ''
                })),
                notes: formData.notes
            };

            const response = await pharmacyAPI.createDispensing(payload);
            // La facture est générée automatiquement et part à la caisse :
            // la pharmacie reste dans son module (elle n'a pas toujours accès aux factures).
            enqueueSnackbar(
                !response.pharmacy_invoice?.id
                    ? 'Médicaments délivrés.'
                    : (payload.patient_id
                        ? 'Médicaments délivrés. La facture est transmise à la caisse.'
                        : 'Médicaments délivrés. Vente au comptant enregistrée comme payée.'),
                { variant: 'success' }
            );
            navigate(response.id ? `/healthcare/pharmacy/dispensing/${response.id}` : '/healthcare/pharmacy/dispensing');

        } catch (error) {
            console.error('Error dispensing:', error);
            const d = error.response?.data;
            enqueueSnackbar(d?.error ? `${d.error}${d.details ? ` : ${d.details.map(x => x.medication).join(', ')}` : ''}` : 'Erreur lors de la dispensation', { variant: 'error' });
        } finally {
            setLoading(false);
        }
    };

    return (
        <Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3, alignItems: 'center' }}>
                <Stack direction="row" spacing={1} alignItems="center">
                    <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/healthcare/pharmacy/dispensing')}>
                        Retour
                    </Button>
                    <Typography variant="h4" component="h1" sx={{ fontWeight: 600 }}>
                        {prescription ? 'Délivrer l\'ordonnance' : 'Nouvelle dispensation'}
                    </Typography>
                </Stack>
                <Button
                    variant="contained"
                    startIcon={<SaveIcon />}
                    onClick={handleSubmit}
                    disabled={loading}
                    sx={{ borderRadius: 1.5 }}
                    size="large"
                >
                    Valider la dispensation
                </Button>
            </Box>

            {prescription && (
                <Alert severity="info" sx={{ mb: 2 }}>
                    Ordonnance {prescription.prescription_number}{prescription.prescriber_name ? ` du Dr ${prescription.prescriber_name}` : ''}, {new Date(prescription.prescribed_date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}.
                    {' '}Vérifiez les quantités et les lots, puis validez : l'ordonnance sera marquée délivrée.
                    {externalItems.length > 0 && (
                        <Box component="span" sx={{ display: 'block', mt: 0.5 }}>
                            Hors stock (à acheter en officine) : {externalItems.map(it => it.medication_name || it.medication_display).join(', ')}.
                        </Box>
                    )}
                </Alert>
            )}

            <Grid container spacing={3}>
                <Grid item xs={12} md={4}>
                    <Card sx={{ mb: 3 }}>
                        <CardContent>
                            <Typography variant="h6" gutterBottom>Patient (facultatif)</Typography>
                            <Typography variant="caption" color="text.secondary" gutterBottom display="block" sx={{ mb: 1 }}>
                                Laisser vide pour une vente directe sans patient
                            </Typography>
                            <Autocomplete
                                options={patients}
                                getOptionLabel={(option) => `${option.name} (${option.patient_number})`}
                                isOptionEqualToValue={(option, value) => option.id === value?.id}
                                renderOption={(props, option) => (
                                    <Box component="li" {...props} key={option.id}>
                                        {option.name} ({option.patient_number})
                                    </Box>
                                )}
                                value={formData.patient}
                                onChange={(e, v) => setFormData(prev => ({ ...prev, patient: v }))}
                                renderInput={(params) => <TextField {...params} label="Patient" />}
                            />

                            {formData.patient && (
                                <Box sx={{ mt: 2, p: 2, bgcolor: 'background.default', borderRadius: 1.5 }}>
                                    <Typography variant="body2"><strong>Âge :</strong> {formData.patient.age} ans</Typography>
                                    <Typography variant="body2"><strong>Sexe :</strong> {({ M: 'Homme', F: 'Femme' })[formData.patient.gender] || formData.patient.gender}</Typography>
                                    <Typography variant="body2" color={formData.patient.allergies ? 'error' : 'text.primary'}><strong>Allergies :</strong> {formData.patient.allergies || 'Aucune connue'}</Typography>
                                </Box>
                            )}

                            {formData.patient?.has_privilege_card && (
                                <Alert severity="success" sx={{ mt: 2 }}>
                                    Carte Privilège active — {privilegeCardSettings.pharmacyDiscountPercent}% appliqué automatiquement sur tous les produits.
                                </Alert>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent>
                            <Typography variant="h6" gutterBottom>Résumé</Typography>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                <Typography>Articles</Typography>
                                <Typography fontWeight="bold">{formData.items.length}</Typography>
                            </Box>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                <Typography>Sous-total</Typography>
                                <Typography fontWeight="bold">{new Intl.NumberFormat('fr-FR').format(calculateSubtotal())} FCFA</Typography>
                            </Box>
                            {privilegeCardDiscount() > 0 && (
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                    <Typography variant="body2" color="success.main">
                                        Réduction Carte Privilège ({privilegeCardSettings.pharmacyDiscountPercent}%) :
                                    </Typography>
                                    <Typography variant="body2" color="success.main" fontWeight="bold">
                                        −{new Intl.NumberFormat('fr-FR').format(privilegeCardDiscount())} FCFA
                                    </Typography>
                                </Box>
                            )}
                            <Divider sx={{ my: 1 }} />
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 2 }}>
                                <Typography variant="h5">Total à payer</Typography>
                                <Typography variant="h5" color="primary" fontWeight="bold">
                                    {new Intl.NumberFormat('fr-FR').format(calculateTotal())} FCFA
                                </Typography>
                            </Box>
                        </CardContent>
                    </Card>
                </Grid>

                <Grid item xs={12} md={8}>
                    <Card>
                        <CardContent>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
                                <Typography variant="h6">Médicaments</Typography>
                                <Button startIcon={<AddIcon />} onClick={addItem} variant="outlined">
                                    Ajouter une ligne
                                </Button>
                            </Box>

                            <TableContainer>
                                <Table size="small">
                                    <TableHead>
                                        <TableRow>
                                            <TableCell width="25%" sx={{ minWidth: 200 }}>Médicament</TableCell>
                                            <TableCell width="20%" sx={{ minWidth: 150 }}>Lot / péremption</TableCell>
                                            <TableCell width="12%">Stock</TableCell>
                                            <TableCell width="12%">Unité</TableCell>
                                            <TableCell width="10%" sx={{ minWidth: 80 }}>Qté</TableCell>
                                            <TableCell width="12%">Prix unitaire</TableCell>
                                            <TableCell width="10%">Total</TableCell>
                                            <TableCell></TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {formData.items.map((item, index) => (
                                            <TableRow key={index}>
                                                <TableCell>
                                                    <Autocomplete
                                                        options={medications}
                                                        getOptionLabel={(option) => option.name}
                                                        isOptionEqualToValue={(option, value) => option.id === value?.id}
                                                        renderOption={(props, option) => (
                                                            <Box component="li" {...props} key={option.id}>
                                                                {option.name}
                                                            </Box>
                                                        )}
                                                        value={item.medication}
                                                        onChange={(e, v) => handleItemChange(index, 'medication', v)}
                                                        renderInput={(params) => <TextField {...params} placeholder="Choisir..." size="small" />}
                                                        disableClearable
                                                    />
                                                    {formData.patient?.has_privilege_card && item.medication && (
                                                        <Chip size="small" color="success" label="Carte privilège applicable" sx={{ mt: 0.5, fontSize: '0.65rem' }} />
                                                    )}
                                                </TableCell>
                                                <TableCell>
                                                    {item.medication ? (
                                                        <Autocomplete
                                                            options={medicationBatches[item.medication.id] || []}
                                                            getOptionLabel={(option) => `${option.batch_number} (${dayjs(option.expiry_date).format('DD/MM/YY')})`}
                                                            value={item.batch}
                                                            onChange={(e, v) => handleItemChange(index, 'batch', v)}
                                                            renderInput={(params) => (
                                                                <TextField 
                                                                    {...params} 
                                                                    placeholder="Sélectionner lot..." 
                                                                    size="small" 
                                                                    error={item.batch && dayjs(item.batch.expiry_date).isBefore(dayjs().add(1, 'month'))}
                                                                    helperText={item.batch && dayjs(item.batch.expiry_date).isBefore(dayjs().add(1, 'month')) ? 'Expire bientôt' : ''}
                                                                />
                                                            )}
                                                            renderOption={(props, option) => {
                                                                const isExpiringSoon = dayjs(option.expiry_date).isBefore(dayjs().add(3, 'month'));
                                                                const isExpired = dayjs(option.expiry_date).isBefore(dayjs());
                                                                return (
                                                                    <Box component="li" {...props} sx={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                                                                        <Typography variant="body2">{option.batch_number}</Typography>
                                                                        <Chip 
                                                                            label={dayjs(option.expiry_date).format('MMM YYYY')} 
                                                                            size="small" 
                                                                            color={isExpired ? 'error' : isExpiringSoon ? 'warning' : 'default'}
                                                                            sx={{ fontSize: '0.7rem' }}
                                                                        />
                                                                    </Box>
                                                                );
                                                            }}
                                                        />
                                                    ) : '-'}
                                                </TableCell>
                                                <TableCell>
                                                    {item.medication ? (
                                                        <Box>
                                                            <Typography 
                                                                variant="body2" 
                                                                color={(item.unit === 'sell' ? ((item.batch?.quantity_remaining || item.medication.current_stock) / item.medication.conversion_factor) : (item.batch?.quantity_remaining || item.medication.current_stock)) < item.quantity ? 'error' : 'text.primary'}
                                                                fontWeight="bold"
                                                            >
                                                                {item.unit === 'sell' 
                                                                    ? `${nombreFr((item.batch?.quantity_remaining || item.medication.current_stock) / item.medication.conversion_factor)} ${uniteFr(item.medication.sell_unit, 'boîte')}`
                                                                    : `${nombreFr(item.batch?.quantity_remaining || item.medication.current_stock)} ${uniteFr(item.medication.base_unit, 'unité')}`
                                                                }
                                                            </Typography>
                                                            <Typography variant="caption" color="text.secondary">
                                                                {item.batch ? 'dans le lot' : 'en stock'}
                                                            </Typography>
                                                        </Box>
                                                    ) : '-'}
                                                </TableCell>
                                                <TableCell>
                                                    <TextField
                                                        select
                                                        size="small"
                                                        fullWidth
                                                        value={item.unit}
                                                        onChange={(e) => handleItemChange(index, 'unit', e.target.value)}
                                                        disabled={!item.medication}
                                                    >
                                                        <MenuItem value="sell">{uniteFr(item.medication?.sell_unit, 'Vente')}</MenuItem>
                                                        <MenuItem value="base">{uniteFr(item.medication?.base_unit, 'Base')}</MenuItem>
                                                    </TextField>
                                                </TableCell>
                                                <TableCell>
                                                    <TextField
                                                        type="number"
                                                        size="small"
                                                        value={item.quantity}
                                                        sx={{ minWidth: 72 }}
                                                        onChange={(e) => handleItemChange(index, 'quantity', e.target.value)}
                                                        InputProps={{ inputProps: { min: 0.0001, step: "any" } }}
                                                    />
                                                </TableCell>
                                                <TableCell>
                                                    <Typography variant="body2">
                                                        {new Intl.NumberFormat('fr-FR').format(item.price)}
                                                    </Typography>
                                                    <Typography variant="caption" color="text.secondary">
                                                        FCFA / {uniteFr(item.unit === 'sell' ? item.medication?.sell_unit : item.medication?.base_unit, '')}
                                                    </Typography>
                                                </TableCell>
                                                <TableCell sx={{ fontWeight: 'bold' }}>
                                                    {new Intl.NumberFormat('fr-FR').format(item.quantity * item.price)}
                                                </TableCell>
                                                <TableCell>
                                                    <IconButton color="error" onClick={() => removeItem(index)}>
                                                        <DeleteIcon />
                                                    </IconButton>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                        {formData.items.length === 0 && (
                                            <TableRow>
                                                <TableCell colSpan={6} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                                                    Ajoutez des médicaments à la liste
                                                </TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        </CardContent>
                    </Card>
                </Grid>
            </Grid>
        </Box>
    );
};

export default DispensingForm;
