import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Mascot from '../../components/Mascot';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box, Typography, Tabs, Tab, Chip, TextField, InputAdornment, Button, IconButton, Tooltip,
  Card, CardContent, Table, TableHead, TableRow, TableCell, TableBody, TableContainer, Paper,
  Pagination, CircularProgress, Dialog, DialogTitle, DialogContent, DialogActions,
  ToggleButton, ToggleButtonGroup, MenuItem, FormControlLabel, Switch, Stack, Badge,
  useMediaQuery, useTheme, Alert, Menu, ListItemIcon, ListItemText, Divider,
} from '@mui/material';
import {
  Search as SearchIcon,
  WhatsApp as WhatsAppIcon,
  Phone as PhoneIcon,
  FilterList as FilterIcon,
  Download as DownloadIcon,
  SettingsOutlined as SettingsIcon,
  ChatBubbleOutline as RelanceIcon,
  Cake as CakeIcon,
  CloudDownload as ToutIcon,
  Description as RapportIcon,
  KeyboardArrowDown as FlecheIcon,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import MonthlyReportButton from '../../components/crm/MonthlyReportButton';
import crmAPI from '../../services/crmAPI';
import useCurrentUser from '../../hooks/useCurrentUser';
import PassagesPanel from './PassagesPanel';
import StatsPanel from './StatsPanel';
import CampagnesPanel from './CampagnesPanel';
import QualitePanel from './QualitePanel';
import ReglagesDialog from './ReglagesDialog';
import RelanceDialog from '../../components/crm/RelanceDialog';
import Etiquettes from '../../components/crm/Etiquettes';
import { chargerMotifs, ilYa, jourCourt } from '../../components/crm/crmData';
import { useModules } from '../../contexts/ModuleContext';
import { formatPersonName } from '../../utils/formatters';
import { formatCurrency } from '../../utils/currency';

const TAILLE_PAGE = 30;

/*
 * Architecture du Suivi patients (4 onglets) :
 *  - « À faire aujourd'hui » : les listes de travail, rangées en trois familles
 *    (À relancer / Prévention et attentions / Fiches à compléter + bilan de qualité).
 *  - « Patients » : la liste complète avec recherche et filtres, et les passages notés au comptoir.
 *  - « Relances et campagnes » : les campagnes et le résultat des relances.
 *  - « Statistiques » : vue d'ensemble, équipe et caisse, provenance et fidélité, ventes, parcours.
 * Les réglages (motifs, provenances) sont dans une seule fenêtre ; les exports dans un seul menu.
 */
const ONGLETS = [
  { value: 'aujourdhui', label: "À faire aujourd'hui", aide: 'Les patients à contacter aujourd\'hui : un message WhatsApp ou un appel, et la relance est notée.' },
  { value: 'patients', label: 'Patients', aide: 'Tous les patients suivis, avec recherche et filtres, et les passages notés au comptoir.' },
  { value: 'relances', label: 'Relances et campagnes', aide: 'Vos campagnes (porte-à-porte, réseaux, dépistages) et ce que rapportent les relances.' },
  { value: 'stats', label: 'Statistiques', aide: 'Les chiffres du centre sur la période de votre choix.' },
];

// Les listes de travail, regroupées par famille.
const FAMILLES = [
  {
    code: 'relancer', label: 'À relancer',
    aide: 'Du plus utile au moins urgent : patients venus il y a 3 à 6 semaines, rappels promis, rendez-vous manqués.',
    segments: ['golden', 'to_call_back', 'promised_missing', 'awaited', 'revisit_due', 'not_back_60'],
  },
  {
    code: 'prevention', label: 'Prévention et attentions', court: 'Prévention',
    aide: 'Vaccins à rappeler, anniversaires à souhaiter, nouveaux patients à remercier.',
    segments: ['vaccine_due', 'birthday_week', 'birthday_last_week', 'new_month'],
  },
  {
    code: 'fiches', label: 'Fiches à compléter', court: 'Fiches',
    aide: 'Fiches sans provenance ou jamais facturées, et le bilan de ce qui manque dans les fiches.',
    segments: ['no_origin', 'never_billed', 'qualite'],
  },
];
const FAMILLE_DE = Object.fromEntries(FAMILLES.flatMap((f) => f.segments.map((s) => [s, f.code])));
const SEGMENTS_PATIENTS = ['all', 'loyal'];

// Chiffres du jour en tête de l'onglet « À faire aujourd'hui » (un clic ouvre la liste).
const CHIFFRES_DU_JOUR = [
  { code: 'golden', label: 'À relancer maintenant', aide: 'Venus il y a 3 à 6 semaines' },
  { code: 'to_call_back', label: 'À rappeler', aide: 'Rappel promis lors d\'une relance' },
  { code: 'vaccine_due', label: 'Vaccins à rappeler', aide: 'Dose suivante due' },
  { code: 'birthday_week', label: 'Anniversaires', aide: 'Cette semaine' },
];

// Motif de relance proposé d'office selon la liste dans laquelle on travaille.
const MOTIF_PAR_SEGMENT = {
  golden: 'Rappel de suivi',
  to_call_back: 'Rappel de suivi',
  revisit_due: 'Rappel de suivi',
  promised_missing: 'Rappel de suivi',
  not_back_60: 'Rappel de suivi',
  new_month: 'Rappel de suivi',
  vaccine_due: 'Vaccination',
  birthday_week: 'Vœux / anniversaire',
  birthday_last_week: 'Vœux / anniversaire',
};

const TEXTE_ETAT = { came: 'venu', waiting: 'attendu', missed: 'pas venu' };

const MODELES_MESSAGE = {
  revisit_due: "Bonjour {nom}, ici {centre}. Votre contrôle était prévu ces jours-ci. Quand pouvez-vous passer nous voir ?",
  golden: "Bonjour {nom}, ici {centre}. Comment allez-vous depuis votre passage chez nous ? Si vous avez besoin d'un suivi ou d'un contrôle, nous sommes là.",
  awaited: "Bonjour {nom}, ici {centre}. Nous vous attendons comme convenu. N'hésitez pas à nous prévenir si vous avez un empêchement.",
  promised_missing: "Bonjour {nom}, ici {centre}. Vous deviez passer nous voir et nous vous attendons toujours. Quel jour vous conviendrait ?",
  not_back_60: "Bonjour {nom}, ici {centre}. Cela fait un moment que nous ne vous avons pas vu. Comment allez-vous ? N'hésitez pas à passer nous voir.",
  new_month: "Bonjour {nom}, merci d'avoir choisi {centre}. Comment vous sentez-vous depuis votre visite ?",
  vaccine_due: "Bonjour {nom}, ici {centre}. Nous vous rappelons que votre prochain vaccin approche. Passez nous voir pour le faire.",
  birthday_week: "Bonjour {nom}, toute l'équipe de {centre} vous souhaite un joyeux anniversaire !",
  birthday_last_week: "Bonjour {nom}, avec un petit retard, toute l'équipe de {centre} vous souhaite un joyeux anniversaire !",
  loyal: "Bonjour {nom}, merci pour votre fidélité à {centre}. Prenez soin de vous !",
  defaut: "Bonjour {nom}, ici {centre}. ",
};

const FILTRES_VIDES = {
  gender: '', age_min: '', age_max: '', min_visits: '', inactive_days: '',
  quartier: '', service: '', privilege_card: false, include_external: false,
};

const TRIS = [
  { value: '-last_visit', label: 'Dernière visite (récente d\'abord)' },
  { value: 'last_visit', label: 'Dernière visite (ancienne d\'abord)' },
  { value: 'name', label: 'Nom' },
  { value: '-visits', label: 'Nombre de visites' },
  { value: '-created_at', label: 'Nouveaux d\'abord' },
];

// Une seule règle d'affichage des noms dans l'application : « Prénom NOM »
const titre = (nom) => formatPersonName(nom);

const depuis = (jours) => {
  if (jours === null || jours === undefined) return 'Jamais facturé';
  if (jours < 1) return "Aujourd'hui";
  if (jours === 1) return 'Hier';
  if (jours < 60) return `il y a ${jours} jours`;
  if (jours < 365) return `il y a ${Math.round(jours / 30)} mois`;
  const ans = Math.floor(jours / 365);
  return `il y a ${ans} an${ans > 1 ? 's' : ''}`;
};

const fmt = (n) => formatCurrency(n || 0);

// « 699721804 / 677 00 11 22 » -> « 699 72 18 04 / 677 00 11 22 » : lisible et facile à dicter.
const telephoneLisible = (brut) => (brut || '').split('/').map((morceau) => {
  let chiffres = morceau.replace(/\D/g, '');
  if (chiffres.length === 12 && chiffres.startsWith('237')) chiffres = chiffres.slice(3);
  return chiffres.length === 9
    ? `${chiffres.slice(0, 3)} ${chiffres.slice(3, 5)} ${chiffres.slice(5, 7)} ${chiffres.slice(7)}`
    : morceau.trim();
}).filter(Boolean).join(' / ');

// « 1990-03-12 » -> « 12/03/1990 », sans passer par Date (pas de décalage de fuseau).
const dateNaissance = (iso) => {
  const [a, m, j] = String(iso).slice(0, 10).split('-');
  return `${j}/${m}/${a}`;
};

const anniversaireProche = (jours, depuis) => {
  if (depuis != null && depuis >= 1 && depuis <= 7) return ` · anniversaire il y a ${depuis} j`;
  if (jours === 0) return " · anniversaire aujourd'hui";
  if (jours === 1) return ' · anniversaire demain';
  if (jours != null && jours <= 7) return ` · anniversaire dans ${jours} j`;
  return '';
};

const lireMemoire = (cle) => {
  try { return window.localStorage.getItem(cle); } catch (e) { return null; }
};
const ecrireMemoire = (cle, valeur) => {
  try { window.localStorage.setItem(cle, valeur); } catch (e) { /* stockage indisponible */ }
};

export default function SuiviPatients() {
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const { enqueueSnackbar, closeSnackbar } = useSnackbar();
  const { user } = useCurrentUser();
  const { hasModule } = useModules();
  // Le dossier médical n'est ouvert que par ceux qui ont le module Patients :
  // un compte limité au suivi (commerciale) voit la liste, pas les dossiers.
  const peutOuvrirDossier = hasModule('patients');

  const [params, setParams] = useSearchParams();
  const ongletUrl = params.get('onglet');
  const onglet = ONGLETS.some((o) => o.value === ongletUrl) ? ongletUrl : 'aujourdhui';
  const [segment, setSegment] = useState(onglet === 'patients' ? 'all' : 'golden');
  const [vuePatients, setVuePatients] = useState('liste'); // liste | passages
  const [menuExport, setMenuExport] = useState(null);
  const [recherche, setRecherche] = useState('');
  const [rechercheDiff, setRechercheDiff] = useState('');
  const [page, setPage] = useState(1);
  const [tri, setTri] = useState('-last_visit');
  const [filtres, setFiltres] = useState(FILTRES_VIDES);
  const [brouillon, setBrouillon] = useState(FILTRES_VIDES);
  const [filtresOuverts, setFiltresOuverts] = useState(false);

  const [donnees, setDonnees] = useState(null);
  const [chargement, setChargement] = useState(false);
  const [export_, setExport] = useState(false);

  const [message, setMessage] = useState(null); // { patient, texte, motifId }
  const [relance, setRelance] = useState(null); // patient pour qui on note une relance
  const [reglages, setReglages] = useState(false);
  const [motifs, setMotifs] = useState([]);
  const estAdmin = ['admin', 'manager', 'owner'].includes(user?.role) || Boolean(user?.is_superuser);

  const nomCentre = user?.organization?.name || user?.organization_name || 'le centre';

  useEffect(() => { chargerMotifs().then(setMotifs).catch(() => {}); }, []);

  useEffect(() => {
    const t = setTimeout(() => { setRechercheDiff(recherche); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [recherche]);

  const parametres = useMemo(() => {
    const p = { segment, ordering: tri, page, page_size: TAILLE_PAGE };
    if (rechercheDiff) p.q = rechercheDiff;
    Object.entries(filtres).forEach(([cle, valeur]) => {
      if (valeur === '' || valeur === false || valeur === null) return;
      p[cle] = valeur === true ? 1 : valeur;
    });
    return p;
  }, [segment, tri, page, rechercheDiff, filtres]);

  const charger = useCallback(async () => {
    setChargement(true);
    try {
      setDonnees(await crmAPI.listPatients(parametres));
    } catch (e) {
      enqueueSnackbar(e.response?.data?.error || 'Impossible de charger les patients', { variant: 'error' });
    } finally {
      setChargement(false);
    }
  }, [parametres, enqueueSnackbar]);

  // La liste de patients n'est chargée que là où elle s'affiche.
  const vueListe = (onglet === 'aujourdhui' && segment !== 'qualite') || (onglet === 'patients' && vuePatients === 'liste');
  useEffect(() => { if (vueListe) charger(); }, [charger, vueListe]);
  // Les compteurs des listes servent aussi quand on regarde le bilan des fiches.
  useEffect(() => {
    if (!donnees && onglet === 'aujourdhui' && segment === 'qualite') {
      crmAPI.listPatients({ segment: 'all', page_size: 1 }).then(setDonnees).catch(() => {});
    }
  }, [donnees, onglet, segment]);

  // Un passage vient d'être enregistré (bouton flottant) : la pastille « dernier
  // passage » des lignes doit se mettre à jour sans recharger la page.
  useEffect(() => {
    const recharger = () => { if (vueListe) charger(); };
    window.addEventListener('crm-passage-created', recharger);
    window.addEventListener('crm-relance-saved', recharger);
    return () => {
      window.removeEventListener('crm-passage-created', recharger);
      window.removeEventListener('crm-relance-saved', recharger);
    };
  }, [charger, vueListe]);

  const changerOnglet = (_, valeur) => {
    setParams(valeur === 'aujourdhui' ? {} : { onglet: valeur }, { replace: true });
    setSegment(valeur === 'patients' ? 'all' : 'golden');
    setPage(1);
  };

  const choisirSegment = (code) => { setSegment(code); setPage(1); };

  const nbFiltres = Object.entries(filtres).filter(([, v]) => v !== '' && v !== false).length;

  const appliquerFiltres = () => { setFiltres(brouillon); setPage(1); setFiltresOuverts(false); };
  const reinitialiserFiltres = () => { setBrouillon(FILTRES_VIDES); setFiltres(FILTRES_VIDES); setPage(1); setFiltresOuverts(false); };

  const [toutExport, setToutExport] = useState(false);
  const toutTelecharger = async () => {
    setToutExport(true);
    try {
      const blob = await crmAPI.exportAll();
      const url = window.URL.createObjectURL(new Blob([blob]));
      const lien = document.createElement('a');
      lien.href = url;
      lien.download = `suivi-patients-complet-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(lien);
      lien.click();
      lien.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      enqueueSnackbar('Impossible de tout télécharger', { variant: 'error' });
    } finally {
      setToutExport(false);
    }
  };

  const exporter = async () => {
    setExport(true);
    try {
      const { page: _p, page_size: _s, ...sansPagination } = parametres;
      const blob = await crmAPI.exportPatients(sansPagination);
      const url = window.URL.createObjectURL(new Blob([blob]));
      const lien = document.createElement('a');
      lien.href = url;
      lien.download = 'suivi-patients.xlsx';
      document.body.appendChild(lien);
      lien.click();
      lien.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      enqueueSnackbar("Impossible d'exporter la liste", { variant: 'error' });
    } finally {
      setExport(false);
    }
  };

  // ── Message WhatsApp : modèle selon le segment, modifiable, mémorisé ──────
  const ouvrirMessage = (patient) => {
    const cle = `crm-modele-${segment}`;
    const motifDefaut = motifs.find((m) => m.label === MOTIF_PAR_SEGMENT[segment]);
    const base = lireMemoire(cle) || MODELES_MESSAGE[segment] || (motifDefaut && motifDefaut.template) || MODELES_MESSAGE.defaut;
    setMessage({ patient, cle, texte: base, motifId: motifDefaut ? motifDefaut.id : '' });
  };

  const texteFinal = (m) => m.texte
    .split('{nom}').join(titre(m.patient.name))
    .split('{centre}').join(nomCentre);

  const envoyerWhatsApp = async () => {
    ecrireMemoire(message.cle, message.texte);
    const texteEnvoye = texteFinal(message);
    window.open(`${message.patient.whatsapp_url}?text=${encodeURIComponent(texteEnvoye)}`, '_blank');
    const { patient, motifId } = message;
    setMessage(null);
    // On note la relance d'office : c'est elle qui permettra de savoir s'il est venu ensuite.
    try {
      const cree = await crmAPI.createContact({
        patient_id: patient.id, channel: 'whatsapp', reason_id: motifId || null, outcome: 'sent',
        message: texteEnvoye,
      });
      charger();
      enqueueSnackbar('Relance notée', {
        variant: 'success', autoHideDuration: 10000,
        action: (key) => (
          <>
            <Button color="inherit" size="small" onClick={async () => {
              closeSnackbar(key);
              try { await crmAPI.updateContact(cree.id, { outcome: 'agreed' }); charger(); } catch (e) { /* sans gravité */ }
            }}>
              Il est d'accord
            </Button>
            <Button color="inherit" size="small" onClick={() => closeSnackbar(key)}>OK</Button>
          </>
        ),
      });
    } catch (e) {
      enqueueSnackbar("Le message est parti, mais la relance n'a pas pu être notée", { variant: 'warning' });
    }
  };

  // ── Éléments d'affichage ──────────────────────────────────────────────────
  const tailleBouton = { width: { xs: 40, md: 32 }, height: { xs: 40, md: 32 } };
  const boutonsContact = (p) => (
    <Stack direction="row" spacing={0.25} alignItems="center">
      {p.whatsapp_url ? (
        <Tooltip title="Écrire sur WhatsApp">
          <IconButton onClick={() => ouvrirMessage(p)} sx={{ color: '#25D366', ...tailleBouton }} aria-label="WhatsApp">
            <WhatsAppIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      ) : null}
      <Tooltip title="Noter une relance (appel, message…)">
        <IconButton onClick={() => setRelance(p)} aria-label="Noter une relance" sx={tailleBouton}>
          <RelanceIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      {p.phone ? (
        <Tooltip title={p.phone}>
          <IconButton component="a" href={`tel:${p.phone.split('/')[0].trim()}`} aria-label="Appeler" sx={tailleBouton}>
            <PhoneIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      ) : (
        <Typography variant="caption" color="text.secondary">Pas de numéro</Typography>
      )}
    </Stack>
  );

  const services = (p) => {
    const liste = (p.services || []).map((s) => s.label.replace('Pharmacie / médicaments', 'Pharmacie').replace('Consultation médicale', 'Consultation').replace('Imagerie médicale', 'Imagerie'));
    if (!liste.length) return <Typography variant="caption" color="text.secondary">—</Typography>;
    return (
      <Typography variant="caption" color="text.secondary">
        {liste.slice(0, 3).join(', ')}{liste.length > 3 ? ` +${liste.length - 3}` : ''}
      </Typography>
    );
  };

  const derniereVisite = (p) => (
    <Typography
      variant="body2"
      sx={{ color: p.days_since_last_visit >= 60 ? 'warning.dark' : 'text.primary', fontWeight: p.days_since_last_visit >= 60 ? 600 : 400, whiteSpace: 'nowrap' }}
    >
      {depuis(p.days_since_last_visit)}
    </Typography>
  );

  // Une ligne d'état, en texte : dernière relance, anniversaire, passage. Pas de pastilles colorées.
  const etat = (p) => {
    const lignes = [];
    if (p.do_not_contact) lignes.push({ cle: 'stop', texte: 'Ne plus relancer', couleur: 'error.main' });
    if (p.last_contact) {
      const c = p.last_contact;
      const prevu = p.follow_up_date && ['callback', 'agreed'].includes(c.outcome)
        ? ` (${c.outcome === 'callback' ? 'rappeler' : 'prévu'} le ${jourCourt(p.follow_up_date)})` : '';
      lignes.push({
        cle: 'relance',
        texte: `Relancé ${ilYa(c.days)} · ${c.channel}${c.reason ? ` · ${c.reason}` : ''} · ${c.outcome_label.toLowerCase()}${prevu}`,
        statut: TEXTE_ETAT[c.status],
        couleurStatut: c.status === 'came' ? 'success.main' : c.status === 'missed' ? 'warning.dark' : 'text.secondary',
        clic: () => setRelance(p),
      });
    }
    const anniv = (p.birthday_in != null && p.birthday_in <= 7) || (p.birthday_since != null && p.birthday_since >= 1 && p.birthday_since <= 7);
    if (p.birthday_wished) {
      lignes.push({ cle: 'voeux', texte: `Vœux envoyés ${ilYa(Math.floor((Date.now() - new Date(p.birthday_wished.at)) / 86400000))}${p.birthday_wished.by ? ` par ${p.birthday_wished.by}` : ''}` });
    } else if (anniv) {
      lignes.push({ cle: 'voeux', texte: `Anniversaire${anniversaireProche(p.birthday_in, p.birthday_since).replace(' · anniversaire', '')} · vœux pas encore envoyés`, couleur: 'primary.main' });
    }
    if (p.last_passage) {
      lignes.push({ cle: 'passage', texte: `Passé au comptoir ${p.last_passage.days < 1 ? "aujourd'hui" : `il y a ${p.last_passage.days} j`} · ${p.last_passage.reason}` });
    }
    if (!lignes.length) return null;
    return (
      <Box mt={0.25}>
        {lignes.map((l) => (
          <Typography
            key={l.cle} variant="caption" display="block" onClick={l.clic}
            sx={{ color: l.couleur || 'text.secondary', cursor: l.clic ? 'pointer' : 'default', lineHeight: 1.5 }}
          >
            {l.texte}
            {l.statut && <Box component="span" sx={{ color: l.couleurStatut, fontWeight: 600 }}> · {l.statut}</Box>}
          </Typography>
        ))}
      </Box>
    );
  };

  const identite = (p) => (
    <Box sx={{ minWidth: 0 }}>
      <Box display="flex" alignItems="center" gap={0.75} flexWrap="wrap">
        <Typography
          variant="body2" fontWeight={600}
          sx={{ cursor: peutOuvrirDossier ? 'pointer' : 'default', '&:hover': peutOuvrirDossier ? { color: 'primary.main' } : undefined }}
          onClick={peutOuvrirDossier ? () => navigate(`/healthcare/patients/${p.id}`) : undefined}
        >
          {titre(p.name)}
        </Typography>
        {p.tags && p.tags.length > 0 && <Etiquettes tags={p.tags} max={2} />}
      </Box>
      <Typography variant="caption" color="text.secondary" display="block">
        {[p.age != null ? `${p.age} ans` : null, p.gender === 'F' ? 'Femme' : p.gender === 'M' ? 'Homme' : null,
          p.quartier || (p.address ? p.address.split('\n')[0].slice(0, 28) : null),
          p.phone ? telephoneLisible(p.phone) : null,
          p.phone_shared > 1 ? `numéro partagé ×${p.phone_shared}` : null,
          p.date_of_birth ? `né(e) le ${dateNaissance(p.date_of_birth)}` : null].filter(Boolean).join(' · ')}
      </Typography>
      {etat(p)}
    </Box>
  );

  const carte = (p) => (
    <Card key={p.id} variant="outlined" sx={{ mb: 1 }}>
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.25 } }}>
        <Box display="flex" justifyContent="space-between" alignItems="flex-start" gap={1}>
          {identite(p)}
          <Box textAlign="right" flexShrink={0}>
            {derniereVisite(p)}
            <Typography variant="caption" color="text.secondary">
              {p.visits} visite{p.visits > 1 ? 's' : ''}
              {donnees?.can_see_amounts && p.paid_total != null ? ` · ${fmt(p.paid_total)}` : ''}
            </Typography>
          </Box>
        </Box>
        <Box display="flex" justifyContent="space-between" alignItems="center" mt={0.75} gap={1}>
          {services(p)}
          {boutonsContact(p)}
        </Box>
      </CardContent>
    </Card>
  );

  const entete = { fontSize: '0.75rem', fontWeight: 600, color: 'text.secondary', whiteSpace: 'nowrap' };
  const tableau = (
    <TableContainer component={Paper} variant="outlined">
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell sx={entete}>Patient</TableCell>
            <TableCell sx={entete}>Dernière visite</TableCell>
            <TableCell sx={entete} align="right">Visites</TableCell>
            <TableCell sx={entete}>Services utilisés</TableCell>
            {donnees?.can_see_amounts && <TableCell sx={entete} align="right">Total payé</TableCell>}
            <TableCell sx={entete} align="right">Contacter</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {(donnees?.results || []).map((p) => (
            <TableRow key={p.id} hover sx={{ verticalAlign: 'top' }}>
              <TableCell sx={{ py: 1 }}>{identite(p)}</TableCell>
              <TableCell sx={{ py: 1 }}>{derniereVisite(p)}</TableCell>
              <TableCell sx={{ py: 1 }} align="right">{p.visits}</TableCell>
              <TableCell sx={{ py: 1, maxWidth: 220 }}>{services(p)}</TableCell>
              {donnees?.can_see_amounts && <TableCell sx={{ py: 1, whiteSpace: 'nowrap' }} align="right">{fmt(p.paid_total)}</TableCell>}
              <TableCell sx={{ py: 0.5 }} align="right"><Box display="flex" justifyContent="flex-end">{boutonsContact(p)}</Box></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );

  const comptes = useMemo(() => {
    const m = {};
    (donnees?.segments || []).forEach((s) => { m[s.code] = s; });
    return m;
  }, [donnees]);

  const nbPages = donnees ? Math.max(Math.ceil(donnees.count / TAILLE_PAGE), 1) : 1;
  const famille = FAMILLES.find((f) => f.code === FAMILLE_DE[segment]) || FAMILLES[0];
  const infoOnglet = ONGLETS.find((o) => o.value === onglet);
  const libelleSegment = (code) => (code === 'qualite' ? 'Bilan des fiches' : (comptes[code]?.label || ''));

  // Puces d'une liste : libellé + nombre ; elles passent à la ligne au lieu de défiler.
  const puces = (codes) => (
    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 1.5 }}>
      {codes.map((code) => {
        const s = comptes[code];
        const actif = segment === code;
        const libelle = code === 'qualite' ? 'Bilan des fiches' : s ? s.label : '…';
        return (
          <Chip
            key={code} clickable size="small"
            color={actif ? 'primary' : 'default'} variant={actif ? 'filled' : 'outlined'}
            onClick={() => choisirSegment(code)}
            label={s ? `${libelle} · ${s.count}` : libelle}
            sx={{ fontWeight: actif ? 600 : 400, opacity: s && s.count === 0 && !actif ? 0.6 : 1 }}
          />
        );
      })}
    </Box>
  );

  const barreRecherche = (
    <Box display="flex" gap={1} mb={1.5} flexWrap="wrap" alignItems="center">
      <TextField
        size="small" placeholder="Nom, téléphone ou numéro patient" value={recherche}
        onChange={(e) => setRecherche(e.target.value)}
        InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
        sx={{ flex: 1, minWidth: 220 }}
      />
      <TextField
        select size="small" value={tri} onChange={(e) => { setTri(e.target.value); setPage(1); }}
        sx={{ minWidth: 200, flex: { xs: 1, sm: 'none' } }} label="Trier par"
      >
        {[...TRIS, ...(donnees?.can_see_amounts ? [{ value: '-paid_total', label: "Plus gros dépensiers d'abord" }] : [])]
          .map((t) => <MenuItem key={t.value} value={t.value}>{t.label}</MenuItem>)}
      </TextField>
      <Badge color="primary" badgeContent={nbFiltres} invisible={!nbFiltres}>
        <Button variant="outlined" startIcon={<FilterIcon />}
          onClick={() => { setBrouillon(filtres); setFiltresOuverts(true); }}>
          Filtres
        </Button>
      </Badge>
    </Box>
  );

  const resultats = (
    chargement && !donnees ? (
      <Box display="flex" justifyContent="center" p={6}><CircularProgress size={28} /></Box>
    ) : donnees && donnees.results.length === 0 ? (
      <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
        <Mascot pose={rechercheDiff || nbFiltres ? 'thinking' : 'thumbup'} size={72} sx={{ display: 'block', mx: 'auto' }} />
        <Typography fontWeight={600} mt={1}>
          {rechercheDiff || nbFiltres ? 'Aucun patient ne correspond' : 'Personne dans cette liste pour l\'instant'}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {rechercheDiff || nbFiltres ? 'Modifiez la recherche ou retirez un filtre.' : 'Rien à faire ici aujourd\'hui : passez à une autre liste.'}
        </Typography>
      </Paper>
    ) : (
      <Box sx={{ opacity: chargement ? 0.6 : 1, transition: 'opacity .15s' }}>
        {donnees && (
          <Typography variant="caption" color="text.secondary" display="block" mb={0.75}>
            {donnees.count} patient{donnees.count > 1 ? 's' : ''}
          </Typography>
        )}
        {isMobile ? (donnees?.results || []).map(carte) : tableau}
        {nbPages > 1 && (
          <Box display="flex" justifyContent="center" mt={2}>
            <Pagination count={nbPages} page={page} onChange={(_, v) => setPage(v)} color="primary" shape="rounded" size="small" />
          </Box>
        )}
      </Box>
    )
  );

  const ongletAujourdhui = (
    <>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 1, mb: 2 }}>
        {CHIFFRES_DU_JOUR.map((c) => {
          const actif = segment === c.code;
          return (
            <Paper
              key={c.code} variant="outlined" onClick={() => choisirSegment(c.code)}
              sx={{
                p: 1.5, cursor: 'pointer', borderColor: actif ? 'primary.main' : 'divider',
                boxShadow: actif ? (t) => `inset 0 0 0 1px ${t.palette.primary.main}` : 'none',
                '&:hover': { borderColor: 'primary.main' },
              }}
            >
              <Typography variant="caption" color="text.secondary" display="block">{c.label}</Typography>
              <Typography variant="h5" fontWeight={700} lineHeight={1.2} color={actif ? 'primary.main' : 'text.primary'}>
                {comptes[c.code]?.count ?? '–'}
              </Typography>
              <Typography variant="caption" color="text.secondary">{c.aide}</Typography>
            </Paper>
          );
        })}
      </Box>

      <ToggleButtonGroup
        exclusive size="small" value={famille.code} color="primary"
        onChange={(_, v) => { if (v) choisirSegment(FAMILLES.find((f) => f.code === v).segments[0]); }}
        sx={{ mb: 1, flexWrap: 'wrap', '& .MuiToggleButton-root': { textTransform: 'none', px: 1.5, py: 0.5 } }}
      >
        {FAMILLES.map((f) => <ToggleButton key={f.code} value={f.code} aria-label={f.label}>{isMobile && f.court ? f.court : f.label}</ToggleButton>)}
      </ToggleButtonGroup>
      <Typography variant="body2" color="text.secondary" mb={1}>{famille.aide}</Typography>
      {puces(famille.segments)}

      {segment === 'qualite' ? (
        <QualitePanel peutOuvrirDossier={peutOuvrirDossier} onOuvrirPatient={(id) => navigate(`/healthcare/patients/${id}`)} />
      ) : (
        <>
          {barreRecherche}
          {resultats}
        </>
      )}
    </>
  );

  const ongletPatients = (
    <>
      <ToggleButtonGroup
        exclusive size="small" value={vuePatients} color="primary"
        onChange={(_, v) => { if (v) { setVuePatients(v); setPage(1); } }}
        sx={{ mb: 1.5, '& .MuiToggleButton-root': { textTransform: 'none', px: 1.5, py: 0.5 } }}
      >
        <ToggleButton value="liste">Liste des patients</ToggleButton>
        <ToggleButton value="passages">Passages au comptoir</ToggleButton>
      </ToggleButtonGroup>
      {vuePatients === 'passages' ? (
        <>
          <Typography variant="body2" color="text.secondary" mb={1.5}>
            Les personnes passées au centre, avec ou sans facture (bouton « Un patient est passé »), y compris celles reparties sans acheter.
          </Typography>
          <PassagesPanel
            peutOuvrirDossier={peutOuvrirDossier}
            onOuvrirPatient={(id) => navigate(`/healthcare/patients/${id}`)}
            estAdmin={estAdmin}
            monNom={`${user?.first_name || ''} ${user?.last_name || ''}`.trim() || user?.username || ''}
          />
        </>
      ) : (
        <>
          {puces(SEGMENTS_PATIENTS)}
          {barreRecherche}
          {resultats}
        </>
      )}
    </>
  );

  const peutExporter = Boolean(donnees?.can_export);
  const fermerMenu = () => setMenuExport(null);

  return (
    <Box sx={{ p: { xs: 1.5, sm: 3 }, maxWidth: 1400, mx: 'auto' }}>
      {/* En-tête : titre, une phrase d'explication, deux actions */}
      <Box display="flex" alignItems="flex-start" justifyContent="space-between" mb={1} gap={1} flexWrap="wrap">
        <Box>
          <Typography variant="h5" fontWeight={700} sx={{ fontSize: { xs: '1.25rem', sm: '1.5rem' } }}>Suivi patients</Typography>
          <Typography variant="body2" color="text.secondary">
            Faites revenir vos patients : relances, rappels de vaccins, campagnes et résultats.
          </Typography>
        </Box>
        <Box display="flex" gap={1} alignItems="center">
          <Button
            variant="outlined" startIcon={<DownloadIcon />} endIcon={<FlecheIcon />}
            onClick={(e) => setMenuExport(e.currentTarget)}
          >
            Exporter
          </Button>
          {estAdmin && (
            <Tooltip title="Réglages : motifs de relance et provenances">
              <IconButton onClick={() => setReglages(true)} aria-label="Réglages" sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}>
                <SettingsIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      </Box>

      <Menu anchorEl={menuExport} open={Boolean(menuExport)} onClose={fermerMenu} keepMounted
        PaperProps={{ sx: { maxWidth: 340, '& .MuiListItemText-secondary': { whiteSpace: 'normal', fontSize: '0.75rem' } } }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <MenuItem disabled={!peutExporter || !vueListe || export_} onClick={() => { fermerMenu(); exporter(); }}>
          <ListItemIcon>{export_ ? <CircularProgress size={16} /> : <DownloadIcon fontSize="small" />}</ListItemIcon>
          <ListItemText primary="Cette liste (Excel)" secondary={vueListe ? libelleSegment(segment) : 'Ouvrez une liste de patients'} />
        </MenuItem>
        <MenuItem disabled={!peutExporter || toutExport} onClick={() => { fermerMenu(); toutTelecharger(); }}>
          <ListItemIcon>{toutExport ? <CircularProgress size={16} /> : <ToutIcon fontSize="small" />}</ListItemIcon>
          <ListItemText primary="Tout le suivi (Excel complet)" secondary="Patients, relances, passages, campagnes, statistiques" />
        </MenuItem>
        <MonthlyReportButton
          renderTrigger={(ouvrir) => [
            <Divider key="d" />,
            <MenuItem key="r" onClick={() => { fermerMenu(); ouvrir(); }}>
              <ListItemIcon><RapportIcon fontSize="small" /></ListItemIcon>
              <ListItemText primary="Rapport patients financiers…" secondary="Par période, envoi mensuel par e-mail" />
            </MenuItem>,
          ]}
        />
      </Menu>

      <Tabs
        value={onglet} onChange={changerOnglet} variant="scrollable" scrollButtons={false}
        sx={{ borderBottom: 1, borderColor: 'divider', mb: 1, minHeight: 40, '& .MuiTab-root': { minHeight: 40, textTransform: 'none', fontWeight: 600, px: { xs: 1.25, sm: 2 } } }}
      >
        {ONGLETS.map((o) => <Tab key={o.value} value={o.value} label={o.label} />)}
      </Tabs>
      <Typography variant="body2" color="text.secondary" mb={2}>{infoOnglet.aide}</Typography>

      {onglet === 'aujourdhui' && ongletAujourdhui}
      {onglet === 'patients' && ongletPatients}
      {onglet === 'relances' && (
        <Stack spacing={3}>
          <CampagnesPanel estAdmin={estAdmin} />
          <Box>
            <Typography variant="subtitle1" fontWeight={700}>Résultats des relances</Typography>
            <Typography variant="body2" color="text.secondary" mb={1.5}>
              Combien de patients relancés sont revenus, selon le motif, le moyen de contact et la personne.
            </Typography>
            <StatsPanel sections={['relances']} peutVoirMontants={estAdmin || Boolean(donnees?.can_see_amounts)} />
          </Box>
        </Stack>
      )}
      {onglet === 'stats' && (
        <StatsPanel peutVoirMontants={estAdmin || Boolean(donnees?.can_see_amounts)} />
      )}

      {/* Filtres avancés */}
      <Dialog open={filtresOuverts} onClose={() => setFiltresOuverts(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Filtres</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <Box>
              <Typography variant="caption" color="text.secondary">Sexe</Typography>
              <ToggleButtonGroup
                exclusive fullWidth size="small" value={brouillon.gender}
                onChange={(_, v) => setBrouillon({ ...brouillon, gender: v || '' })}
              >
                <ToggleButton value="F">Femmes</ToggleButton>
                <ToggleButton value="M">Hommes</ToggleButton>
              </ToggleButtonGroup>
            </Box>
            <Box display="flex" gap={1}>
              <TextField label="Âge min." type="number" size="small" fullWidth value={brouillon.age_min}
                onChange={(e) => setBrouillon({ ...brouillon, age_min: e.target.value })} inputProps={{ min: 0 }} />
              <TextField label="Âge max." type="number" size="small" fullWidth value={brouillon.age_max}
                onChange={(e) => setBrouillon({ ...brouillon, age_max: e.target.value })} inputProps={{ min: 0 }} />
            </Box>
            <TextField label="Au moins … visites" type="number" size="small" value={brouillon.min_visits}
              onChange={(e) => setBrouillon({ ...brouillon, min_visits: e.target.value })} inputProps={{ min: 0 }} />
            <TextField label="Pas venus depuis … jours" type="number" size="small" value={brouillon.inactive_days}
              onChange={(e) => setBrouillon({ ...brouillon, inactive_days: e.target.value })} inputProps={{ min: 1 }} />
            <TextField label="Quartier ou adresse contient" size="small" value={brouillon.quartier}
              onChange={(e) => setBrouillon({ ...brouillon, quartier: e.target.value })} />
            <TextField select label="A déjà utilisé le service" size="small" value={brouillon.service}
              onChange={(e) => setBrouillon({ ...brouillon, service: e.target.value })}>
              <MenuItem value="">Tous</MenuItem>
              {(donnees?.service_choices || []).map((s) => <MenuItem key={s.value} value={s.value}>{s.label}</MenuItem>)}
            </TextField>
            <FormControlLabel
              control={<Switch checked={brouillon.privilege_card} onChange={(e) => setBrouillon({ ...brouillon, privilege_card: e.target.checked })} />}
              label="Titulaires d'une carte privilège"
            />
            <FormControlLabel
              control={<Switch checked={brouillon.include_external} onChange={(e) => setBrouillon({ ...brouillon, include_external: e.target.checked })} />}
              label="Inclure les patients de laboratoires partenaires"
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={reinitialiserFiltres}>Tout effacer</Button>
          <Button variant="contained" onClick={appliquerFiltres}>Appliquer</Button>
        </DialogActions>
      </Dialog>

      {/* Message WhatsApp */}
      <Dialog open={Boolean(message)} onClose={() => setMessage(null)} maxWidth="sm" fullWidth>
        <DialogTitle>
          Message pour {message ? titre(message.patient.name) : ''}
        </DialogTitle>
        <DialogContent dividers>
          {/* Déjà envoyé ? Signalé à chaque ouverture, pour ne pas écrire deux fois la même chose. */}
          {message?.patient?.birthday_wished && message.cle.includes('birthday') && (
            <Alert severity="warning" sx={{ mb: 1.5 }}>
              Vœux d'anniversaire déjà envoyés le {new Date(message.patient.birthday_wished.at).toLocaleDateString('fr-FR')}
              {message.patient.birthday_wished.by ? ` par ${message.patient.birthday_wished.by}` : ''}.
            </Alert>
          )}
          {message?.patient?.recent_messages?.length > 0 && (
            <Alert severity="info" sx={{ mb: 1.5 }}>
              <Typography variant="body2" fontWeight={700} mb={0.5}>Déjà envoyé à ce patient :</Typography>
              {message.patient.recent_messages.map((m, i) => (
                <Box key={i} sx={{ mb: 0.75 }}>
                  <Typography variant="body2">
                    {new Date(m.at).toLocaleDateString('fr-FR')} ({ilYa(m.days)}) · {m.channel}
                    {m.reason ? ` · ${m.reason}` : ''}{m.by ? ` · par ${m.by}` : ''} · {m.outcome_label.toLowerCase()}
                  </Typography>
                  {m.message && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontStyle: 'italic' }}>
                      « {m.message.length > 140 ? `${m.message.slice(0, 140)}…` : m.message} »
                    </Typography>
                  )}
                </Box>
              ))}
            </Alert>
          )}
          <TextField
            multiline minRows={4} fullWidth autoFocus value={message?.texte || ''}
            onChange={(e) => setMessage({ ...message, texte: e.target.value })}
            helperText="{nom} et {centre} sont remplacés à l'envoi. Votre modification est retenue pour cette liste."
          />
          {message && motifs.length > 0 && (
            <Box mt={2}>
              <Typography variant="caption" color="text.secondary">
                Pour quoi ? <span style={{ opacity: 0.7 }}>(la relance sera notée avec ce motif)</span>
              </Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 0.5 }}>
                {motifs.map((m) => {
                  const actif = message.motifId === m.id;
                  return (
                    <Chip key={m.id} clickable size="small" label={m.label}
                      onClick={() => setMessage({ ...message, motifId: actif ? '' : m.id, texte: !actif && m.template ? m.template : message.texte })}
                      color={actif ? 'primary' : 'default'} variant={actif ? 'filled' : 'outlined'} />
                  );
                })}
              </Box>
            </Box>
          )}
          {message && (
            <Paper variant="outlined" sx={{ p: 1.5, mt: 2, bgcolor: 'action.hover' }}>
              <Typography variant="caption" color="text.secondary">Aperçu</Typography>
              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{texteFinal(message)}</Typography>
            </Paper>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setMessage(null)}>Annuler</Button>
          <Button variant="contained" color="success" startIcon={<WhatsAppIcon />} onClick={envoyerWhatsApp}>
            Ouvrir WhatsApp
          </Button>
        </DialogActions>
      </Dialog>

      <RelanceDialog
        open={Boolean(relance)} patient={relance} estAdmin={estAdmin}
        onClose={() => setRelance(null)} onSaved={() => charger()}
      />
      <ReglagesDialog open={reglages} onClose={() => setReglages(false)} />
    </Box>
  );
}
