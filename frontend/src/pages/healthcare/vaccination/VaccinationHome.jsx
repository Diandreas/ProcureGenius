import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Box, Button, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
    Dialog, DialogTitle, DialogContent, DialogActions, Grid, TextField, MenuItem, Autocomplete, CircularProgress, Stack,
} from '@mui/material';
import { Add as AddIcon, WhatsApp as WhatsAppIcon, Settings as SettingsIcon } from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import dayjs from 'dayjs';
import vaccinationAPI from '../../../services/vaccinationAPI';
import patientAPI from '../../../services/patientAPI';
import PageHeader from '../../../components/common/PageHeader';
import { StatusChip, StatTile, StatStrip, SectionCard, EmptyState } from '../../../components/healthcare/HealthUI';
import { formatCurrency, formatTime } from '../../../utils/formatters';

const emptyForm = {
    patient: null, vaccine_type: '', dose_number: '', administered_date: dayjs().format('YYYY-MM-DDTHH:mm'),
    next_dose_due_date: '', batch_number: '', notes: '',
};

const liste = (d) => (Array.isArray(d) ? d : d?.results || []);
const fmtJour = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');

/** Accueil du module Vaccination : registre du jour, rappels dus, vacciner un patient. */
export default function VaccinationHome() {
    const navigate = useNavigate();
    const { enqueueSnackbar } = useSnackbar();
    const today = dayjs().format('YYYY-MM-DD');
    const [registre, setRegistre] = useState([]);
    const [rappels, setRappels] = useState([]);
    const [types, setTypes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);
    const [patients, setPatients] = useState([]);
    const [searching, setSearching] = useState(false);
    const timer = useRef(null);

    const charger = useCallback(async () => {
        setLoading(true);
        try {
            const [r, d] = await Promise.all([
                vaccinationAPI.getRecords({ administered_on: today, page_size: 200 }),
                vaccinationAPI.getRecords({ due_until: dayjs().add(7, 'day').format('YYYY-MM-DD'), page_size: 200 }),
            ]);
            setRegistre(liste(r));
            setRappels(liste(d));
        } catch {
            enqueueSnackbar('Erreur lors du chargement des vaccinations', { variant: 'error' });
        } finally {
            setLoading(false);
        }
    }, [today, enqueueSnackbar]);

    useEffect(() => { charger(); }, [charger]);
    useEffect(() => {
        vaccinationAPI.getVaccineTypes({ is_active: true }).then(d => setTypes(liste(d))).catch(() => {});
    }, []);

    const chercher = (q) => {
        clearTimeout(timer.current);
        timer.current = setTimeout(async () => {
            setSearching(true);
            try { setPatients(liste(await patientAPI.getPatients({ search: q, page_size: 20 }))); } catch { setPatients([]); }
            setSearching(false);
        }, 250);
    };

    const ouvrir = (preset = {}) => {
        setForm({ ...emptyForm, administered_date: dayjs().format('YYYY-MM-DDTHH:mm'), ...preset });
        if (!preset.patient) chercher('');
        setOpen(true);
    };

    const enregistrer = async () => {
        if (!form.patient || !form.vaccine_type) {
            enqueueSnackbar('Choisissez le patient et le vaccin', { variant: 'warning' });
            return;
        }
        setSaving(true);
        try {
            const record = await vaccinationAPI.createRecord({
                patient: form.patient.id,
                vaccine_type: form.vaccine_type,
                dose_number: form.dose_number === '' ? null : form.dose_number,
                administered_date: form.administered_date,
                next_dose_due_date: form.next_dose_due_date || null,
                batch_number: form.batch_number,
                notes: form.notes,
            });
            try { await vaccinationAPI.generateRecordInvoice(record.id); } catch { /* facturation facultative */ }
            enqueueSnackbar(`Vaccination de ${form.patient.name} enregistrée`, { variant: 'success' });
            setOpen(false);
            charger();
        } catch {
            enqueueSnackbar("La vaccination n'a pas pu être enregistrée", { variant: 'error' });
        } finally {
            setSaving(false);
        }
    };

    const relancer = (r) => {
        const tel = String(r.patient_phone || '').replace(/[^\d]/g, '');
        if (!tel) {
            enqueueSnackbar('Pas de numéro de téléphone pour ce patient', { variant: 'warning' });
            return;
        }
        const message = `Bonjour ${r.patient_name}, votre rappel de vaccin ${r.vaccine_type_detail?.name || ''} est prévu le ${fmtJour(r.next_dose_due_date)}. Nous vous attendons au centre.`;
        window.open(`https://wa.me/${tel}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
    };

    const enRetard = rappels.filter(r => r.next_dose_due_date < today);
    const aVenir = rappels.filter(r => r.next_dose_due_date >= today);

    return (
        <Box>
            <PageHeader
                title="Vaccination"
                subtitle="Vaccinations du jour et rappels à faire"
                actions={(
                    <>
                        <Button variant="outlined" startIcon={<SettingsIcon />} onClick={() => navigate('/healthcare/vaccination/catalog')}>
                            Catalogue des vaccins
                        </Button>
                        <Button variant="contained" startIcon={<AddIcon />} onClick={() => ouvrir()}>
                            Vacciner un patient
                        </Button>
                    </>
                )}
            />

            <StatStrip>
                <StatTile label="Vaccinés aujourd'hui" value={registre.length} />
                <StatTile label="Rappels en retard" value={enRetard.length} tone={enRetard.length ? 'error' : undefined} />
                <StatTile label="Rappels sous 7 jours" value={aVenir.length} tone="warning" />
            </StatStrip>

            <SectionCard title={`Rappels dus (${rappels.length})`} subtitle="En retard ou prévus dans les 7 prochains jours" noPadding sx={{ mb: 2.5 }}>
                {loading ? (
                    <EmptyState title="Chargement…" mascot={null} compact />
                ) : rappels.length === 0 ? (
                    <EmptyState title="Aucun rappel à faire" description="Les prochaines doses prévues apparaîtront ici." mascot="thumbup" compact />
                ) : (
                    <TableContainer sx={{ border: 'none', borderRadius: 0 }}>
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell>Patient</TableCell>
                                    <TableCell>Vaccin</TableCell>
                                    <TableCell>Dose prévue</TableCell>
                                    <TableCell>Échéance</TableCell>
                                    <TableCell align="right">Actions</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {rappels.map(r => {
                                    const retard = r.next_dose_due_date < today;
                                    const jours = Math.abs(dayjs(r.next_dose_due_date).diff(dayjs(today), 'day'));
                                    return (
                                        <TableRow key={r.id} hover>
                                            <TableCell>
                                                <Typography variant="body2" fontWeight={600} sx={{ cursor: 'pointer', '&:hover': { color: 'primary.main' } }}
                                                    onClick={() => navigate(`/healthcare/patients/${r.patient}`)}>
                                                    {r.patient_name}
                                                </Typography>
                                                {r.patient_phone && <Typography variant="caption" color="text.secondary">{r.patient_phone}</Typography>}
                                            </TableCell>
                                            <TableCell>{r.vaccine_type_detail?.name || '—'}</TableCell>
                                            <TableCell>{r.dose_number ? `Dose ${Number(r.dose_number) + 1}` : 'Rappel'}</TableCell>
                                            <TableCell>
                                                <Stack direction="row" spacing={1} alignItems="center">
                                                    <span>{fmtJour(r.next_dose_due_date)}</span>
                                                    <StatusChip
                                                        label={retard ? `En retard de ${jours} j` : jours === 0 ? "Aujourd'hui" : `Dans ${jours} j`}
                                                        tone={retard ? 'error' : 'warning'} />
                                                </Stack>
                                            </TableCell>
                                            <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                                                <Button size="small" startIcon={<WhatsAppIcon />} onClick={() => relancer(r)}>Relancer</Button>
                                                <Button size="small" variant="outlined" sx={{ ml: 0.5 }}
                                                    onClick={() => ouvrir({
                                                        patient: { id: r.patient, name: r.patient_name },
                                                        vaccine_type: r.vaccine_type,
                                                        dose_number: r.dose_number ? Number(r.dose_number) + 1 : '',
                                                    })}>
                                                    Vacciner
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </TableContainer>
                )}
            </SectionCard>

            <SectionCard title={`Registre du jour (${registre.length})`} noPadding>
                {registre.length === 0 ? (
                    <EmptyState title="Aucune vaccination aujourd'hui" description="Cliquez sur « Vacciner un patient » pour enregistrer une dose." mascot={null} compact />
                ) : (
                    <TableContainer sx={{ border: 'none', borderRadius: 0 }}>
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell sx={{ width: 70 }}>Heure</TableCell>
                                    <TableCell>Patient</TableCell>
                                    <TableCell>Vaccin</TableCell>
                                    <TableCell>Dose</TableCell>
                                    <TableCell>Lot</TableCell>
                                    <TableCell>Vacciné par</TableCell>
                                    <TableCell>Prochaine dose</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {registre.map(r => (
                                    <TableRow key={r.id} hover sx={{ cursor: 'pointer' }} onClick={() => navigate(`/healthcare/patients/${r.patient}`)}>
                                        <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatTime(r.administered_date)}</TableCell>
                                        <TableCell sx={{ fontWeight: 600 }}>{r.patient_name}</TableCell>
                                        <TableCell>{r.vaccine_type_detail?.name || '—'}</TableCell>
                                        <TableCell>{r.dose_number || '—'}</TableCell>
                                        <TableCell>{r.batch_number || '—'}</TableCell>
                                        <TableCell>{r.administered_by_name || '—'}</TableCell>
                                        <TableCell>{r.next_dose_due_date ? fmtJour(r.next_dose_due_date) : '—'}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                )}
            </SectionCard>

            <Dialog open={open} onClose={() => !saving && setOpen(false)} maxWidth="sm" fullWidth>
                <DialogTitle>Vacciner un patient</DialogTitle>
                <DialogContent dividers>
                    <Grid container spacing={2}>
                        <Grid item xs={12}>
                            <Autocomplete
                                options={patients}
                                value={form.patient}
                                filterOptions={(x) => x}
                                loading={searching}
                                getOptionLabel={(o) => `${o.name}${o.patient_number ? ` (${o.patient_number})` : ''}`}
                                isOptionEqualToValue={(o, v) => o.id === v?.id}
                                noOptionsText="Aucun patient trouvé"
                                onInputChange={(e, v, reason) => reason === 'input' && chercher(v)}
                                onChange={(e, v) => setForm(p => ({ ...p, patient: v }))}
                                renderInput={(params) => (
                                    <TextField {...params} size="small" label="Patient *" placeholder="Nom, numéro ou téléphone"
                                        InputProps={{ ...params.InputProps, endAdornment: (<>{searching ? <CircularProgress size={16} /> : null}{params.InputProps.endAdornment}</>) }} />
                                )}
                            />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth select size="small" label="Vaccin *" value={form.vaccine_type}
                                onChange={e => setForm(p => ({ ...p, vaccine_type: e.target.value }))}>
                                {types.map(v => (
                                    <MenuItem key={v.id} value={v.id}>
                                        {v.name} {v.is_billable ? `(${formatCurrency(v.price)})` : '(gratuit)'}
                                    </MenuItem>
                                ))}
                            </TextField>
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth size="small" type="number" label="Numéro de dose"
                                value={form.dose_number} onChange={e => setForm(p => ({ ...p, dose_number: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth size="small" type="datetime-local" label="Date d'administration" InputLabelProps={{ shrink: true }}
                                value={form.administered_date} onChange={e => setForm(p => ({ ...p, administered_date: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth size="small" label="Numéro de lot"
                                value={form.batch_number} onChange={e => setForm(p => ({ ...p, batch_number: e.target.value }))} />
                        </Grid>
                        <Grid item xs={6}>
                            <TextField fullWidth size="small" type="date" label="Prochaine dose prévue" InputLabelProps={{ shrink: true }}
                                value={form.next_dose_due_date} onChange={e => setForm(p => ({ ...p, next_dose_due_date: e.target.value }))} />
                        </Grid>
                        <Grid item xs={12}>
                            <TextField fullWidth size="small" multiline minRows={2} label="Notes"
                                value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
                        </Grid>
                    </Grid>
                </DialogContent>
                <DialogActions>
                    <Button color="inherit" onClick={() => setOpen(false)} disabled={saving}>Annuler</Button>
                    <Button variant="contained" onClick={enregistrer} disabled={saving}>Enregistrer la vaccination</Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}
