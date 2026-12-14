import React, { useState, useEffect, useCallback } from 'react';
import {
    Box, Card, CardContent, Grid, TextField, Typography, Chip, Button, Stack,
    Dialog, DialogTitle, DialogContent, DialogActions, Divider, MenuItem,
    Table, TableBody, TableCell, TableHead, TableRow, Checkbox, FormControlLabel, Alert,
} from '@mui/material';
import { Add as AddIcon, Receipt as ReceiptIcon, Vaccines as VaccinesIcon } from '@mui/icons-material';
import { useParams, useNavigate } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import dayjs from 'dayjs';
import maternityAPI from '../../../services/maternityAPI';
import vaccinationAPI from '../../../services/vaccinationAPI';
import LoadingState from '../../../components/LoadingState';
import BackButton from '../../../components/navigation/BackButton';
import { formatDate as formatDisplayDate, formatCurrency } from '../../../utils/formatters';
import { formatNumber } from '../../../utils/currency';
import { StatusChip } from '../../../components/healthcare/HealthUI';

const emptyVisit = {
    visit_date: dayjs().format('YYYY-MM-DDTHH:mm'), gestational_age_weeks: '', weight: '',
    blood_pressure_systolic: '', blood_pressure_diastolic: '', fundal_height: '',
    fetal_heart_rate: '', edema: false, fetal_movements: true, urine_test_results: '', notes: '',
};

const emptyDelivery = {
    delivery_date: dayjs().format('YYYY-MM-DDTHH:mm'), delivery_type: 'vaginal',
    labor_duration_hours: '', complications: '', attending_staff: '', mother_condition_after: '',
    create_linked_stay: true, bed_number: '',
};

const emptyNewborn = {
    name: '', sex: 'M', birth_weight_grams: '', birth_height_cm: '', head_circumference_cm: '',
    apgar_score_1min: '', apgar_score_5min: '', apgar_score_10min: '',
    condition_at_birth: '', feeding_type: '', birth_vaccinations: '',
};

const emptyPostnatal = {
    visit_date: dayjs().format('YYYY-MM-DDTHH:mm'), days_after_delivery: '', mother_condition: '',
    mother_weight: '', mother_blood_pressure_systolic: '', mother_blood_pressure_diastolic: '',
    newborn: '', newborn_weight_grams: '', feeding_status: '', complications: '', notes: '', next_visit_date: '',
};

const emptyVaccination = {
    vaccine_type: '', dose_number: '', administered_date: dayjs().format('YYYY-MM-DDTHH:mm'),
    next_dose_due_date: '', batch_number: '', notes: '',
};

export default function PregnancyDetail() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { enqueueSnackbar } = useSnackbar();
    const [pregnancy, setPregnancy] = useState(null);
    const [loading, setLoading] = useState(true);
    const [cpnDialogOpen, setCpnDialogOpen] = useState(false);
    const [deliveryDialogOpen, setDeliveryDialogOpen] = useState(false);
    const [newbornDialogOpen, setNewbornDialogOpen] = useState(false);
    const [postnatalDialogOpen, setPostnatalDialogOpen] = useState(false);
    const [vaccinationDialogOpen, setVaccinationDialogOpen] = useState(false);
    const [cpnForm, setCpnForm] = useState(emptyVisit);
    const [deliveryForm, setDeliveryForm] = useState(emptyDelivery);
    const [newbornForm, setNewbornForm] = useState(emptyNewborn);
    const [postnatalForm, setPostnatalForm] = useState(emptyPostnatal);
    const [vaccinationForm, setVaccinationForm] = useState(emptyVaccination);
    const [vaccineTypes, setVaccineTypes] = useState([]);
    const [saving, setSaving] = useState(false);

    const fetchPregnancy = useCallback(() => {
        maternityAPI.getPregnancy(id).then(setPregnancy).catch(() => {
            enqueueSnackbar('Erreur lors du chargement du dossier', { variant: 'error' });
        }).finally(() => setLoading(false));
    }, [id, enqueueSnackbar]);

    useEffect(() => { fetchPregnancy(); }, [fetchPregnancy]);
    useEffect(() => {
        vaccinationAPI.getVaccineTypes({ is_active: true }).then(data => {
            setVaccineTypes(Array.isArray(data) ? data : data.results || []);
        }).catch(() => {});
    }, []);

    // Le module Maternite enregistre l'acte medical, il ne facture pas : la
    // facturation se fait a l'accueil, comme pour tout le reste. Generer une
    // facture ici produisait un doublon (accouchement facture deux fois le
    // 06/11 puis le 10/11/2026). Ne pas reintroduire d'appel a
    // generate...Invoice dans cet ecran.
    const handleSaveCpn = async () => {
        setSaving(true);
        try {
            const visit = await maternityAPI.createPrenatalVisit({ ...cpnForm, pregnancy: id });
            enqueueSnackbar('Consultation prénatale enregistrée', { variant: 'success' });
            setCpnDialogOpen(false);
            setCpnForm(emptyVisit);
            fetchPregnancy();
        } catch (error) {
            enqueueSnackbar("Erreur lors de l'enregistrement de la CPN", { variant: 'error' });
        } finally {
            setSaving(false);
        }
    };

    const handleSaveDelivery = async () => {
        setSaving(true);
        try {
            const delivery = await maternityAPI.createDelivery({
                ...deliveryForm, pregnancy: id,
            });
            enqueueSnackbar('Accouchement enregistré', { variant: 'success' });
            setDeliveryDialogOpen(false);
            fetchPregnancy();
        } catch (error) {
            enqueueSnackbar("Erreur lors de l'enregistrement de l'accouchement", { variant: 'error' });
        } finally {
            setSaving(false);
        }
    };

    const handleSaveNewborn = async () => {
        if (!pregnancy.delivery) return;
        setSaving(true);
        try {
            await maternityAPI.createNewborn({ ...newbornForm, delivery: pregnancy.delivery.id });
            enqueueSnackbar('Nouveau-né enregistré', { variant: 'success' });
            setNewbornDialogOpen(false);
            setNewbornForm(emptyNewborn);
            fetchPregnancy();
        } catch (error) {
            enqueueSnackbar("Erreur lors de l'enregistrement du nouveau-né", { variant: 'error' });
        } finally {
            setSaving(false);
        }
    };

    const handleSavePostnatal = async () => {
        if (!pregnancy.delivery) return;
        setSaving(true);
        try {
            const payload = { ...postnatalForm, delivery: pregnancy.delivery.id };
            if (!payload.newborn) delete payload.newborn;
            const visit = await maternityAPI.createPostnatalVisit(payload);
            enqueueSnackbar('Suivi post-natal enregistré', { variant: 'success' });
            setPostnatalDialogOpen(false);
            setPostnatalForm(emptyPostnatal);
            fetchPregnancy();
        } catch (error) {
            enqueueSnackbar("Erreur lors de l'enregistrement du suivi post-natal", { variant: 'error' });
        } finally {
            setSaving(false);
        }
    };

    const handleSaveVaccination = async () => {
        if (!vaccinationForm.vaccine_type) {
            enqueueSnackbar('Sélectionnez un vaccin', { variant: 'warning' });
            return;
        }
        setSaving(true);
        try {
            // Pas de `patient` envoyé : le backend le déduit de `pregnancy`.
            const record = await vaccinationAPI.createRecord({
                ...vaccinationForm,
                pregnancy: id,
                dose_number: vaccinationForm.dose_number === '' ? null : vaccinationForm.dose_number,
                next_dose_due_date: vaccinationForm.next_dose_due_date === '' ? null : vaccinationForm.next_dose_due_date,
            });
            try {
                await vaccinationAPI.generateRecordInvoice(record.id);
            } catch (e) { /* facturation optionnelle, ne bloque pas l'enregistrement */ }
            enqueueSnackbar('Vaccination enregistrée', { variant: 'success' });
            setVaccinationDialogOpen(false);
            setVaccinationForm(emptyVaccination);
            fetchPregnancy();
        } catch (error) {
            enqueueSnackbar("Erreur lors de l'enregistrement de la vaccination", { variant: 'error' });
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <LoadingState />;
    if (!pregnancy) return null;

    const delivery = pregnancy.delivery;

    return (
        <Box sx={{ p: { xs: 2, md: 3 } }}>
            <BackButton />
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                <Box>
                    <Typography variant="h5" fontWeight="700">{pregnancy.patient_details?.name}</Typography>
                    <Typography variant="body2" color="text.secondary">
                        {pregnancy.status === 'ongoing' && pregnancy.lmp_date && (() => {
                            const jours = dayjs().startOf('day').diff(dayjs(pregnancy.lmp_date), 'day');
                            return jours >= 0 ? <><strong>{Math.floor(jours / 7)} SA{jours % 7 ? ` + ${jours % 7} j` : ''}</strong>{' · '}</> : null;
                        })()}
                        DPA : {pregnancy.expected_delivery_date ? formatDisplayDate(pregnancy.expected_delivery_date) : 'Non renseignée'}
                        {pregnancy.status === 'ongoing' && <>{' · '}Prochaine CPN : {pregnancy.next_visit_date ? formatDisplayDate(pregnancy.next_visit_date) : 'à programmer'}</>}
                        {' · '}Gravidité {pregnancy.gravidity ?? '-'} / Parité {pregnancy.parity ?? '-'}
                    </Typography>
                </Box>
                <StatusChip label={pregnancy.status === 'delivered' ? 'Accouchée' : pregnancy.status === 'terminated' ? 'Interrompue' : 'En cours'}
                    tone={pregnancy.status === 'delivered' ? 'success' : pregnancy.status === 'terminated' ? 'neutral' : 'primary'} dot />
            </Stack>
            {(pregnancy.overdue_vaccines || []).map((v, i) => (
                <Alert key={i} severity="warning" sx={{ mb: 2 }}
                    action={<Button color="inherit" size="small" onClick={() => setVaccinationDialogOpen(true)}>Vacciner</Button>}>
                    {v.vaccine}{v.dose ? ` dose ${v.dose}` : ''} prévue le {formatDisplayDate(v.due_date)} : en retard de {v.days_late} jour{v.days_late > 1 ? 's' : ''}.
                </Alert>
            ))}

            {/* Suivi prénatal */}
            <Card sx={{ mb: 3 }}>
                <CardContent>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                        <Typography variant="h6">Suivi prénatal (CPN)</Typography>
                        <Button size="small" startIcon={<AddIcon />} onClick={() => setCpnDialogOpen(true)}>
                            Ajouter une CPN
                        </Button>
                    </Stack>
                    <Table size="small">
                        <TableHead>
                            <TableRow>
                                <TableCell>Date</TableCell><TableCell>SA</TableCell><TableCell>Poids</TableCell>
                                <TableCell>Tension</TableCell><TableCell>HU</TableCell><TableCell>BCF</TableCell><TableCell></TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {(pregnancy.prenatal_visits || []).map(v => (
                                <TableRow key={v.id}>
                                    <TableCell>{dayjs(v.visit_date).format('DD/MM/YYYY HH:mm')}</TableCell>
                                    <TableCell>{v.gestational_age_weeks ?? '-'}</TableCell>
                                    <TableCell>{v.weight != null ? `${formatNumber(v.weight, 1)} kg` : '—'}</TableCell>
                                    <TableCell>{v.blood_pressure_systolic ?? '-'}/{v.blood_pressure_diastolic ?? '-'}</TableCell>
                                    <TableCell>{v.fundal_height != null ? `${formatNumber(v.fundal_height, 1)} cm` : '—'}</TableCell>
                                    <TableCell>{v.fetal_heart_rate ?? '-'} bpm</TableCell>
                                    <TableCell>
                                        {v.consultation && (
                                            <Button size="small" onClick={() => navigate(`/healthcare/consultations/${v.consultation}`)}>
                                                Voir la consultation
                                            </Button>
                                        )}
                                    </TableCell>
                                </TableRow>
                            ))}
                            {(!pregnancy.prenatal_visits || pregnancy.prenatal_visits.length === 0) && (
                                <TableRow><TableCell colSpan={7}><Typography color="text.secondary" variant="body2">Aucune CPN enregistrée</Typography></TableCell></TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            {/* Vaccinations anténatales */}
            <Card sx={{ mb: 3 }}>
                <CardContent>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                        <Typography variant="h6">Vaccinations (anténatales)</Typography>
                        <Button size="small" startIcon={<AddIcon />} onClick={() => setVaccinationDialogOpen(true)}>
                            Ajouter une vaccination
                        </Button>
                    </Stack>
                    <Table size="small">
                        <TableHead>
                            <TableRow>
                                <TableCell>Date</TableCell><TableCell>Vaccin</TableCell><TableCell>Dose</TableCell>
                                <TableCell>Prochaine dose</TableCell><TableCell>Facturation</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {(pregnancy.vaccination_records || []).map(v => (
                                <TableRow key={v.id}>
                                    <TableCell>{dayjs(v.administered_date).format('DD/MM/YYYY HH:mm')}</TableCell>
                                    <TableCell>
                                        <Stack direction="row" alignItems="center" spacing={0.5}>
                                            <VaccinesIcon sx={{ fontSize: 16, color: 'primary.main' }} />
                                            <Typography variant="body2">{v.vaccine_type_detail?.name}</Typography>
                                        </Stack>
                                    </TableCell>
                                    <TableCell>{v.dose_number ?? '-'}</TableCell>
                                    <TableCell>{v.next_dose_due_date ? dayjs(v.next_dose_due_date).format('DD/MM/YYYY') : '-'}</TableCell>
                                    <TableCell>
                                        {v.invoice_detail ? (
                                            <StatusChip tone="success" label={`Facturé — ${formatCurrency(v.invoice_detail.total_amount)}`} />
                                        ) : (
                                            <Chip size="small" variant="outlined" label="Gratuit" />
                                        )}
                                    </TableCell>
                                </TableRow>
                            ))}
                            {(!pregnancy.vaccination_records || pregnancy.vaccination_records.length === 0) && (
                                <TableRow><TableCell colSpan={5}><Typography color="text.secondary" variant="body2">Aucune vaccination anténatale enregistrée</Typography></TableCell></TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            {/* Accouchement */}
            <Card sx={{ mb: 3 }}>
                <CardContent>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                        <Typography variant="h6">Accouchement</Typography>
                        {!delivery && (
                            <Button size="small" variant="contained" startIcon={<AddIcon />} onClick={() => setDeliveryDialogOpen(true)}>
                                Enregistrer l'accouchement
                            </Button>
                        )}
                    </Stack>
                    {delivery ? (
                        <Box>
                            <Typography variant="body2">
                                {dayjs(delivery.delivery_date).format('DD/MM/YYYY HH:mm')} — {
                                    { vaginal: 'Voie basse', cesarean: 'Césarienne', instrumental: 'Voie basse instrumentale' }[delivery.delivery_type]
                                }
                            </Typography>
                            {delivery.hospitalization && (
                                <Button
                                    size="small" sx={{ mt: 1 }}
                                    onClick={() => navigate(`/healthcare/hospitalizations/${delivery.hospitalization}`)}
                                >
                                    Voir le séjour d'hospitalisation lié
                                </Button>
                            )}
                            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 2 }}>
                                <Typography variant="subtitle2">Nouveau-né(s)</Typography>
                                <Button size="small" startIcon={<AddIcon />} onClick={() => setNewbornDialogOpen(true)}>
                                    Ajouter un nouveau-né
                                </Button>
                            </Stack>
                            {(delivery.newborns || []).map(n => (
                                <Typography key={n.id} variant="body2">
                                    {n.name || 'Nouveau-né'} — {n.sex === 'M' ? 'Garçon' : 'Fille'}, {n.birth_weight_grams ?? '-'} g, Apgar {n.apgar_score_1min ?? '-'}/{n.apgar_score_5min ?? '-'}
                                </Typography>
                            ))}
                            {(!delivery.newborns || delivery.newborns.length === 0) && (
                                <Typography variant="body2" color="text.secondary">Aucun nouveau-né enregistré pour l'instant.</Typography>
                            )}
                        </Box>
                    ) : (
                        <Typography variant="body2" color="text.secondary">Accouchement pas encore enregistré.</Typography>
                    )}
                </CardContent>
            </Card>

            {/* Suivi post-natal */}
            {delivery && (
                <Card sx={{ mb: 3 }}>
                    <CardContent>
                        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                            <Typography variant="h6">Suivi post-natal</Typography>
                            <Button size="small" startIcon={<AddIcon />} onClick={() => setPostnatalDialogOpen(true)}>
                                Ajouter une visite
                            </Button>
                        </Stack>
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell>Date</TableCell><TableCell>J+</TableCell><TableCell>Poids mère</TableCell>
                                    <TableCell>Tension mère</TableCell><TableCell>Poids bébé</TableCell><TableCell>Alimentation</TableCell><TableCell></TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {(delivery.postnatal_visits || []).map(v => (
                                    <TableRow key={v.id}>
                                        <TableCell>{dayjs(v.visit_date).format('DD/MM/YYYY HH:mm')}</TableCell>
                                        <TableCell>{v.days_after_delivery ?? '-'}</TableCell>
                                        <TableCell>{v.mother_weight != null ? `${formatNumber(v.mother_weight, 1)} kg` : '—'}</TableCell>
                                        <TableCell>{v.mother_blood_pressure_systolic ?? '-'}/{v.mother_blood_pressure_diastolic ?? '-'}</TableCell>
                                        <TableCell>{v.newborn_weight_grams ?? '-'} g</TableCell>
                                        <TableCell>
                                            {{ breast: 'Maternel', formula: 'Artificiel', mixed: 'Mixte' }[v.feeding_status] || '-'}
                                        </TableCell>
                                        <TableCell>
                                            {v.consultation && (
                                                <Button size="small" onClick={() => navigate(`/healthcare/consultations/${v.consultation}`)}>
                                                    Voir la consultation
                                                </Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                                {(!delivery.postnatal_visits || delivery.postnatal_visits.length === 0) && (
                                    <TableRow><TableCell colSpan={7}><Typography color="text.secondary" variant="body2">Aucune visite post-natale enregistrée</Typography></TableCell></TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {/* Dialog CPN */}
            <Dialog open={cpnDialogOpen} onClose={() => setCpnDialogOpen(false)} maxWidth="sm" fullWidth>
                <DialogTitle>Nouvelle consultation prénatale</DialogTitle>
                <DialogContent dividers>
                    <Grid container spacing={2} sx={{ mt: 0.5 }}>
                        <Grid item xs={6}>
                            <TextField fullWidth type="datetime-local" label="Date de visite" InputLabelProps={{ shrink: true }}
                                value={cpnForm.visit_date} onChange={e => setCpnForm(p => ({ ...p, visit_date: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth type="number" label="Âge gestationnel (SA)"
                                value={cpnForm.gestational_age_weeks} onChange={e => setCpnForm(p => ({ ...p, gestational_age_weeks: e.target.value }))} />
                        </Grid>
                        <Grid item xs={4}>
                            <TextField fullWidth type="number" label="Poids (kg)"
                                value={cpnForm.weight} onChange={e => setCpnForm(p => ({ ...p, weight: e.target.value }))} />
                        </Grid>
                        <Grid item xs={4}>
                            <TextField fullWidth type="number" label="Tension systolique"
                                value={cpnForm.blood_pressure_systolic} onChange={e => setCpnForm(p => ({ ...p, blood_pressure_systolic: e.target.value }))} />
                        </Grid>
                        <Grid item xs={4}>
                            <TextField fullWidth type="number" label="Tension diastolique"
                                value={cpnForm.blood_pressure_diastolic} onChange={e => setCpnForm(p => ({ ...p, blood_pressure_diastolic: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth type="number" label="Hauteur utérine (cm)"
                                value={cpnForm.fundal_height} onChange={e => setCpnForm(p => ({ ...p, fundal_height: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth type="number" label="Bruits du cœur fœtal (bpm)"
                                value={cpnForm.fetal_heart_rate} onChange={e => setCpnForm(p => ({ ...p, fetal_heart_rate: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <FormControlLabel control={<Checkbox checked={cpnForm.edema} onChange={e => setCpnForm(p => ({ ...p, edema: e.target.checked }))} />} label="Œdèmes" />
                        </Grid>
                        <Grid item xs={6}>
                            <FormControlLabel control={<Checkbox checked={cpnForm.fetal_movements} onChange={e => setCpnForm(p => ({ ...p, fetal_movements: e.target.checked }))} />} label="Mouvements fœtaux actifs" />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth label="Bandelette urinaire (albumine/glucose)"
                                value={cpnForm.urine_test_results} onChange={e => setCpnForm(p => ({ ...p, urine_test_results: e.target.value }))} />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth multiline minRows={2} label="Notes"
                                value={cpnForm.notes} onChange={e => setCpnForm(p => ({ ...p, notes: e.target.value }))} />
                        </Grid>
                    </Grid>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setCpnDialogOpen(false)}>Annuler</Button>
                    <Button variant="contained" onClick={handleSaveCpn} disabled={saving} startIcon={<ReceiptIcon />}>
                        Enregistrer + Facturer
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Dialog Vaccination anténatale */}
            <Dialog open={vaccinationDialogOpen} onClose={() => setVaccinationDialogOpen(false)} maxWidth="sm" fullWidth>
                <DialogTitle>Nouvelle vaccination anténatale</DialogTitle>
                <DialogContent dividers>
                    <Grid container spacing={2} sx={{ mt: 0.5 }}>
                        <Grid item xs={12}>
                            <TextField fullWidth select label="Vaccin *" value={vaccinationForm.vaccine_type}
                                onChange={e => setVaccinationForm(p => ({ ...p, vaccine_type: e.target.value }))}>
                                {vaccineTypes.map(v => (
                                    <MenuItem key={v.id} value={v.id}>
                                        {v.name} {v.is_billable ? `(${formatCurrency(v.price)})` : '(Gratuit)'}
                                    </MenuItem>
                                ))}
                            </TextField>
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth type="number" label="Numéro de dose"
                                value={vaccinationForm.dose_number} onChange={e => setVaccinationForm(p => ({ ...p, dose_number: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth type="datetime-local" label="Date d'administration" InputLabelProps={{ shrink: true }}
                                value={vaccinationForm.administered_date} onChange={e => setVaccinationForm(p => ({ ...p, administered_date: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth type="date" label="Prochaine dose due" InputLabelProps={{ shrink: true }}
                                value={vaccinationForm.next_dose_due_date} onChange={e => setVaccinationForm(p => ({ ...p, next_dose_due_date: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth label="Numéro de lot"
                                value={vaccinationForm.batch_number} onChange={e => setVaccinationForm(p => ({ ...p, batch_number: e.target.value }))} />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth multiline minRows={2} label="Notes"
                                value={vaccinationForm.notes} onChange={e => setVaccinationForm(p => ({ ...p, notes: e.target.value }))} />
                        </Grid>
                    </Grid>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setVaccinationDialogOpen(false)}>Annuler</Button>
                    <Button variant="contained" onClick={handleSaveVaccination} disabled={saving}>Enregistrer</Button>
                </DialogActions>
            </Dialog>

            {/* Dialog Accouchement */}
            <Dialog open={deliveryDialogOpen} onClose={() => setDeliveryDialogOpen(false)} maxWidth="sm" fullWidth>
                <DialogTitle>Enregistrer l'accouchement</DialogTitle>
                <DialogContent dividers>
                    <Grid container spacing={2} sx={{ mt: 0.5 }}>
                        <Grid item xs={6}>
                            <TextField fullWidth type="datetime-local" label="Date/heure" InputLabelProps={{ shrink: true }}
                                value={deliveryForm.delivery_date} onChange={e => setDeliveryForm(p => ({ ...p, delivery_date: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth select label="Type d'accouchement"
                                value={deliveryForm.delivery_type} onChange={e => setDeliveryForm(p => ({ ...p, delivery_type: e.target.value }))}>
                                <MenuItem value="vaginal">Voie basse</MenuItem>
                                <MenuItem value="cesarean">Césarienne</MenuItem>
                                <MenuItem value="instrumental">Voie basse instrumentale</MenuItem>
                            </TextField>
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth type="number" label="Durée du travail (heures)"
                                value={deliveryForm.labor_duration_hours} onChange={e => setDeliveryForm(p => ({ ...p, labor_duration_hours: e.target.value }))} />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth multiline minRows={2} label="Complications"
                                value={deliveryForm.complications} onChange={e => setDeliveryForm(p => ({ ...p, complications: e.target.value }))} />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth label="Personnel présent"
                                value={deliveryForm.attending_staff} onChange={e => setDeliveryForm(p => ({ ...p, attending_staff: e.target.value }))} />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth multiline minRows={2} label="État de la mère après accouchement"
                                value={deliveryForm.mother_condition_after} onChange={e => setDeliveryForm(p => ({ ...p, mother_condition_after: e.target.value }))} />
                        </Grid>
                        <Divider sx={{ width: '100%', my: 1 }} />
                        <Grid item xs={12}>
                            <FormControlLabel
                                control={<Checkbox checked={deliveryForm.create_linked_stay} onChange={e => setDeliveryForm(p => ({ ...p, create_linked_stay: e.target.checked }))} />}
                                label="Créer un séjour d'hospitalisation lié (mère)"
                            />
                        </Grid>
                        {deliveryForm.create_linked_stay && (
                            <Grid item xs={12}>
                                <TextField fullWidth label="Numéro de lit"
                                    value={deliveryForm.bed_number} onChange={e => setDeliveryForm(p => ({ ...p, bed_number: e.target.value }))} />
                            </Grid>
                        )}
                    </Grid>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeliveryDialogOpen(false)}>Annuler</Button>
                    <Button variant="contained" onClick={handleSaveDelivery} disabled={saving} startIcon={<ReceiptIcon />}>
                        Enregistrer + Facturer
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Dialog Nouveau-né */}
            <Dialog open={newbornDialogOpen} onClose={() => setNewbornDialogOpen(false)} maxWidth="sm" fullWidth>
                <DialogTitle>Nouveau-né</DialogTitle>
                <DialogContent dividers>
                    <Grid container spacing={2} sx={{ mt: 0.5 }}>
                        <Grid item xs={8}>
                            <TextField fullWidth label="Nom (optionnel)"
                                value={newbornForm.name} onChange={e => setNewbornForm(p => ({ ...p, name: e.target.value }))} />
                        </Grid>
                        <Grid item xs={4}>
                            <TextField fullWidth select label="Sexe"
                                value={newbornForm.sex} onChange={e => setNewbornForm(p => ({ ...p, sex: e.target.value }))}>
                                <MenuItem value="M">Masculin</MenuItem>
                                <MenuItem value="F">Féminin</MenuItem>
                            </TextField>
                        </Grid>
                        <Grid item xs={4}>
                            <TextField fullWidth type="number" label="Poids naissance (g)"
                                value={newbornForm.birth_weight_grams} onChange={e => setNewbornForm(p => ({ ...p, birth_weight_grams: e.target.value }))} />
                        </Grid>
                        <Grid item xs={4}>
                            <TextField fullWidth type="number" label="Taille (cm)"
                                value={newbornForm.birth_height_cm} onChange={e => setNewbornForm(p => ({ ...p, birth_height_cm: e.target.value }))} />
                        </Grid>
                        <Grid item xs={4}>
                            <TextField fullWidth type="number" label="Périmètre crânien (cm)"
                                value={newbornForm.head_circumference_cm} onChange={e => setNewbornForm(p => ({ ...p, head_circumference_cm: e.target.value }))} />
                        </Grid>
                        <Grid item xs={4}>
                            <TextField fullWidth type="number" label="Apgar 1 min"
                                value={newbornForm.apgar_score_1min} onChange={e => setNewbornForm(p => ({ ...p, apgar_score_1min: e.target.value }))} />
                        </Grid>
                        <Grid item xs={4}>
                            <TextField fullWidth type="number" label="Apgar 5 min"
                                value={newbornForm.apgar_score_5min} onChange={e => setNewbornForm(p => ({ ...p, apgar_score_5min: e.target.value }))} />
                        </Grid>
                        <Grid item xs={4}>
                            <TextField fullWidth type="number" label="Apgar 10 min"
                                value={newbornForm.apgar_score_10min} onChange={e => setNewbornForm(p => ({ ...p, apgar_score_10min: e.target.value }))} />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth select label="Alimentation"
                                value={newbornForm.feeding_type} onChange={e => setNewbornForm(p => ({ ...p, feeding_type: e.target.value }))}>
                                <MenuItem value="">Non renseigné</MenuItem>
                                <MenuItem value="breast">Allaitement maternel</MenuItem>
                                <MenuItem value="formula">Allaitement artificiel</MenuItem>
                                <MenuItem value="mixed">Mixte</MenuItem>
                            </TextField>
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth multiline minRows={2} label="État à la naissance"
                                value={newbornForm.condition_at_birth} onChange={e => setNewbornForm(p => ({ ...p, condition_at_birth: e.target.value }))} />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth label="Vaccinations à la naissance" placeholder="Ex: BCG, Polio 0"
                                value={newbornForm.birth_vaccinations} onChange={e => setNewbornForm(p => ({ ...p, birth_vaccinations: e.target.value }))} />
                        </Grid>
                    </Grid>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setNewbornDialogOpen(false)}>Annuler</Button>
                    <Button variant="contained" onClick={handleSaveNewborn} disabled={saving}>
                        Enregistrer
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Dialog Suivi post-natal */}
            <Dialog open={postnatalDialogOpen} onClose={() => setPostnatalDialogOpen(false)} maxWidth="sm" fullWidth>
                <DialogTitle>Visite post-natale</DialogTitle>
                <DialogContent dividers>
                    <Grid container spacing={2} sx={{ mt: 0.5 }}>
                        <Grid item xs={6}>
                            <TextField fullWidth type="datetime-local" label="Date de visite" InputLabelProps={{ shrink: true }}
                                value={postnatalForm.visit_date} onChange={e => setPostnatalForm(p => ({ ...p, visit_date: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth type="number" label="Jours après l'accouchement"
                                value={postnatalForm.days_after_delivery} onChange={e => setPostnatalForm(p => ({ ...p, days_after_delivery: e.target.value }))} />
                        </Grid>
                        {(delivery?.newborns?.length || 0) > 1 && (
                            <Grid item xs={12}>
                                <TextField fullWidth select label="Nouveau-né concerné"
                                    value={postnatalForm.newborn} onChange={e => setPostnatalForm(p => ({ ...p, newborn: e.target.value }))}>
                                    <MenuItem value="">Tous / non spécifié</MenuItem>
                                    {delivery.newborns.map(n => (
                                        <MenuItem key={n.id} value={n.id}>{n.name || 'Nouveau-né'} ({n.sex === 'M' ? 'G' : 'F'})</MenuItem>
                                    ))}
                                </TextField>
                            </Grid>
                        )}
                        <Grid item xs={6}>
                            <TextField fullWidth type="number" label="Poids mère (kg)"
                                value={postnatalForm.mother_weight} onChange={e => setPostnatalForm(p => ({ ...p, mother_weight: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth type="number" label="Poids bébé (g)"
                                value={postnatalForm.newborn_weight_grams} onChange={e => setPostnatalForm(p => ({ ...p, newborn_weight_grams: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth type="number" label="Tension systolique mère"
                                value={postnatalForm.mother_blood_pressure_systolic} onChange={e => setPostnatalForm(p => ({ ...p, mother_blood_pressure_systolic: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth type="number" label="Tension diastolique mère"
                                value={postnatalForm.mother_blood_pressure_diastolic} onChange={e => setPostnatalForm(p => ({ ...p, mother_blood_pressure_diastolic: e.target.value }))} />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth select label="Alimentation"
                                value={postnatalForm.feeding_status} onChange={e => setPostnatalForm(p => ({ ...p, feeding_status: e.target.value }))}>
                                <MenuItem value="">Non renseigné</MenuItem>
                                <MenuItem value="breast">Allaitement maternel</MenuItem>
                                <MenuItem value="formula">Allaitement artificiel</MenuItem>
                                <MenuItem value="mixed">Mixte</MenuItem>
                            </TextField>
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth multiline minRows={2} label="État de la mère"
                                value={postnatalForm.mother_condition} onChange={e => setPostnatalForm(p => ({ ...p, mother_condition: e.target.value }))} />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth multiline minRows={2} label="Complications"
                                value={postnatalForm.complications} onChange={e => setPostnatalForm(p => ({ ...p, complications: e.target.value }))} />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth multiline minRows={2} label="Notes"
                                value={postnatalForm.notes} onChange={e => setPostnatalForm(p => ({ ...p, notes: e.target.value }))} />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth type="date" label="Prochaine visite" InputLabelProps={{ shrink: true }}
                                value={postnatalForm.next_visit_date} onChange={e => setPostnatalForm(p => ({ ...p, next_visit_date: e.target.value }))} />
                        </Grid>
                    </Grid>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setPostnatalDialogOpen(false)}>Annuler</Button>
                    <Button variant="contained" onClick={handleSavePostnatal} disabled={saving} startIcon={<ReceiptIcon />}>
                        Enregistrer + Facturer
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}
