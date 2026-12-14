import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  Grid, Stack, TextField, Typography, Alert,
} from '@mui/material';
import {
  ArrowBack as ArrowBackIcon,
  Edit as EditIcon,
  Download as DownloadIcon,
  ExitToApp as DischargeIcon,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import hospitalizationAPI from '../../../services/hospitalizationAPI';
import { StatusChip, SectionCard } from '../../../components/healthcare/HealthUI';
import { formatAge } from '../../../utils/formatters';
import dayjs from 'dayjs';
import 'dayjs/locale/fr';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { frFR } from '@mui/x-date-pickers/locales';

const STATUS = {
  admitted: { label: 'Hospitalisé', tone: 'primary' },
  discharged: { label: 'Sorti', tone: 'success' },
  transferred: { label: 'Transféré', tone: 'warning' },
};

const fmtDateTime = (dt) => (dt
  ? new Date(dt).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '—');

const dureeSejour = (debut, fin) => {
  if (!debut) return '';
  const ms = (fin ? new Date(fin) : new Date()) - new Date(debut);
  const jours = Math.floor(ms / 86400000);
  const heures = Math.floor((ms % 86400000) / 3600000);
  if (jours >= 1) return `${jours} jour${jours > 1 ? 's' : ''}${heures ? ` ${heures} h` : ''}`;
  return `${Math.max(0, heures)} h`;
};

const Champ = ({ label, children }) => (
  <Box sx={{ mb: 1.5 }}>
    <Typography variant="caption" color="text.secondary" component="div">{label}</Typography>
    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{children || '—'}</Typography>
  </Box>
);

const docteur = (d) => (d ? `Dr ${[d.first_name, d.last_name].filter(Boolean).join(' ')}` : '—');

/** Fiche séjour en lecture seule : sortie du patient, bon de sortie, modification. */
export default function HospitalizationDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const [h, setH] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [sortieOuverte, setSortieOuverte] = useState(false);
  const [sortie, setSortie] = useState({ discharge_summary: '', follow_up_instructions: '', prescribed_treatment_after: '', next_appointment_date: '' });
  const [enCours, setEnCours] = useState(false);

  const charger = useCallback(async () => {
    try {
      setH(await hospitalizationAPI.get(id));
    } catch {
      enqueueSnackbar('Séjour introuvable', { variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [id, enqueueSnackbar]);

  useEffect(() => { charger(); }, [charger]);

  const telechargerBon = async (patientName) => {
    setDownloading(true);
    try {
      const blob = await hospitalizationAPI.getDischargePDF(id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Bon_de_sortie_${(patientName || 'patient').replace(/\s+/g, '_')}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      enqueueSnackbar('Le bon de sortie n\'a pas pu être généré', { variant: 'error' });
    } finally {
      setDownloading(false);
    }
  };

  const ouvrirSortie = () => {
    setSortie({
      discharge_summary: h.discharge_summary || '',
      follow_up_instructions: h.follow_up_instructions || '',
      prescribed_treatment_after: h.prescribed_treatment_after || '',
      next_appointment_date: h.next_appointment_date || '',
    });
    setSortieOuverte(true);
  };

  const confirmerSortie = async () => {
    setEnCours(true);
    try {
      const data = { ...sortie, next_appointment_date: sortie.next_appointment_date || null };
      const maj = await hospitalizationAPI.discharge(id, data);
      setH(maj);
      setSortieOuverte(false);
      enqueueSnackbar(`${maj.patient_details?.name || 'Le patient'} est sorti. Bon de sortie en cours de téléchargement.`, { variant: 'success' });
      telechargerBon(maj.patient_details?.name);
    } catch (e) {
      enqueueSnackbar(e.response?.data?.detail || 'La sortie n\'a pas pu être enregistrée', { variant: 'error' });
    } finally {
      setEnCours(false);
    }
  };

  if (loading) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>;
  }
  if (!h) return null;

  const st = STATUS[h.status] || { label: h.status, tone: 'neutral' };
  const p = h.patient_details || {};
  const estHospitalise = h.status === 'admitted';

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2, flexWrap: 'wrap', gap: 1 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <Button size="small" startIcon={<ArrowBackIcon />} onClick={() => navigate('/healthcare/hospitalizations')}>Hospitalisations</Button>
          <Typography component="h2" sx={{ fontWeight: 600, fontSize: '1.125rem' }}>{p.name || 'Patient'}</Typography>
          <StatusChip label={st.label} tone={st.tone} dot />
        </Stack>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" size="small" startIcon={<EditIcon />} onClick={() => navigate(`/healthcare/hospitalizations/${id}/edit`)}>Modifier</Button>
          {h.status === 'discharged' && (
            <Button variant="outlined" size="small" startIcon={downloading ? <CircularProgress size={14} /> : <DownloadIcon />}
              disabled={downloading} onClick={() => telechargerBon(p.name)}>
              Bon de sortie
            </Button>
          )}
          {estHospitalise && (
            <Button variant="contained" size="small" startIcon={<DischargeIcon />} onClick={ouvrirSortie}>Faire sortir le patient</Button>
          )}
        </Stack>
      </Box>

      <Grid container spacing={2}>
        <Grid item xs={12} md={4}>
          <SectionCard title="Séjour" sx={{ mb: 2 }}>
            <Champ label="Patient">
              {[p.name, formatAge(p.date_of_birth), ({ M: 'Homme', F: 'Femme' })[p.gender]].filter(Boolean).join(' · ')}
            </Champ>
            <Champ label="Lit">{h.bed_number}</Champ>
            <Champ label="Admission">{fmtDateTime(h.admission_date)}</Champ>
            <Champ label={h.discharge_date ? 'Sortie' : 'Durée du séjour'}>
              {h.discharge_date ? `${fmtDateTime(h.discharge_date)} (${dureeSejour(h.admission_date, h.discharge_date)})` : dureeSejour(h.admission_date)}
            </Champ>
            <Champ label="Médecin admettant">{docteur(h.admitting_doctor_details)}</Champ>
            {h.discharging_doctor_details && <Champ label="Médecin de sortie">{docteur(h.discharging_doctor_details)}</Champ>}
          </SectionCard>
        </Grid>
        <Grid item xs={12} md={8}>
          <SectionCard title="Informations médicales" sx={{ mb: 2 }}>
            <Champ label="Motif d'hospitalisation">{h.admission_reason}</Champ>
            <Champ label="Diagnostic">{h.diagnosis}</Champ>
            <Champ label="Traitement pendant le séjour">{h.treatment_during_stay}</Champ>
          </SectionCard>
          {h.status !== 'admitted' ? (
            <SectionCard title="Sortie">
              <Champ label="Résumé de sortie">{h.discharge_summary}</Champ>
              <Champ label="Ordonnance de sortie">{h.prescribed_treatment_after}</Champ>
              <Champ label="Consignes de suivi">{h.follow_up_instructions}</Champ>
              <Champ label="Prochain rendez-vous">{h.next_appointment_date ? new Date(h.next_appointment_date).toLocaleDateString('fr-FR') : ''}</Champ>
            </SectionCard>
          ) : (
            <Alert severity="info">Le patient est hospitalisé. Le jour de sa sortie, cliquez sur « Faire sortir le patient » : le bon de sortie est généré en PDF.</Alert>
          )}
        </Grid>
      </Grid>

      <Dialog open={sortieOuverte} onClose={() => !enCours && setSortieOuverte(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Sortie de {p.name}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Date de sortie : maintenant ({fmtDateTime(new Date())}). Séjour de {dureeSejour(h.admission_date)}.
          </Typography>
          <Stack spacing={2}>
            <TextField label="Résumé de sortie" multiline minRows={3} size="small" fullWidth
              value={sortie.discharge_summary} onChange={(e) => setSortie(s => ({ ...s, discharge_summary: e.target.value }))}
              placeholder="Évolution pendant le séjour, état à la sortie" />
            <TextField label="Ordonnance de sortie" multiline minRows={2} size="small" fullWidth
              value={sortie.prescribed_treatment_after} onChange={(e) => setSortie(s => ({ ...s, prescribed_treatment_after: e.target.value }))}
              placeholder="Médicaments, posologie et durée" />
            <TextField label="Consignes de suivi" multiline minRows={2} size="small" fullWidth
              value={sortie.follow_up_instructions} onChange={(e) => setSortie(s => ({ ...s, follow_up_instructions: e.target.value }))} />
            <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="fr" localeText={frFR.components.MuiLocalizationProvider.defaultProps.localeText}>
              <DatePicker label="Prochain rendez-vous (facultatif)" format="DD/MM/YYYY" disablePast
                value={sortie.next_appointment_date ? dayjs(sortie.next_appointment_date) : null}
                onChange={(v) => setSortie(s => ({ ...s, next_appointment_date: v && v.isValid() ? v.format('YYYY-MM-DD') : '' }))}
                slotProps={{ textField: { size: 'small', sx: { maxWidth: 240 } } }} />
            </LocalizationProvider>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setSortieOuverte(false)} disabled={enCours}>Annuler</Button>
          <Button variant="contained" onClick={confirmerSortie} disabled={enCours}
            startIcon={enCours ? <CircularProgress size={14} color="inherit" /> : <DischargeIcon />}>
            Confirmer la sortie
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
