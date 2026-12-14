import React, { useState, useEffect, useCallback } from 'react';
import {
    Box, Typography, Card, CardContent, Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, Paper, Chip, Button, Dialog, DialogTitle, DialogContent,
    DialogActions, TextField, Grid, Alert, Avatar, FormControlLabel, Switch,
    Autocomplete, CircularProgress, LinearProgress, Stack, Tooltip, IconButton,
    RadioGroup, Radio, MenuItem, Divider, alpha,
} from '@mui/material';
import {
    Science as ScienceIcon,
    Warning as WarningIcon,
    CheckCircle as OkIcon,
    Error as ExpiredIcon,
    Add as AddIcon,
    Refresh as RefreshIcon,
    LockOpen as OpenIcon,
    Opacity as OpacityIcon,
    Schedule as ScheduleIcon,
    Inventory as InventoryIcon,
    Print as PrintIcon,
    DoNotDisturbOn as CloseLotIcon,
    Link as LinkIcon,
    FactCheck as QcIcon,
    People as PatientsIcon,
    EditCalendar as PeremptionIcon,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { useNavigate } from 'react-router-dom';
import batchAPI from '../../../services/batchAPI';
import { productsAPI } from '../../../services/api';
import OpenBatchDialog, { imprimerEtiquetteOuverture } from '../../../components/stock/OpenBatchDialog';
import useCurrentUser from '../../../hooks/useCurrentUser';

// Regle du centre : un reactif est un produit dont la categorie contient
// « laboratoire » ou « reactif ».
const CATEGORIE_REACTIF = /labo|r[eé]actif/i;

const TYPES_CONTROLE = [
    { value: 'control_serum', label: 'Sérum de contrôle' },
    { value: 'positive', label: 'Témoin positif' },
    { value: 'negative', label: 'Témoin négatif' },
    { value: 'duplicate', label: 'Double lecture / répétabilité' },
    { value: 'other', label: 'Autre' },
];

// Etat du controle qualite d'un lot : tant qu'aucun controle n'est enregistre,
// le lot est « en attente » — il sert peut-etre deja sur des patients.
const ETAT_CQ = {
    conform: { label: 'CQ conforme', color: 'success' },
    non_conform: { label: 'CQ non conforme', color: 'error' },
    pending: { label: 'CQ en attente', color: 'warning' },
};

const aujourdhuiISO = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// parDefaut : 'un' = seul le flacon concerné sort (1), 'tout' = tout le reste du lot.
const MOTIFS_CLOTURE = [
    { value: 'depleted', label: 'Flacon terminé', parDefaut: 'un', aide: 'Le flacon a été entièrement utilisé. Le reste du lot reste en stock, non ouvert.' },
    { value: 'opened_expired', label: 'Périmé après ouverture', parDefaut: 'un', aide: 'Le flacon ouvert a dépassé sa durée de vie après ouverture. Seul ce flacon sort du stock (perte tracée « après ouverture ») ; le reste du lot reste bon.' },
    { value: 'expired', label: 'Lot périmé (date du fabricant)', parDefaut: 'tout', aide: 'La date imprimée sur le lot est dépassée : tout le reste du lot sort du stock (perte tracée « date du lot »).' },
    { value: 'contaminated', label: 'Contaminé / altéré', parDefaut: 'un', aide: 'Perte tracée.' },
    { value: 'qc_failed', label: 'Contrôle qualité non conforme', parDefaut: 'tout', aide: 'Concerne tout le lot : perte tracée.' },
    { value: 'other', label: 'Autre', parDefaut: 'un', aide: 'Précisez la raison dans la note.' },
];

const ETATS = [
    { value: 'opened', label: 'Ouverts' },
    { value: 'sealed', label: 'Non ouverts' },
    { value: 'all', label: 'Tous' },
];

const StatCard = ({ title, value, icon, color }) => (
    <Card sx={{ height: '100%', borderRadius: 1.5, border: `1px solid ${alpha(color, 0.15)}`, background: alpha(color, 0.03) }}>
        <CardContent sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', py: 2.5, px: 3 }}>
            <Box>
                <Typography color="text.secondary" variant="subtitle2" gutterBottom fontWeight={500}>{title}</Typography>
                <Typography variant="h3" fontWeight="bold" sx={{ color }}>{value ?? 0}</Typography>
            </Box>
            <Avatar sx={{ bgcolor: color, width: 56, height: 56 }}>{icon}</Avatar>
        </CardContent>
    </Card>
);

const getDaysProgress = (days, isExpired) => {
    if (isExpired || (days !== null && days !== undefined && days <= 0)) return { percent: 100, color: 'error', label: 'PÉRIMÉ' };
    if (days === null || days === undefined) return { percent: 0, color: 'primary', label: '-' };
    if (days <= 3) return { percent: (1 - days / 14) * 100, color: 'error', label: `${days}j` };
    if (days <= 7) return { percent: (1 - days / 14) * 100, color: 'warning', label: `${days}j` };
    if (days <= 14) return { percent: (1 - days / 30) * 100, color: 'info', label: `${days}j` };
    return { percent: (1 - Math.min(days, 60) / 60) * 100, color: 'success', label: `${days}j` };
};

const formatDate = (s) => (s ? new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '-');

// Page principale = aperçu (quelques lignes par tableau) ; « Voir tout » ouvre une page dédiée.
const APERCU = 5;
const BASE = '/healthcare/laboratory/opened-reagents';
const TITRES = {
    apercu: ['Réactifs & Lots', "Ouverture, date limite d'utilisation et clôture des réactifs de laboratoire"],
    lots: ['Réactifs — tous les lots', 'Ouverts, non ouverts : filtrez et recherchez'],
    sorties: ['Sorties pour péremption', 'Ce qui est sorti du stock par péremption normale (date du lot) ou après ouverture'],
};

const OpenedReagents = ({ vue = 'apercu' }) => {
    const { enqueueSnackbar } = useSnackbar();
    const navigate = useNavigate();
    // Ouvrir et cloturer : tout le monde. Rattacher un reactif : administrateurs.
    const { isAdmin } = useCurrentUser();
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState({
        batches: [], total: 0, opened_count: 0, expired_count: 0, expiring_soon_count: 0,
        low_tests_count: 0, untracked: [],
    });
    // Filtre de la liste : ouverts / non ouverts / tous, et recherche par nom ou lot.
    const [etat, setEtat] = useState('opened');
    const showAll = etat !== 'opened';
    const [recherche, setRecherche] = useState('');
    // Sorties par péremption : toutes / date du lot / après ouverture.
    const [typeSortie, setTypeSortie] = useState('all');

    // Liste des reactifs (chargee une fois : ouverture et rattachement)
    const [reactifs, setReactifs] = useState(null);

    // Choix du lot a ouvrir
    const [choixOuvert, setChoixOuvert] = useState(false);
    const [produitChoisi, setProduitChoisi] = useState(null);
    const [lotsDisponibles, setLotsDisponibles] = useState([]);
    const [chargementLots, setChargementLots] = useState(false);
    const [aOuvrir, setAOuvrir] = useState(null); // { batch, product }

    // Cloture
    const [aCloturer, setACloturer] = useState(null);
    const [motif, setMotif] = useState('depleted');
    const [quantiteSortie, setQuantiteSortie] = useState('1');
    const [noteCloture, setNoteCloture] = useState('');
    const [cloture, setCloture] = useState(false);

    // Examens sans reactif
    const [examens, setExamens] = useState([]);
    const [chargementExamens, setChargementExamens] = useState(true);
    const [aRattacher, setARattacher] = useState(null);
    const [reactifLie, setReactifLie] = useState(null);
    const [quantiteParTest, setQuantiteParTest] = useState('1');
    const [rattachement, setRattachement] = useState(false);

    // Controle qualite
    const [aControler, setAControler] = useState(null);
    const [historiqueCQ, setHistoriqueCQ] = useState([]);
    const [cq, setCq] = useState({ performed_on: '', result: 'conform', control_type: 'control_serum', values: '', notes: '' });
    const [envoiCQ, setEnvoiCQ] = useState(false);

    // Patients testes avec un lot
    // Correction de la peremption imprimee d'un lot
    const [aDater, setADater] = useState(null);
    const [nouvellePeremption, setNouvellePeremption] = useState('');
    const [envoiPeremption, setEnvoiPeremption] = useState(false);

    const [lotPatients, setLotPatients] = useState(null);
    const [donneesPatients, setDonneesPatients] = useState(null);
    const [chargementPatients, setChargementPatients] = useState(false);

    const fetchData = useCallback(async () => {
        setLoading(true);
        try {
            setData(await batchAPI.getOpenedReagents(etat));
        } catch (error) {
            enqueueSnackbar('Erreur lors du chargement', { variant: 'error' });
        } finally {
            setLoading(false);
        }
    }, [etat, enqueueSnackbar]);

    const fetchExamens = useCallback(async () => {
        setChargementExamens(true);
        try {
            const res = await batchAPI.getTestsWithoutReagents(30);
            setExamens(res.tests || []);
        } catch (error) {
            setExamens([]);
        } finally {
            setChargementExamens(false);
        }
    }, []);

    useEffect(() => { fetchData(); }, [fetchData]);
    useEffect(() => { fetchExamens(); }, [fetchExamens]);

    const chargerReactifs = async () => {
        if (reactifs) return reactifs;
        try {
            const res = await productsAPI.list({ product_type: 'physical', page_size: 1000 });
            const liste = (res.data?.results || res.data || [])
                .filter((p) => CATEGORIE_REACTIF.test(p.category?.name || ''));
            setReactifs(liste);
            return liste;
        } catch (error) {
            enqueueSnackbar('Erreur lors du chargement des réactifs', { variant: 'error' });
            setReactifs([]);
            return [];
        }
    };

    // ── Ouverture ────────────────────────────────────────────────────────────
    const ouvrirChoix = async () => {
        setProduitChoisi(null);
        setLotsDisponibles([]);
        setChoixOuvert(true);
        await chargerReactifs();
    };

    const choisirProduit = async (produit) => {
        setProduitChoisi(produit);
        setLotsDisponibles([]);
        if (!produit) return;
        setChargementLots(true);
        try {
            const lots = await batchAPI.getProductBatches(produit.id);
            setLotsDisponibles((Array.isArray(lots) ? lots : lots.results || [])
                .filter((b) => b.status === 'available' && b.quantity_remaining > 0));
        } catch (error) {
            enqueueSnackbar('Erreur lors du chargement des lots', { variant: 'error' });
        } finally {
            setChargementLots(false);
        }
    };

    const choisirLot = (lot) => {
        setAOuvrir({ batch: lot, product: produitChoisi });
        setChoixOuvert(false);
    };

    const ouvrirDepuisLigne = (ligne) => {
        setAOuvrir({
            batch: {
                id: ligne.id,
                batch_number: ligne.batch_number,
                expiry_date: ligne.expiry_date,
                shelf_life_after_opening_days: ligne.shelf_life_after_opening_days,
                product_name: ligne.product_name,
            },
            product: {
                name: ligne.product_name,
                default_shelf_life_after_opening: ligne.default_shelf_life,
                storage_conditions: ligne.storage_conditions,
                tests_per_unit: ligne.tests_per_unit,
            },
        });
    };

    // ── Cloture ──────────────────────────────────────────────────────────────
    const demanderCloture = (ligne) => {
        setACloturer(ligne);
        // Flacon périmé : après ouverture si la date du lot n'est pas atteinte, sinon lot périmé.
        const lotPerime = ligne.expiry_date && new Date(ligne.expiry_date) < new Date(new Date().toDateString());
        const m = ligne.is_expired ? (lotPerime ? 'expired' : 'opened_expired') : 'depleted';
        choisirMotif(m, ligne);
        setNoteCloture('');
    };

    const choisirMotif = (m, ligne = aCloturer) => {
        setMotif(m);
        const def = MOTIFS_CLOTURE.find((x) => x.value === m);
        const reste = ligne?.quantity_remaining || 0;
        setQuantiteSortie(String(def?.parDefaut === 'tout' ? reste : Math.min(1, reste) || 1));
    };

    const confirmerCloture = async () => {
        const q = parseInt(quantiteSortie, 10);
        const reste = aCloturer.quantity_remaining || 0;
        if (reste > 0 && (!q || q < 1 || q > reste)) {
            enqueueSnackbar(`Quantité entre 1 et ${reste}`, { variant: 'warning' });
            return;
        }
        setCloture(true);
        try {
            await batchAPI.closeBatch(aCloturer.id, { reason: motif, notes: noteCloture, quantity: q || undefined });
            enqueueSnackbar(
                q && q < reste
                    ? `${q} unité(s) sortie(s) du lot ${aCloturer.batch_number} — le reste du lot reste en stock`
                    : `Lot ${aCloturer.batch_number} clôturé`,
                { variant: 'success' },
            );
            setACloturer(null);
            fetchData();
        } catch (e) {
            enqueueSnackbar(e.response?.data?.error || 'Échec de la clôture', { variant: 'error' });
        } finally {
            setCloture(false);
        }
    };

    // ── Rattachement reactif -> examen ─────────────────────────────────────────
    const demanderRattachement = async (examen) => {
        setARattacher(examen);
        setReactifLie(null);
        setQuantiteParTest('1');
        await chargerReactifs();
    };

    const confirmerRattachement = async () => {
        const q = parseInt(quantiteParTest, 10);
        if (!reactifLie || !(q > 0)) {
            enqueueSnackbar('Choisissez un réactif et une quantité par examen', { variant: 'warning' });
            return;
        }
        setRattachement(true);
        try {
            await batchAPI.addTestConsumable(aRattacher.id, { product: reactifLie.id, quantity_per_test: q });
            enqueueSnackbar(`${reactifLie.name} rattaché à ${aRattacher.name}`, { variant: 'success' });
            setExamens((prev) => prev.filter((e) => e.id !== aRattacher.id));
            setARattacher(null);
        } catch (e) {
            enqueueSnackbar(e.response?.data?.error || 'Échec du rattachement', { variant: 'error' });
        } finally {
            setRattachement(false);
        }
    };

    // ── Controle qualite ─────────────────────────────────────────────────────
    const ouvrirCQ = async (ligne) => {
        setAControler(ligne);
        setHistoriqueCQ([]);
        setCq({ performed_on: '', result: 'conform', control_type: 'control_serum', values: '', notes: '' });
        try {
            const res = await batchAPI.getQualityControls(ligne.id);
            setHistoriqueCQ(res.controls || []);
        } catch (e) {
            setHistoriqueCQ([]);
        }
    };

    const enregistrerCQ = async () => {
        if (!cq.performed_on) {
            enqueueSnackbar('Saisissez la date du contrôle', { variant: 'warning' });
            return;
        }
        setEnvoiCQ(true);
        try {
            const res = await batchAPI.addQualityControl(aControler.id, cq);
            enqueueSnackbar(
                res.result === 'conform' ? 'Contrôle conforme enregistré' : 'Contrôle NON conforme enregistré',
                { variant: res.result === 'conform' ? 'success' : 'warning' },
            );
            const lotControle = aControler;
            setAControler(null);
            fetchData();
            // Un lot non conforme ne doit plus servir : on propose la clôture.
            if (res.should_close) {
                setACloturer(lotControle);
                setMotif('qc_failed');
                setNoteCloture('Contrôle qualité non conforme');
            }
        } catch (e) {
            enqueueSnackbar(e.response?.data?.error || "Échec de l'enregistrement du contrôle", { variant: 'error' });
        } finally {
            setEnvoiCQ(false);
        }
    };

    // ── Peremption imprimee : saisie ou correction ───────────────────────────
    const ouvrirPeremption = (ligne) => {
        setADater(ligne);
        setNouvellePeremption((ligne.expiry_date || '').slice(0, 10));
    };

    const enregistrerPeremption = async () => {
        if (!nouvellePeremption) {
            enqueueSnackbar('Saisissez la date de péremption', { variant: 'warning' });
            return;
        }
        setEnvoiPeremption(true);
        try {
            await batchAPI.updateBatch(aDater.id, { expiry_date: nouvellePeremption });
            enqueueSnackbar(`Péremption du lot ${aDater.batch_number} enregistrée`, { variant: 'success' });
            setADater(null);
            fetchData();
        } catch (e) {
            enqueueSnackbar(e.response?.data?.error || 'Échec de l enregistrement', { variant: 'error' });
        } finally {
            setEnvoiPeremption(false);
        }
    };

    // ── Patients testes avec ce lot ──────────────────────────────────────────
    const ouvrirPatients = async (ligne) => {
        setLotPatients(ligne);
        setDonneesPatients(null);
        setChargementPatients(true);
        try {
            setDonneesPatients(await batchAPI.getBatchPatients(ligne.id));
        } catch (e) {
            enqueueSnackbar('Impossible de charger les patients de ce lot', { variant: 'error' });
            setLotPatients(null);
        } finally {
            setChargementPatients(false);
        }
    };

    const motifCourant = MOTIFS_CLOTURE.find((m) => m.value === motif);
    const texteRecherche = recherche.trim().toLowerCase();
    const lotsAffiches = (data.batches || []).filter((b) => !texteRecherche
        || `${b.product_name} ${b.batch_number} ${b.lot_number || ''}`.toLowerCase().includes(texteRecherche));
    const lotsVus = vue === 'apercu' ? lotsAffiches.slice(0, APERCU) : lotsAffiches;
    const sorties = (data.sorties_peremption || []).filter((x) => (typeSortie === 'all' || x.kind === typeSortie)
        && (!texteRecherche || `${x.product_name} ${x.batch_number}`.toLowerCase().includes(texteRecherche)));
    const sortiesVues = vue === 'apercu' ? sorties.slice(0, APERCU) : sorties;
    const examensPratiques = examens.filter((e) => e.volume > 0);

    return (
        <Box>
            {/* En-tete */}
            <Box sx={{
                background: (theme) => `linear-gradient(135deg, ${theme.palette.primary.main} 0%, ${theme.palette.primary.dark} 100%)`,
                color: 'white', py: 3, px: 3, borderRadius: 1.5, mb: 3,
            }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
                    <Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 0.5 }}>
                            <ScienceIcon sx={{ fontSize: 40 }} />
                            <Typography variant="h4" fontWeight={700}>{TITRES[vue][0]}</Typography>
                        </Box>
                        <Typography variant="subtitle1" sx={{ opacity: 0.9 }}>{TITRES[vue][1]}</Typography>
                        {vue !== 'apercu' && (
                            <Button size="small" onClick={() => navigate(BASE)} sx={{ color: 'white', mt: 1, px: 0 }}>
                                ← Retour aux réactifs
                            </Button>
                        )}
                    </Box>
                    <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
                        {vue !== 'sorties' && <TextField
                            select size="small" value={etat} onChange={(e) => setEtat(e.target.value)}
                            sx={{ minWidth: 150, bgcolor: 'white', borderRadius: 1 }}
                        >
                            {ETATS.map((x) => <MenuItem key={x.value} value={x.value}>{x.label}</MenuItem>)}
                        </TextField>}
                        <TextField
                            size="small" placeholder="Rechercher un réactif ou un lot" value={recherche}
                            onChange={(e) => setRecherche(e.target.value)}
                            sx={{ minWidth: 220, bgcolor: 'white', borderRadius: 1 }}
                        />
                        <Button startIcon={<RefreshIcon />} onClick={fetchData} variant="outlined"
                            sx={{ color: 'white', borderColor: 'rgba(255,255,255,0.5)' }}>
                            Actualiser
                        </Button>
                        <Button id="manual-btn-ouvrir-reactif" startIcon={<AddIcon />} onClick={ouvrirChoix} variant="contained"
                            sx={{ bgcolor: 'white', color: 'primary.main', fontWeight: 600, '&:hover': { bgcolor: 'grey.100' } }}>
                            Ouvrir un réactif
                        </Button>
                    </Box>
                </Box>
            </Box>

            {vue === 'apercu' && (<>
            {/* Indicateurs */}
            <Grid container spacing={2} sx={{ mb: 3 }}>
                <Grid item xs={6} md={3}><StatCard title="Total lots" value={data.total} icon={<InventoryIcon />} color="#1976d2" /></Grid>
                <Grid item xs={6} md={3}><StatCard title="Ouverts" value={data.opened_count} icon={<OpacityIcon />} color="#2e7d32" /></Grid>
                <Grid item xs={6} md={3}><StatCard title="Expirent bientôt" value={data.expiring_soon_count} icon={<ScheduleIcon />} color="#ed6c02" /></Grid>
                <Grid item xs={6} md={3}><StatCard title="Périmés" value={data.expired_count} icon={<ExpiredIcon />} color="#d32f2f" /></Grid>
            </Grid>

            {data.expired_count > 0 && (
                <Alert severity="error" icon={<ExpiredIcon />} sx={{ mb: 2, borderRadius: 1.5 }}>
                    <strong>{data.expired_count} lot(s) périmé(s)</strong> : clôturez-les pour les sortir du stock.
                </Alert>
            )}
            {data.expiring_soon_count > 0 && data.expired_count === 0 && (
                <Alert severity="warning" icon={<WarningIcon />} sx={{ mb: 2, borderRadius: 1.5 }}>
                    <strong>{data.expiring_soon_count} lot(s)</strong> arrivent à leur date limite dans les 3 prochains jours.
                </Alert>
            )}

            {data.low_tests_count > 0 && (
                <Alert severity="warning" icon={<WarningIcon />} sx={{ mb: 2, borderRadius: 1.5 }}>
                    <strong>{data.low_tests_count} flacon(s) presque vide(s)</strong> : préparez le flacon suivant.
                </Alert>
            )}
            {(data.untracked || []).length > 0 && (
                <Alert severity="info" sx={{ mb: 2, borderRadius: 1.5 }}>
                    <strong>Examens faits sans flacon ouvert</strong> — ils seront décomptés à la prochaine ouverture :{' '}
                    {data.untracked.map((u) => `${u.name} (${u.untracked_tests} test(s))`).join(', ')}
                </Alert>
            )}

            {data.qc_failed_count > 0 && (
                <Alert severity="error" sx={{ mb: 2, borderRadius: 1.5 }}>
                    <strong>{data.qc_failed_count} lot(s) au contrôle qualité non conforme</strong> : à clôturer, et vérifiez
                    les patients déjà testés avec ces lots.
                </Alert>
            )}
            {data.qc_pending_count > 0 && (
                <Alert severity="warning" icon={<QcIcon />} sx={{ mb: 2, borderRadius: 1.5 }}>
                    <strong>{data.qc_pending_count} lot(s) ouvert(s) sans contrôle qualité</strong> : enregistrez le contrôle
                    avant de les utiliser sur des patients.
                </Alert>
            )}

            </>)}

            {vue !== 'sorties' && (<>
            {/* Tableau des lots */}
            <Card sx={{ borderRadius: 1.5, mb: 3 }}>
                <TableContainer sx={{ overflowX: 'auto' }}>
                    <Table>
                        <TableHead>
                            <TableRow sx={{ bgcolor: 'grey.50' }}>
                                <TableCell sx={{ fontWeight: 700 }}>Produit</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>N° Lot</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Statut</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Ouvert le</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>À utiliser avant</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Validité restante</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Qté restante</TableCell>
                                <TableCell sx={{ fontWeight: 700 }} align="right">Actions</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {loading ? (
                                <TableRow><TableCell colSpan={8} align="center" sx={{ py: 6 }}><CircularProgress /></TableCell></TableRow>
                            ) : lotsAffiches.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={8} align="center" sx={{ py: 8 }}>
                                        <ScienceIcon sx={{ fontSize: 64, color: 'grey.300', mb: 2 }} />
                                        <Typography variant="h6" color="text.secondary">
                                            {texteRecherche ? 'Aucun lot ne correspond à la recherche'
                                                : etat === 'sealed' ? 'Aucun lot non ouvert' : showAll ? 'Aucun lot disponible' : 'Aucun réactif ouvert'}
                                        </Typography>
                                        {!showAll && (
                                            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                                                Cliquez sur « Ouvrir un réactif » pour commencer le suivi
                                            </Typography>
                                        )}
                                    </TableCell>
                                </TableRow>
                            ) : lotsVus.map((b) => {
                                const progress = getDaysProgress(b.days_until_expiry, b.is_expired);
                                const estOuvert = b.status === 'opened';
                                return (
                                    <TableRow key={b.id} hover sx={{
                                        bgcolor: b.is_expired ? alpha('#d32f2f', 0.06)
                                            : (b.days_until_expiry !== null && b.days_until_expiry <= 3 ? alpha('#ed6c02', 0.06) : 'inherit'),
                                    }}>
                                        <TableCell>
                                            <Typography variant="subtitle2" fontWeight={600}>{b.product_name}</Typography>
                                            <Typography variant="caption" color="text.secondary">{b.product_reference}</Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="body2" fontWeight={600}>{b.batch_number}</Typography>
                                            {b.lot_number && <Chip label={`Lot : ${b.lot_number}`} size="small" variant="outlined" />}
                                        </TableCell>
                                        <TableCell>
                                            <Stack spacing={0.5} alignItems="flex-start">
                                                <Chip
                                                    icon={estOuvert ? <OpenIcon /> : <OkIcon />}
                                                    label={estOuvert ? 'Ouvert' : 'Disponible'}
                                                    color={estOuvert ? 'primary' : 'success'}
                                                    size="small" sx={{ fontWeight: 600 }}
                                                />
                                                <Chip
                                                    label={(ETAT_CQ[b.qc_status] || ETAT_CQ.pending).label}
                                                    color={(ETAT_CQ[b.qc_status] || ETAT_CQ.pending).color}
                                                    size="small" variant="outlined"
                                                    onClick={() => ouvrirCQ(b)}
                                                    sx={{ height: 20, fontSize: '0.68rem', cursor: 'pointer' }}
                                                />
                                            </Stack>
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="body2">{formatDate(b.opened_at)}</Typography>
                                            {b.opened_by_name && (
                                                <Typography variant="caption" color="text.secondary">par {b.opened_by_name}</Typography>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="body2" fontWeight={600}>{formatDate(b.effective_expiry)}</Typography>
                                            {(b.shelf_life_after_opening_days || b.storage_conditions) && (
                                                <Typography variant="caption" color="text.secondary" display="block">
                                                    {[b.shelf_life_after_opening_days && `${b.shelf_life_after_opening_days} j après ouverture`, b.storage_conditions]
                                                        .filter(Boolean).join(' · ')}
                                                </Typography>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <Box sx={{ minWidth: 150 }}>
                                                <Chip label={progress.label} color={progress.color} size="small" sx={{ fontWeight: 700, mb: 0.5 }} />
                                                <LinearProgress variant="determinate" value={Math.min(progress.percent, 100)}
                                                    color={progress.color} sx={{ height: 6, borderRadius: 1.5 }} />
                                            </Box>
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="h6" fontWeight={700} color="primary">{b.quantity_remaining}</Typography>
                                            <Typography variant="caption" color="text.secondary" display="block">/ {b.quantity} total</Typography>
                                            {b.tests_per_unit && estOuvert && (
                                                <Tooltip title="Tests restants dans le flacon en cours · tests disponibles sur tout le lot">
                                                    <Chip
                                                        size="small"
                                                        color={b.low_tests ? 'warning' : 'default'}
                                                        sx={{ mt: 0.5, fontWeight: 600 }}
                                                        label={`${b.tests_remaining ?? b.tests_per_unit}/${b.tests_per_unit} tests · ${b.tests_total_left ?? '-'} au total`}
                                                    />
                                                </Tooltip>
                                            )}
                                        </TableCell>
                                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                                            <Tooltip title="Contrôle qualité de ce lot">
                                                <IconButton size="small" color="primary" onClick={() => ouvrirCQ(b)}>
                                                    <QcIcon fontSize="small" />
                                                </IconButton>
                                            </Tooltip>
                                            <Tooltip title="Patients testés avec ce lot">
                                                <IconButton size="small" onClick={() => ouvrirPatients(b)}>
                                                    <PatientsIcon fontSize="small" />
                                                </IconButton>
                                            </Tooltip>
                                            <Tooltip title="Corriger la date de péremption imprimée">
                                                <IconButton size="small" onClick={() => ouvrirPeremption(b)}>
                                                    <PeremptionIcon fontSize="small" />
                                                </IconButton>
                                            </Tooltip>
                                            {estOuvert ? (
                                                <>
                                                    <Tooltip title="Imprimer l'étiquette d'ouverture">
                                                        <IconButton size="small" onClick={() => imprimerEtiquetteOuverture(b.id, enqueueSnackbar)}>
                                                            <PrintIcon fontSize="small" />
                                                        </IconButton>
                                                    </Tooltip>
                                                    <Tooltip title="Clôturer le lot (terminé, périmé, contaminé...)">
                                                        <IconButton size="small" color="error" onClick={() => demanderCloture(b)}>
                                                            <CloseLotIcon fontSize="small" />
                                                        </IconButton>
                                                    </Tooltip>
                                                </>
                                            ) : (
                                                <Button size="small" variant="outlined" startIcon={<OpenIcon />} onClick={() => ouvrirDepuisLigne(b)}>
                                                    Ouvrir
                                                </Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </TableContainer>
            </Card>

            {vue === 'apercu' && lotsAffiches.length > APERCU && (
                <Box sx={{ textAlign: 'center', mt: -2, mb: 3 }}>
                    <Button variant="outlined" onClick={() => navigate(`${BASE}/lots`)}>
                        Voir les {lotsAffiches.length} lots
                    </Button>
                </Box>
            )}
            </>)}

            {vue !== 'lots' && (<>
            {/* Traçabilité : sorties par péremption normale (date du lot) ou après ouverture */}
            <Card sx={{ borderRadius: 1.5, mb: 3 }}>
                <CardContent sx={{ pb: 1 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                        <Typography variant="h6" fontWeight={700}>Sorties pour péremption</Typography>
                        <TextField select size="small" value={typeSortie} onChange={(e) => setTypeSortie(e.target.value)} sx={{ minWidth: 200 }}>
                            <MenuItem value="all">Toutes</MenuItem>
                            <MenuItem value="expired">Péremption normale (date du lot)</MenuItem>
                            <MenuItem value="opened_expired">Après ouverture</MenuItem>
                        </TextField>
                    </Box>
                </CardContent>
                <TableContainer sx={{ overflowX: 'auto' }}>
                    <Table size="small">
                        <TableHead>
                            <TableRow sx={{ bgcolor: 'grey.50' }}>
                                <TableCell sx={{ fontWeight: 700 }}>Date</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Réactif</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Lot</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Qté sortie</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Péremption</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Par</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {sorties.length === 0 ? (
                                <TableRow><TableCell colSpan={6} align="center" sx={{ py: 3, color: 'text.secondary' }}>Aucune sortie pour péremption</TableCell></TableRow>
                            ) : sortiesVues.map((x) => (
                                <TableRow key={x.id} hover>
                                    <TableCell>{new Date(x.date).toLocaleDateString('fr-FR')}</TableCell>
                                    <TableCell>
                                        <Typography variant="body2" fontWeight={600}>{x.product_name}</Typography>
                                        {x.notes && <Typography variant="caption" color="text.secondary">{x.notes}</Typography>}
                                    </TableCell>
                                    <TableCell>{x.batch_number || '—'}</TableCell>
                                    <TableCell>{x.quantity}</TableCell>
                                    <TableCell>
                                        <Chip size="small" label={x.kind_label} color={x.kind === 'opened_expired' ? 'warning' : 'error'} variant="outlined" />
                                    </TableCell>
                                    <TableCell>{x.by}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </TableContainer>
            </Card>

            {vue === 'apercu' && sorties.length > APERCU && (
                <Box sx={{ textAlign: 'center', mt: -2, mb: 3 }}>
                    <Button variant="outlined" onClick={() => navigate(`${BASE}/sorties`)}>
                        Voir les {sorties.length} sorties pour péremption
                    </Button>
                </Box>
            )}
            </>)}

            {vue === 'apercu' && (<>
            {/* Examens sans reactif rattache */}
            <Card variant="outlined">
                <CardContent>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                        <LinkIcon color="primary" />
                        <Typography variant="h6" fontWeight={700}>Examens sans réactif rattaché</Typography>
                    </Box>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        Tant qu&apos;un examen n&apos;a pas de réactif rattaché, sa réalisation ne décompte rien du stock.
                        Les plus pratiqués ces 30 derniers jours sont en tête.
                    </Typography>
                    {chargementExamens ? (
                        <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}><CircularProgress size={28} /></Box>
                    ) : examensPratiques.length === 0 ? (
                        <Alert severity="success">Tous les examens pratiqués ces 30 derniers jours ont au moins un réactif rattaché.</Alert>
                    ) : (
                        <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 1.5 }}>
                            <Table size="small">
                                <TableHead>
                                    <TableRow>
                                        <TableCell sx={{ fontWeight: 700 }}>Examen</TableCell>
                                        <TableCell sx={{ fontWeight: 700 }}>Catégorie</TableCell>
                                        <TableCell sx={{ fontWeight: 700 }} align="right">Réalisés (30 j)</TableCell>
                                        <TableCell align="right" />
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {examensPratiques.map((e) => (
                                        <TableRow key={e.id} hover>
                                            <TableCell>
                                                <Typography variant="body2" fontWeight={600}>{e.name}</Typography>
                                                <Typography variant="caption" color="text.secondary">{e.test_code}</Typography>
                                            </TableCell>
                                            <TableCell>{e.category || '-'}</TableCell>
                                            <TableCell align="right"><Chip size="small" label={e.volume} /></TableCell>
                                            <TableCell align="right">
                                                {isAdmin ? (
                                                    <Button size="small" startIcon={<LinkIcon />} onClick={() => demanderRattachement(e)}>
                                                        Rattacher
                                                    </Button>
                                                ) : (
                                                    <Typography variant="caption" color="text.secondary">Réservé aux administrateurs</Typography>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </TableContainer>
                    )}
                </CardContent>
            </Card>

            </>)}

            {/* Choix du lot a ouvrir */}
            <Dialog open={choixOuvert} onClose={() => setChoixOuvert(false)} maxWidth="md" fullWidth>
                <DialogTitle>
                    <Typography variant="h6" fontWeight={700}>Ouvrir un réactif</Typography>
                    <Typography variant="body2" color="text.secondary">Choisissez le réactif, puis le lot ouvert</Typography>
                </DialogTitle>
                <DialogContent dividers>
                    <Autocomplete
                        options={reactifs || []}
                        loading={reactifs === null}
                        getOptionLabel={(o) => `${o.name} (${o.reference})`}
                        value={produitChoisi}
                        onChange={(e, v) => choisirProduit(v)}
                        renderInput={(params) => <TextField {...params} label="Rechercher un réactif" autoFocus sx={{ mb: 2 }} />}
                    />
                    {chargementLots && <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}><CircularProgress /></Box>}
                    {produitChoisi && !chargementLots && lotsDisponibles.length === 0 && (
                        <Alert severity="info">Aucun lot non ouvert disponible pour ce réactif.</Alert>
                    )}
                    {lotsDisponibles.length > 0 && (
                        <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 1.5 }}>
                            <Table size="small">
                                <TableHead>
                                    <TableRow>
                                        <TableCell sx={{ fontWeight: 700 }}>N° Lot</TableCell>
                                        <TableCell sx={{ fontWeight: 700 }}>Qté</TableCell>
                                        <TableCell sx={{ fontWeight: 700 }}>Péremption</TableCell>
                                        <TableCell align="right" />
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {lotsDisponibles.map((lot) => (
                                        <TableRow key={lot.id} hover>
                                            <TableCell><Typography fontWeight={600}>{lot.batch_number}</Typography></TableCell>
                                            <TableCell><Chip label={lot.quantity_remaining} color="primary" size="small" /></TableCell>
                                            <TableCell>{formatDate(lot.expiry_date)}</TableCell>
                                            <TableCell align="right">
                                                <Button size="small" variant="contained" startIcon={<OpenIcon />} onClick={() => choisirLot(lot)}>
                                                    Ouvrir ce lot
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </TableContainer>
                    )}
                </DialogContent>
                <DialogActions><Button onClick={() => setChoixOuvert(false)}>Fermer</Button></DialogActions>
            </Dialog>

            <OpenBatchDialog
                open={!!aOuvrir}
                batch={aOuvrir?.batch}
                product={aOuvrir?.product}
                onClose={() => setAOuvrir(null)}
                onOpened={() => fetchData()}
            />

            {/* Cloture */}
            <Dialog open={!!aCloturer} onClose={() => !cloture && setACloturer(null)} maxWidth="sm" fullWidth>
                <DialogTitle>
                    <Typography variant="h6" fontWeight={700}>Clôturer le lot {aCloturer?.batch_number}</Typography>
                    <Typography variant="body2" color="text.secondary">{aCloturer?.product_name}</Typography>
                </DialogTitle>
                <DialogContent dividers>
                    <RadioGroup value={motif} onChange={(e) => choisirMotif(e.target.value)}>
                        {MOTIFS_CLOTURE.map((m) => (
                            <FormControlLabel key={m.value} value={m.value} control={<Radio size="small" />}
                                label={<Typography variant="body2" fontWeight={600}>{m.label}</Typography>} />
                        ))}
                    </RadioGroup>
                    {motifCourant && <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 2 }}>{motifCourant.aide}</Typography>}
                    {aCloturer?.quantity_remaining > 0 && (
                        <>
                            <TextField
                                type="number" label="Quantité à sortir du stock" size="small" fullWidth sx={{ mb: 1 }}
                                value={quantiteSortie} onChange={(e) => setQuantiteSortie(e.target.value)}
                                inputProps={{ min: 1, max: aCloturer.quantity_remaining }}
                                helperText={`Sur ${aCloturer.quantity_remaining} unité(s) restante(s) dans ce lot`}
                            />
                            <Alert severity={motif === 'depleted' ? 'info' : 'warning'} sx={{ mb: 2 }}>
                                {parseInt(quantiteSortie, 10) < aCloturer.quantity_remaining
                                    ? <><strong>{quantiteSortie}</strong> unité(s) sortent du stock{motif === 'depleted' ? ' (ajustement)' : ' en perte tracée'} ;
                                        les <strong>{aCloturer.quantity_remaining - (parseInt(quantiteSortie, 10) || 0)}</strong> autres restent en stock, lot non ouvert.</>
                                    : <>Tout le reste du lot (<strong>{aCloturer.quantity_remaining}</strong>) sort du stock
                                        {motif === 'depleted' ? ' (ajustement)' : ' en perte tracée'} et le lot est clôturé.</>}
                            </Alert>
                        </>
                    )}
                    <TextField label="Note (facultatif)" fullWidth multiline minRows={2}
                        value={noteCloture} onChange={(e) => setNoteCloture(e.target.value)} />
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button onClick={() => setACloturer(null)} disabled={cloture}>Annuler</Button>
                    <Button variant="contained" color="error" onClick={confirmerCloture} disabled={cloture}
                        startIcon={cloture ? <CircularProgress size={16} /> : <CloseLotIcon />}>
                        Clôturer
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Controle qualite */}
            <Dialog open={!!aControler} onClose={() => !envoiCQ && setAControler(null)} maxWidth="sm" fullWidth>
                <DialogTitle>
                    <Typography variant="h6" fontWeight={700}>Contrôle qualité — lot {aControler?.batch_number}</Typography>
                    <Typography variant="body2" color="text.secondary">{aControler?.product_name}</Typography>
                </DialogTitle>
                <DialogContent dividers>
                    <Stack spacing={2}>
                        <Alert severity="info" sx={{ py: 0.5 }}>
                            Un nouveau lot se contrôle <strong>avant</strong> d&apos;être utilisé sur des patients.
                        </Alert>
                        <TextField
                            label="Date du contrôle" type="date" required fullWidth
                            value={cq.performed_on}
                            onChange={(e) => setCq({ ...cq, performed_on: e.target.value })}
                            InputLabelProps={{ shrink: true }}
                            inputProps={{ max: aujourdhuiISO() }}
                            helperText="Le jour où le contrôle a réellement été fait"
                        />
                        <TextField
                            select label="Type de contrôle" fullWidth
                            value={cq.control_type}
                            onChange={(e) => setCq({ ...cq, control_type: e.target.value })}
                        >
                            {TYPES_CONTROLE.map((t) => <MenuItem key={t.value} value={t.value}>{t.label}</MenuItem>)}
                        </TextField>
                        <RadioGroup row value={cq.result} onChange={(e) => setCq({ ...cq, result: e.target.value })}>
                            <FormControlLabel value="conform" control={<Radio size="small" color="success" />}
                                label={<Typography variant="body2" fontWeight={600}>Conforme</Typography>} />
                            <FormControlLabel value="non_conform" control={<Radio size="small" color="error" />}
                                label={<Typography variant="body2" fontWeight={600}>Non conforme</Typography>} />
                        </RadioGroup>
                        {cq.result === 'non_conform' && (
                            <Alert severity="warning" sx={{ py: 0.5 }}>
                                Après enregistrement, la clôture du lot vous sera proposée, et vous pourrez voir
                                les patients déjà testés avec ce lot.
                            </Alert>
                        )}
                        <TextField
                            label="Valeurs mesurées / attendues" fullWidth multiline minRows={2}
                            value={cq.values}
                            onChange={(e) => setCq({ ...cq, values: e.target.value })}
                            placeholder="Ex. contrôle niveau 1 : 5,2 mmol/L (attendu 4,8 - 5,6)"
                        />
                        <TextField
                            label="Note (facultatif)" fullWidth
                            value={cq.notes}
                            onChange={(e) => setCq({ ...cq, notes: e.target.value })}
                        />

                        {historiqueCQ.length > 0 && (
                            <Box>
                                <Typography variant="subtitle2" fontWeight={700}>Contrôles précédents</Typography>
                                <Divider sx={{ my: 1 }} />
                                {historiqueCQ.map((c) => (
                                    <Box key={c.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                                        <Chip size="small"
                                            color={c.result === 'conform' ? 'success' : 'error'}
                                            label={c.result === 'conform' ? 'Conforme' : 'Non conforme'}
                                            sx={{ height: 20, fontSize: '0.68rem' }} />
                                        <Typography variant="caption">
                                            {new Date(c.performed_on).toLocaleDateString('fr-FR')} · {c.control_type_display}
                                            {c.performed_by ? ` · ${c.performed_by}` : ''}
                                            {c.values ? ` · ${c.values}` : ''}
                                        </Typography>
                                    </Box>
                                ))}
                            </Box>
                        )}
                    </Stack>
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button onClick={() => setAControler(null)} disabled={envoiCQ}>Annuler</Button>
                    <Button variant="contained" onClick={enregistrerCQ} disabled={envoiCQ}
                        startIcon={envoiCQ ? <CircularProgress size={16} /> : <QcIcon />}>
                        Enregistrer le contrôle
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Patients testes avec ce lot */}
            <Dialog open={!!lotPatients} onClose={() => setLotPatients(null)} maxWidth="md" fullWidth>
                <DialogTitle>
                    <Typography variant="h6" fontWeight={700}>Patients testés avec le lot {lotPatients?.batch_number}</Typography>
                    <Typography variant="body2" color="text.secondary">{lotPatients?.product_name}</Typography>
                </DialogTitle>
                <DialogContent dividers>
                    {chargementPatients ? (
                        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress /></Box>
                    ) : !donneesPatients || donneesPatients.count === 0 ? (
                        <Alert severity="info">
                            Aucun examen enregistré avec ce lot. La traçabilité démarre aux prélèvements
                            faits après la mise en service de cette fonction.
                        </Alert>
                    ) : (
                        <>
                            <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
                                <Chip size="small" color="primary" label={`${donneesPatients.patients_count} patient(s)`} />
                                <Chip size="small" label={`${donneesPatients.count} examen(s)`} />
                            </Stack>
                            <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 1.5, maxHeight: '50vh' }}>
                                <Table size="small" stickyHeader>
                                    <TableHead>
                                        <TableRow>
                                            <TableCell sx={{ fontWeight: 700 }}>Patient</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Examen</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Commande</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }} align="right">Quantité</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {donneesPatients.usages.map((u) => (
                                            <TableRow key={u.usage_id} hover>
                                                <TableCell sx={{ fontSize: '0.82rem', fontWeight: 600 }}>{u.patient_name}</TableCell>
                                                <TableCell sx={{ fontSize: '0.82rem' }}>{u.test_name}</TableCell>
                                                <TableCell sx={{ fontSize: '0.78rem' }}>
                                                    {u.order_number}
                                                    <Typography variant="caption" color="text.secondary" display="block">
                                                        {u.order_date ? new Date(u.order_date).toLocaleDateString('fr-FR') : ''}
                                                    </Typography>
                                                </TableCell>
                                                <TableCell align="right" sx={{ fontSize: '0.82rem' }}>
                                                    {u.quantity} {u.unit === 'test' ? 'test(s)' : 'unité(s)'}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        </>
                    )}
                </DialogContent>
                <DialogActions><Button onClick={() => setLotPatients(null)}>Fermer</Button></DialogActions>
            </Dialog>

            {/* Rattachement */}
            <Dialog open={!!aRattacher} onClose={() => !rattachement && setARattacher(null)} maxWidth="sm" fullWidth>
                <DialogTitle>
                    <Typography variant="h6" fontWeight={700}>Rattacher un réactif</Typography>
                    <Typography variant="body2" color="text.secondary">{aRattacher?.name}</Typography>
                </DialogTitle>
                <DialogContent dividers>
                    <Stack spacing={2}>
                        <Autocomplete
                            options={reactifs || []}
                            loading={reactifs === null}
                            getOptionLabel={(o) => `${o.name} (${o.reference})`}
                            value={reactifLie}
                            onChange={(e, v) => setReactifLie(v)}
                            renderInput={(params) => <TextField {...params} label="Réactif consommé par cet examen" autoFocus />}
                        />
                        <TextField label="Quantité consommée par examen" type="number" inputProps={{ min: 1 }}
                            value={quantiteParTest} onChange={(e) => setQuantiteParTest(e.target.value)}
                            helperText={reactifLie?.tests_per_unit
                                ? `Ce réactif est compté en tests (${reactifLie.tests_per_unit} par flacon) : indiquez le nombre de tests par examen`
                                : "Ex. 1 cassette par test, 1 bandelette par examen d'urine"} />
                        <Typography variant="caption" color="text.secondary">
                            Vous pourrez rattacher d&apos;autres réactifs à cet examen depuis le catalogue des examens.
                        </Typography>
                    </Stack>
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button onClick={() => setARattacher(null)} disabled={rattachement}>Annuler</Button>
                    <Button variant="contained" onClick={confirmerRattachement} disabled={rattachement}
                        startIcon={rattachement ? <CircularProgress size={16} /> : <LinkIcon />}>
                        Rattacher
                    </Button>
                </DialogActions>
            </Dialog>
            {/* Peremption imprimee */}
            <Dialog open={Boolean(aDater)} onClose={() => !envoiPeremption && setADater(null)}
                maxWidth="xs" fullWidth>
                <DialogTitle sx={{ pb: 1 }}>
                    <Typography variant="h6" fontWeight={700}>Date de péremption</Typography>
                    <Typography variant="body2" color="text.secondary">
                        Lot {aDater?.batch_number} — {aDater?.product_name}
                    </Typography>
                </DialogTitle>
                <DialogContent dividers>
                    <Stack spacing={2}>
                        <TextField
                            label="Date de péremption imprimée" type="date" fullWidth autoFocus
                            value={nouvellePeremption}
                            onChange={(e) => setNouvellePeremption(e.target.value)}
                            InputLabelProps={{ shrink: true }}
                            helperText="Celle qui figure sur le flacon"
                        />
                        <Alert severity="info">
                            La correction est enregistrée dans les notes du lot (qui, quand, ancienne
                            et nouvelle date). La date limite d&apos;utilisation est recalculée : c&apos;est
                            la plus proche entre cette péremption et « ouverture + stabilité ».
                        </Alert>
                    </Stack>
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button onClick={() => setADater(null)} disabled={envoiPeremption}>Annuler</Button>
                    <Button variant="contained" onClick={enregistrerPeremption} disabled={envoiPeremption}
                        startIcon={envoiPeremption ? <CircularProgress size={16} /> : <PeremptionIcon />}>
                        Enregistrer
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default OpenedReagents;
