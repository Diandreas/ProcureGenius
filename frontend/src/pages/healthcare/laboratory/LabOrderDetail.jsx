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
    Chip,
    Paper,
    Divider,
    Alert,
    Autocomplete,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    IconButton,
    Tooltip,
    Checkbox,
    Stack,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    CircularProgress,
    Stepper,
    Step,
    StepLabel,
    Popover,
    Tabs,
    Tab,
    List,
    ListItem,
    ListItemText,
    ListItemButton,
    ListItemIcon,
    Menu,
    useTheme,
    useMediaQuery
} from '@mui/material';
import {
    Save as SaveIcon,
    CheckCircle as VerifyIcon,
    PictureAsPdf as PdfIcon,
    ArrowBack as ArrowBackIcon,
    Delete as DeleteIcon,
    Add as AddIcon,
    Print as PrintIcon,
    Replay as ReplayIcon,
    Schedule as ScheduleIcon,
    QrCode as QrCodeIcon,
    Receipt as ReceiptIcon,
    AttachMoney as InvoiceIcon,
    History as HistoryIcon,
    Science as ScienceIcon,
    Colorize as ColorizeIcon,
    Send as SendIcon,
    Check as CheckIcon,
    Settings as SettingsIcon,
    Edit as EditIcon,
    Loyalty as LoyaltyIcon,
    KeyboardArrowDown as ArrowDownIcon
} from '@mui/icons-material';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import laboratoryAPI from '../../../services/laboratoryAPI';
import patientAPI from '../../../services/patientAPI';
import { invoicesAPI } from '../../../services/api';
import { buildLabResultsGroup, enqueueGroup } from '../../../db/offlineDb';
import { isOfflineError } from '../../../services/syncEngine';
import PrintModal from '../../../components/PrintModal';
import LabTestFormModal from './LabTestFormModal';
import RichTextEditor from '../../../components/RichTextEditor';
import { formatDate, formatTime, formatAge, formatCurrency } from '../../../utils/formatters';

// Nombres de laboratoire : sans zéros inutiles, virgule décimale (4,5 et non 4.5000)
const formatLabNumber = (v) => {
    const n = parseFloat(v);
    if (Number.isNaN(n)) return String(v ?? '');
    return n.toLocaleString('fr-FR', { maximumFractionDigits: 3, useGrouping: false });
};

// Libellés français des paramètres d'automate (codes anglais de la NFS)
const LIBELLES_PARAMETRES = {
    WBC: 'Globules blancs', RBC: 'Globules rouges', HGB: 'Hémoglobine', HB: 'Hémoglobine', HCT: 'Hématocrite',
    MCV: 'VGM (volume globulaire moyen)', MCH: 'TCMH', MCHC: 'CCMH', RDW: 'IDR (indice de distribution)',
    'RDW-CV': 'IDR-CV', 'RDW-SD': 'IDR-SD', PLT: 'Plaquettes', MPV: 'VPM (volume plaquettaire moyen)',
    PDW: 'IDP (indice de distribution plaquettaire)', PCT: 'Plaquettocrite', 'P-LCR': 'Grandes plaquettes',
    'LYM#': 'Lymphocytes', 'LYM%': 'Lymphocytes (%)', 'LYMPH#': 'Lymphocytes', 'LYMPH%': 'Lymphocytes (%)',
    'MID#': 'Cellules moyennes', 'MID%': 'Cellules moyennes (%)', 'GRA#': 'Granulocytes', 'GRA%': 'Granulocytes (%)',
    'NEU#': 'Neutrophiles', 'NEU%': 'Neutrophiles (%)', 'MON#': 'Monocytes', 'MON%': 'Monocytes (%)',
    'EOS#': 'Éosinophiles', 'EOS%': 'Éosinophiles (%)', 'BAS#': 'Basophiles', 'BAS%': 'Basophiles (%)',
};
const libelleParametre = (param) => {
    const code = String(param.code || '').toUpperCase();
    const nom = String(param.name || '');
    const fr = LIBELLES_PARAMETRES[code];
    // Le nom saisi est le code anglais (« WBC », « LYM# ») : on affiche le libellé français
    if (fr && (!nom || nom.toUpperCase() === code || nom.toUpperCase().replace(/[^A-Z#%]/g, '') === code.replace(/[^A-Z#%]/g, '') || /^[A-Z#%\/\- ]+$/.test(nom))) return fr;
    return nom || fr || code;
};
import useCurrentUser from '../../../hooks/useCurrentUser';

// Note du technicien repliée par défaut : l'éditeur riche n'apparaît que si une note existe
// ou si l'utilisateur clique sur « Ajouter une note ». Allège fortement le tableau des résultats.
const CompactNote = ({ value, onChange, placeholder, onExpand }) => {
    const [open, setOpen] = useState(false);
    const hasText = Boolean(value && value.replace(/<[^>]*>/g, '').trim());
    if (!hasText && !open) {
        return (
            <Button size="small" variant="text" color="inherit" startIcon={<AddIcon fontSize="small" />}
                onClick={() => setOpen(true)} sx={{ color: 'text.secondary', fontSize: '0.75rem', px: 0.5, whiteSpace: 'nowrap', minWidth: 0 }}>
                Note
            </Button>
        );
    }
    return (
        <RichTextEditor value={value} onChange={onChange} placeholder={placeholder} minHeight={40} simple onExpand={onExpand} />
    );
};

// Status display labels
// Couleurs par etat d'examen. Volontairement les memes familles que les statuts
// de commande (gris -> orange -> bleu -> vert) pour qu'on lise la meme
// progression a l'echelle de la ligne et a l'echelle de la commande.
const ITEM_STATES = {
    // Fond neutre : seule la bordure gauche (3px) et la pastille portent la couleur d'état.
    verified:  { label: 'Validé',         color: '#16a34a', bg: 'transparent', chip: 'success' },
    resulted:  { label: 'Résultat saisi', color: '#2563eb', bg: 'transparent', chip: 'info' },
    collected: { label: 'Prélevé',        color: '#d97706', bg: 'transparent', chip: 'warning' },
    pending:   { label: 'À prélever',     color: '#94a3b8', bg: 'transparent', chip: 'default' },
};

const getStatusLabel = (status) => {
    const labels = {
        pending: 'En attente',
        sample_collected: 'Échantillon prélevé',
        in_progress: 'En cours d\'analyse',
        completed: 'Résultats saisis',
        results_ready: 'Résultats validés',
        results_delivered: 'Résultats remis',
        cancelled: 'Annulé',
    };
    return labels[status] || status;
};

const getStatusColor = (status) => {
    const colors = {
        pending: 'warning',
        sample_collected: 'info',
        in_progress: 'info',
        completed: 'primary',
        results_ready: 'success',
        results_delivered: 'default',
        cancelled: 'error',
    };
    return colors[status] || 'default';
};

const getPriorityLabel = (priority) => {
    const labels = {
        routine: 'Routine',
        urgent: 'Urgent',
        stat: 'STAT (Immédiat)',
    };
    return labels[priority] || priority;
};

const getPriorityColor = (priority) => {
    const colors = {
        routine: 'default',
        urgent: 'error',
        stat: 'error',
    };
    return colors[priority] || 'default';
};

// Workflow steps for the stepper
const WORKFLOW_STEPS = [
    { status: 'pending', label: 'En attente' },
    { status: 'sample_collected', label: 'Prélevé' },
    { status: 'in_progress', label: 'En analyse' },
    { status: 'completed', label: 'Résultats saisis' },
    { status: 'results_ready', label: 'Validé' },
    { status: 'results_delivered', label: 'Remis' },
];

const getActiveStep = (status) => {
    if (status === 'cancelled') return -1;
    const idx = WORKFLOW_STEPS.findIndex(s => s.status === status);
    return idx >= 0 ? idx : 0;
};

/**
 * Quick Configuration Selector Component (Complete demographic control)
 */
const QuickConfigSelector = ({ item, parameter, onConfigChanged, canEdit, patientGender }) => {
    const [anchorEl, setAnchorEl] = useState(null);
    const { enqueueSnackbar } = useSnackbar();
    const [activeTab, setActiveTab] = useState(0);

    // Full state for all demographic fields
    const [config, setConfig] = useState({
        unit: '',
        h_min: '', h_max: '',
        f_min: '', f_max: '',
        c_min: '', c_max: '',
        g_min: '', g_max: '',
        simple_ref: '' // For non-structured tests
    });
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (anchorEl) {
            if (parameter) {
                setConfig({
                    unit: parameter.unit || '',
                    h_min: parameter.adult_ref_min_male ?? '', h_max: parameter.adult_ref_max_male ?? '',
                    f_min: parameter.adult_ref_min_female ?? '', f_max: parameter.adult_ref_max_female ?? '',
                    c_min: parameter.child_ref_min ?? '', c_max: parameter.child_ref_max ?? '',
                    g_min: parameter.adult_ref_min_general ?? '', g_max: parameter.adult_ref_max_general ?? '',
                });
                // Default tab based on current patient
                if (patientGender === 'M') setActiveTab(0);
                else if (patientGender === 'F') setActiveTab(1);
                else setActiveTab(3); // General
            } else {
                setConfig({
                    unit: item.result_unit || '',
                    simple_ref: item.reference_range || ''
                });
            }
        }
    }, [anchorEl, parameter, item, patientGender]);

    const handleSave = async () => {
        setSaving(true);
        try {
            const payload = {
                test_id: parameter ? null : item.lab_test,
                parameter_id: parameter ? parameter.id : null,
                unit: config.unit,
            };

            if (parameter) {
                payload.adult_ref_min_male = config.h_min; payload.adult_ref_max_male = config.h_max;
                payload.adult_ref_min_female = config.f_min; payload.adult_ref_max_female = config.f_max;
                payload.child_ref_min = config.c_min; payload.child_ref_max = config.c_max;
                payload.adult_ref_min_general = config.g_min; payload.adult_ref_max_general = config.g_max;
            } else {
                payload.normal_range_general = config.simple_ref;
                // Update all simple ranges to keep consistency
                payload.normal_range_male = config.simple_ref;
                payload.normal_range_female = config.simple_ref;
            }

            await laboratoryAPI.quickUpdateUnit(payload);
            enqueueSnackbar('Configuration globale mise a jour', { variant: 'success' });
            handleClose();
            onConfigChanged({
                type: parameter ? 'parameter' : 'test',
                id: parameter ? parameter.id : item.lab_test,
                ...config
            }); 
        } catch (error) {
            enqueueSnackbar('Erreur lors de l\'enregistrement', { variant: 'error' });
        } finally {
            setSaving(false);
        }
    };

    const handleClose = () => setAnchorEl(null);
    const handleClick = (e) => canEdit && setAnchorEl(e.currentTarget);
    const open = Boolean(anchorEl);

    return (
        <>
            <Tooltip title="Changer l'unite ou les references (tous genres)">
                <Chip 
                    label={parameter ? (parameter.unit || '—') : (item.result_unit || '—')} 
                    size="small" onClick={handleClick} variant="outlined"
                    sx={{ cursor: canEdit ? 'pointer' : 'default', fontSize: '0.7rem', height: 20, borderColor: 'primary.light' }}
                />
            </Tooltip>
            <Popover open={open} anchorEl={anchorEl} onClose={handleClose} PaperProps={{ sx: { p: 2, width: 280 } }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>Configuration Rapide</Typography>
                <TextField label="Unite" size="small" value={config.unit} onChange={e => setConfig({...config, unit: e.target.value})} fullWidth sx={{ mb: 2 }} />
                
                {parameter ? (
                    <>
                        <Tabs value={activeTab} onChange={(e, v) => setActiveTab(v)} size="small" sx={{ minHeight: 30, mb: 1 }}>
                            <Tab label="H" sx={{ minWidth: 50, p: 0 }} />
                            <Tab label="F" sx={{ minWidth: 50, p: 0 }} />
                            <Tab label="Enf" sx={{ minWidth: 50, p: 0 }} />
                            <Tab label="Gen" sx={{ minWidth: 50, p: 0 }} />
                        </Tabs>
                        <Box sx={{ py: 1 }}>
                            {activeTab === 0 && <Stack direction="row" spacing={1}><TextField label="Min H" type="number" size="small" value={config.h_min} onChange={e => setConfig({...config, h_min: e.target.value})} /><TextField label="Max H" type="number" size="small" value={config.h_max} onChange={e => setConfig({...config, h_max: e.target.value})} /></Stack>}
                            {activeTab === 1 && <Stack direction="row" spacing={1}><TextField label="Min F" type="number" size="small" value={config.f_min} onChange={e => setConfig({...config, f_min: e.target.value})} /><TextField label="Max F" type="number" size="small" value={config.f_max} onChange={e => setConfig({...config, f_max: e.target.value})} /></Stack>}
                            {activeTab === 2 && <Stack direction="row" spacing={1}><TextField label="Min Enf" type="number" size="small" value={config.c_min} onChange={e => setConfig({...config, c_min: e.target.value})} /><TextField label="Max Enf" type="number" size="small" value={config.c_max} onChange={e => setConfig({...config, c_max: e.target.value})} /></Stack>}
                            {activeTab === 3 && <Stack direction="row" spacing={1}><TextField label="Min Gen" type="number" size="small" value={config.g_min} onChange={e => setConfig({...config, g_min: e.target.value})} /><TextField label="Max Gen" type="number" size="small" value={config.g_max} onChange={e => setConfig({...config, g_max: e.target.value})} /></Stack>}
                        </Box>
                    </>
                ) : (
                    <TextField label="Plage de reference" size="small" value={config.simple_ref} onChange={e => setConfig({...config, simple_ref: e.target.value})} fullWidth placeholder="ex: 4.5 - 11.0" />
                )}
                
                <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', mt: 2 }}>
                    <Button size="small" onClick={handleClose}>Annuler</Button>
                    <Button size="small" variant="contained" onClick={handleSave} disabled={saving}>{saving ? <CircularProgress size={16} /> : 'Enregistrer Tout'}</Button>
                </Box>
            </Popover>
        </>
    );
};

/**
 * Bouton de validation individuelle d'un test — indépendant des autres
 * tests de la commande (validation partielle).
 */
const ItemVerifyControl = ({ item, onVerify, verifying, compact = false, locked = false }) => {
    const hasResult = Boolean(item.result_value) || item.result_numeric !== null && item.result_numeric !== undefined
        || (item.parameter_results && item.parameter_results.length > 0);

    if (locked) {
        return item.result_verified_at ? (
            <Tooltip title="Validé">
                <VerifyIcon fontSize="small" color="success" />
            </Tooltip>
        ) : null;
    }

    if (item.result_verified_at) {
        if (compact) {
            return (
                <Tooltip title="Validé — cliquer pour annuler">
                    <IconButton size="small" color="success" onClick={() => onVerify(item)} disabled={verifying}>
                        {verifying ? <CircularProgress size={16} /> : <VerifyIcon fontSize="small" />}
                    </IconButton>
                </Tooltip>
            );
        }
        return (
            <Tooltip title="Cliquer pour annuler la validation de ce test">
                <Chip
                    size="small" color="success" variant="outlined"
                    icon={<VerifyIcon fontSize="small" />}
                    label="Validé"
                    onClick={() => onVerify(item)}
                    disabled={verifying}
                    sx={{ cursor: 'pointer' }}
                />
            </Tooltip>
        );
    }

    if (!hasResult) return null;

    return (
        <Tooltip title="Valider ce résultat">
            <IconButton size="small" color="default" onClick={() => onVerify(item)} disabled={verifying}>
                {verifying ? <CircularProgress size={16} /> : <VerifyIcon fontSize="small" />}
            </IconButton>
        </Tooltip>
    );
};

/**
 * Bouton d'impression du résultat d'un seul test — n'apparaît que si le
 * test a déjà un résultat saisi.
 */
const PrintItemButton = ({ item, onPrint, printing }) => {
    const hasResult = Boolean(item.result_value) || item.result_numeric !== null && item.result_numeric !== undefined
        || (item.parameter_results && item.parameter_results.length > 0);

    if (!hasResult) return null;

    return (
        <Tooltip title="Imprimer ce résultat">
            <IconButton size="small" color="primary" onClick={() => onPrint(item)} disabled={printing}>
                {printing ? <CircularProgress size={16} /> : <PrintIcon fontSize="small" />}
            </IconButton>
        </Tooltip>
    );
};

/**
 * Renvoie ce test au prélèvement — ex: conditions de prélèvement non
 * respectées. N'apparaît que si le test a déjà été prélevé et/ou a déjà un
 * résultat (rien à renvoyer sinon) ; verrouillé une fois les résultats remis
 * au patient ou la commande annulée.
 */
const ResetCollectionButton = ({ item, onReset, resetting, locked = false, orderStarted = false }) => {
    const hasProgress = Boolean(item.sample_collected_at) || Boolean(item.result_value)
        || (item.result_numeric !== null && item.result_numeric !== undefined)
        || (item.parameter_results && item.parameter_results.length > 0);

    // `orderStarted` : la commande a depasse l'etat initial. Beaucoup de tests
    // n'ont aucune trace au niveau de l'item (le personnel saute le clic
    // "Prelever", et certains resultats arrivent par le logiciel de l'automate)
    // alors que la commande, elle, est bien en cours. Sans ca, le renvoi au
    // prelevement etait introuvable precisement sur ces tests-la.
    if (locked || !(hasProgress || orderStarted)) return null;

    return (
        <Tooltip title="Renvoyer ce test au prélèvement (conditions non respectées)">
            <IconButton size="small" color="warning" onClick={() => onReset(item)} disabled={resetting}>
                {resetting ? <CircularProgress size={16} /> : <ReplayIcon fontSize="small" />}
            </IconButton>
        </Tooltip>
    );
};

const LabOrderDetail = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { id } = useParams();
    const { enqueueSnackbar } = useSnackbar();
    const { isAdmin } = useCurrentUser();
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

    const [loading, setLoading] = useState(true);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [docsMenuAnchor, setDocsMenuAnchor] = useState(null);
    const [order, setOrder] = useState(null);
    const [collectingItemId, setCollectingItemId] = useState(null);
    const [verifyingItemId, setVerifyingItemId] = useState(null);
    const [printingItemId, setPrintingItemId] = useState(null);
    const [results, setResults] = useState({}); // { item_id: { result_value, remarks } }
    const [parameterValues, setParameterValues] = useState({}); // { item_id: { param_id: { result_numeric, result_text } } }
    const [biologistDiagnosis, setBiologistDiagnosis] = useState('');
    const isNewOrder = id === 'new';

    // New order form state
    const [patients, setPatients] = useState([]);
    const [availableTests, setAvailableTests] = useState([]);
    const [selectedPatient, setSelectedPatient] = useState(null);
    const [selectedTests, setSelectedTests] = useState([]);
    const [priority, setPriority] = useState('routine');
    const [payment_method, setPaymentMethodState] = useState('cash');
    const [clinicalNotes, setClinicalNotes] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // Print Modal State
    const [printModalOpen, setPrintModalOpen] = useState(false);
    const [printModalType, setPrintModalType] = useState(null); // 'receipt', 'report', 'tube_labels'
    const [generatingPdf, setGeneratingPdf] = useState(false);

    const handleSaveAsTemplate = async (itemId) => {
        try {
            // Get current value from state
            const currentValue = results[itemId]?.result_value;
            if (!currentValue) {
                enqueueSnackbar('Le résultat est vide', { variant: 'warning' });
                return;
            }
            await laboratoryAPI.saveTestAsTemplate(itemId, currentValue);
            enqueueSnackbar('Modèle de résultat enregistré pour ce test', { variant: 'success' });
            // Refresh order to get updated template for display
            fetchOrder();
        } catch (error) {
            enqueueSnackbar('Erreur lors de l\'enregistrement du modèle', { variant: 'error' });
        }
    };

    const handleTogglePrivilegeCard = async (enable, extra = {}) => {
        if (!order?.lab_invoice) return;
        setPrivilegeCardSaving(true);
        try {
            await invoicesAPI.togglePrivilegeCard(order.lab_invoice.id, { enable, ...extra });
            enqueueSnackbar(
                enable ? 'Réduction carte privilège appliquée' : 'Réduction carte privilège annulée',
                { variant: 'success' }
            );
            setAssociateCardDialogOpen(false);
            setAssociateCardNumber('');
            fetchOrder();
        } catch (error) {
            if (error.response?.status === 409 && error.response?.data?.needs_association) {
                setAssociateCardDialogOpen(true);
            } else {
                enqueueSnackbar(error.response?.data?.error || 'Erreur lors de la mise à jour de la carte privilège', { variant: 'error' });
            }
        } finally {
            setPrivilegeCardSaving(false);
        }
    };

    const handleConfirmAssociateCard = () => {
        handleTogglePrivilegeCard(true, {
            associate_card: true,
            privilege_card_number: associateCardNumber,
        });
    };

    // History Modal State
    const [historyModalOpen, setHistoryModalOpen] = useState(false);
    const [historyData, setHistoryData] = useState(null);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [selectedItem, setSelectedItem] = useState(null);

    // Payment Modal State
    const [paymentModalOpen, setPaymentModalOpen] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState('cash');

    // Carte Privilège — bascule manuelle depuis la commande labo
    const [privilegeCardSaving, setPrivilegeCardSaving] = useState(false);
    // Récapitulatif des prélèvements (qui a prélevé quoi, et à quelle heure)
    const [collectionsOpen, setCollectionsOpen] = useState(false);
    const [associateCardDialogOpen, setAssociateCardDialogOpen] = useState(false);
    const [associateCardNumber, setAssociateCardNumber] = useState('');

    // Tube Labels Quantity Modal
    const [tubeLabelsModalOpen, setTubeLabelsModalOpen] = useState(false);
    const [tubeLabelsQuantity, setTubeLabelsQuantity] = useState(1);

    // Test Configuration Modal State
    const [testModalOpen, setTestModalOpen] = useState(false);
    const [selectedTestForEdit, setSelectedTestForEdit] = useState(null);

    const handleEditTest = async (testId) => {
        try {
            const testData = await laboratoryAPI.getTest(testId);
            setSelectedTestForEdit(testData);
            setTestModalOpen(true);
        } catch (error) {
            enqueueSnackbar('Erreur lors du chargement des donnees du test', { variant: 'error' });
        }
    };

    const onTestSaved = (updatedData) => {
        // SURGICAL UPDATE: Update only the specific test/parameter in the local state
        if (updatedData && order) {
            setOrder(prevOrder => {
                const newItems = prevOrder.items.map(item => {
                    // If it's a test update (Simple Test)
                    if (updatedData.type === 'test' && item.lab_test === updatedData.id) {
                        return { 
                            ...item, 
                            result_unit: updatedData.unit,
                            reference_range: updatedData.simple_ref || item.reference_range,
                            lab_test_data: { 
                                ...item.lab_test_data, 
                                unit_of_measurement: updatedData.unit, 
                                normal_range_general: updatedData.simple_ref || item.lab_test_data.normal_range_general,
                                normal_range_male: updatedData.simple_ref || item.lab_test_data.normal_range_male,
                                normal_range_female: updatedData.simple_ref || item.lab_test_data.normal_range_female
                            }
                        };
                    }
                    // If it's a parameter update (Compound Test)
                    if (updatedData.type === 'parameter' && item.parameters) {
                        const newParams = item.parameters.map(p => {
                            if (p.id === updatedData.id) {
                                // Normalize empty strings to null
                                const norm = (v) => (v === '' || v === undefined) ? null : v;
                                return { 
                                    ...p, 
                                    unit: updatedData.unit,
                                    adult_ref_min_male: norm(updatedData.h_min), adult_ref_max_male: norm(updatedData.h_max),
                                    adult_ref_min_female: norm(updatedData.f_min), adult_ref_max_female: norm(updatedData.f_max),
                                    child_ref_min: norm(updatedData.c_min), child_ref_max: norm(updatedData.c_max),
                                    adult_ref_min_general: norm(updatedData.g_min), adult_ref_max_general: norm(updatedData.g_max)
                                };
                            }
                            return p;
                        });
                        return { ...item, parameters: newParams };
                    }
                    return item;
                });
                return { ...prevOrder, items: newItems };
            });
        } else {
            fetchOrder(); 
        }
        enqueueSnackbar('Configuration mise a jour', { variant: 'success' });
    };

    // WYSIWYG Expand Modal
    const [wysiwygModal, setWysiwygModal] = useState({
        open: false, itemId: null, field: null, label: '', value: ''
    });

    useEffect(() => {
        if (!isNewOrder) {
            fetchOrder();
        } else {
            fetchPatientsAndTests();
        }
    }, [id, isNewOrder]);

    const fetchPatientsAndTests = async () => {
        setLoading(true);
        try {
            const [patientsData, testsData] = await Promise.all([
                patientAPI.getPatients({ page_size: 1000 }),
                laboratoryAPI.getTests({ is_active: true, page_size: 1000 })
            ]);
            setPatients(Array.isArray(patientsData) ? patientsData : patientsData.results || []);
            setAvailableTests(Array.isArray(testsData) ? testsData : testsData.results || []);
        } catch (error) {
            console.error('Error fetching data:', error);
            enqueueSnackbar('Erreur de chargement des données', { variant: 'error' });
        } finally {
            setLoading(false);
        }
    };

    const fetchOrder = async () => {
        try {
            setLoading(true);
            const data = await laboratoryAPI.getOrder(id);
            setOrder(data);

            // Initialize results state
            const initialResults = {};
            const initialParamValues = {};
            if (data.items) {
                data.items.forEach(item => {
                    initialResults[item.id] = {
                        result_value: item.result_value || '',
                        technician_notes: item.technician_notes || ''
                    };
                    // Initialize structured parameter values from existing results
                    if (item.parameter_results && item.parameter_results.length > 0) {
                        initialParamValues[item.id] = {};
                        item.parameter_results.forEach(pv => {
                            initialParamValues[item.id][pv.parameter] = {
                                // « 96.3000 » (décimal du serveur) -> « 96.3 » : pas de zéros inutiles dans la saisie
                                result_numeric: pv.result_numeric !== null && pv.result_numeric !== undefined ? String(Number(pv.result_numeric)) : '',
                                result_text: pv.result_text || ''
                            };
                        });
                    }
                });
            }
            setResults(initialResults);
            setParameterValues(initialParamValues);

            // Initialize biologist diagnosis
            setBiologistDiagnosis(data.biologist_diagnosis || '');

        } catch (error) {
            console.error('Error fetching order:', error);
            enqueueSnackbar('Erreur de chargement', { variant: 'error' });
        } finally {
            setLoading(false);
        }
    };

    const handleResultChange = (itemId, field, value) => {
        setResults(prev => ({
            ...prev,
            [itemId]: {
                ...prev[itemId],
                [field]: value
            }
        }));
    };

    const handleParameterValueChange = (itemId, paramId, field, value) => {
        setParameterValues(prev => ({
            ...prev,
            [itemId]: {
                ...prev[itemId],
                [paramId]: {
                    ...(prev[itemId]?.[paramId] || {}),
                    [field]: value
                }
            }
        }));
    };

    /**
     * Compute H / L / H* / L* / N flag for a numeric value against a parameter's reference ranges.
     * Returns '' if value is empty.
     */
    const computeFlag = (numValue, param, patientGender, patientAge) => {
        if (numValue === '' || numValue === null || numValue === undefined) return '';
        const v = parseFloat(numValue);
        if (isNaN(v)) return '';

        const hasChildRef = (param.child_ref_min ?? null) !== null || (param.child_ref_max ?? null) !== null;
        const isChild = hasChildRef && patientAge !== null && patientAge !== undefined && patientAge <= (param.child_age_max_years || 17);

        let refMin, refMax;
        if (isChild) {
            refMin = param.child_ref_min;
            refMax = param.child_ref_max;
        } else if (patientGender === 'M') {
            refMin = param.adult_ref_min_male ?? param.adult_ref_min_general;
            refMax = param.adult_ref_max_male ?? param.adult_ref_max_general;
        } else if (patientGender === 'F') {
            refMin = param.adult_ref_min_female ?? param.adult_ref_min_general;
            refMax = param.adult_ref_max_female ?? param.adult_ref_max_general;
        } else {
            refMin = param.adult_ref_min_general;
            refMax = param.adult_ref_max_general;
        }

        if (param.critical_low !== null && param.critical_low !== undefined && v <= parseFloat(param.critical_low)) return 'L*';
        if (param.critical_high !== null && param.critical_high !== undefined && v >= parseFloat(param.critical_high)) return 'H*';
        if (refMin !== null && refMin !== undefined && v < parseFloat(refMin)) return 'L';
        if (refMax !== null && refMax !== undefined && v > parseFloat(refMax)) return 'H';
        return 'N';
    };

    const saveResults = async () => {
        const itemsToUpdate = Object.keys(results).map(itemId => {
            const entry = { item_id: itemId, ...results[itemId] };
            // Include structured parameter values if this is a compound test
            const pvMap = parameterValues[itemId];
            if (pvMap && Object.keys(pvMap).length > 0) {
                entry.parameter_values = Object.entries(pvMap)
                    .filter(([, val]) => val.result_numeric !== '' || val.result_text)
                    .map(([paramId, val]) => ({
                        parameter_id: paramId,
                        result_numeric: val.result_numeric !== '' ? val.result_numeric : null,
                        result_text: val.result_text || ''
                    }));
            }
            return entry;
        });

        const resultsData = {
            results: itemsToUpdate,
            biologist_diagnosis: biologistDiagnosis
        };

        try {
            await laboratoryAPI.enterResults(id, resultsData);
            enqueueSnackbar('Résultats enregistrés', { variant: 'success' });
            fetchOrder(); // Refresh to update status/flags
        } catch (error) {
            if (isOfflineError(error)) {
                const group = buildLabResultsGroup({ orderId: id, resultsData });
                await enqueueGroup(group);
                enqueueSnackbar('Résultats sauvegardés hors ligne. Synchronisation automatique dès reconnexion.', { variant: 'info' });
                return;
            }
            console.error('Error saving results:', error);
            enqueueSnackbar('Erreur de sauvegarde', { variant: 'error' });
        }
    };

    const finalizeOrder = async () => {
        try {
            const sansResultat = (order.items || []).filter(i => !itemHasResult(i));
            let message = "Voulez-vous valider ces résultats ? Cette action est définitive.";
            if (sansResultat.length > 0) {
                const noms = sansResultat
                    .map(i => "- " + (i.test_name || i.lab_test_data?.name || "Test"))
                    .join("\n");
                message = [
                    sansResultat.length + " test(s) n'ont aucun résultat saisi dans l'application :",
                    "",
                    noms,
                    "",
                    "Valider quand même ? (à faire si le résultat a été rendu autrement,",
                    "par exemple par le logiciel de l'automate)",
                ].join("\n");
            }
            if (!window.confirm(message)) return;

            await saveResults(); // Save first
            // Note: verification logic is handled by updateStatus('verify')
            await laboratoryAPI.updateStatus(id, { action: 'verify' });
            enqueueSnackbar('Résultats validés', { variant: 'success' });
            fetchOrder(); // Refresh to update status
        } catch (error) {
            console.error('Error validating:', error);
            enqueueSnackbar('Erreur de validation', { variant: 'error' });
        }
    };

    const invalidateOrder = async () => {
        try {
            if (!window.confirm('Remettre cette commande en analyse ? Les résultats déjà saisis sont conservés mais dé-vérifiés, et pourront être modifiés à nouveau.')) return;

            await laboratoryAPI.updateStatus(id, { action: 'invalidate' });
            enqueueSnackbar('Commande remise en analyse', { variant: 'success' });
            fetchOrder();
        } catch (error) {
            console.error('Error invalidating:', error);
            enqueueSnackbar('Erreur lors de la remise en analyse', { variant: 'error' });
        }
    };

    const handleStatusUpdate = async (action) => {
        try {
            await laboratoryAPI.updateStatus(id, { action });
            enqueueSnackbar('Statut mis à jour', { variant: 'success' });
            fetchOrder();
        } catch (error) {
            console.error('Error updating status:', error);
            enqueueSnackbar('Erreur de mise à jour', { variant: 'error' });
        }
    };

    const handleCollectItem = async (itemId) => {
        setCollectingItemId(itemId);
        try {
            await laboratoryAPI.collectItem(itemId);
            enqueueSnackbar('Test prélevé', { variant: 'success' });
            fetchOrder();
        } catch (error) {
            console.error('Error collecting item:', error);
            enqueueSnackbar('Erreur lors du prélèvement', { variant: 'error' });
        } finally {
            setCollectingItemId(null);
        }
    };

    const handleVerifyItem = async (item) => {
        const action = item.result_verified_at ? 'unverify' : 'verify';
        setVerifyingItemId(item.id);
        try {
            await laboratoryAPI.verifyItem(item.id, action);
            enqueueSnackbar(action === 'verify' ? 'Résultat validé' : 'Validation annulée', { variant: 'success' });
            fetchOrder();
        } catch (error) {
            console.error('Error verifying item:', error);
            enqueueSnackbar(error.response?.data?.error || 'Erreur lors de la validation', { variant: 'error' });
        } finally {
            setVerifyingItemId(null);
        }
    };

    const handleResetItemCollection = async (item) => {
        if (!window.confirm(`Renvoyer "${item.test_name}" au prélèvement ? Le prélèvement et le résultat déjà saisi (le cas échéant) seront effacés.`)) return;
        setCollectingItemId(item.id);
        try {
            await laboratoryAPI.resetItemCollection(item.id);
            enqueueSnackbar('Test renvoyé au prélèvement', { variant: 'success' });
            fetchOrder();
        } catch (error) {
            console.error('Error resetting item collection:', error);
            enqueueSnackbar(error.response?.data?.error || 'Erreur lors du renvoi au prélèvement', { variant: 'error' });
        } finally {
            setCollectingItemId(null);
        }
    };

    const handlePrintItem = async (item) => {
        setPrintingItemId(item.id);
        try {
            const blob = await laboratoryAPI.getResultsPDF(id, { item_id: item.id });
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `resultat-${item.test_code || item.test_name}-${order.order_number}.pdf`);
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
        } catch (error) {
            console.error('Error printing item result:', error);
            enqueueSnackbar('Erreur lors de la génération du PDF', { variant: 'error' });
        } finally {
            setPrintingItemId(null);
        }
    };

    const handleOpenPrintModal = (type) => {
        if (type === 'tube_labels') {
            setTubeLabelsModalOpen(true);
            return;
        }
        setPrintModalType(type);
        setPrintModalOpen(true);
    };

    const handlePrintAction = async (action) => {
        if (!printModalType) return;

        setGeneratingPdf(true);
        try {
            let blob;
            let filename;

            if (printModalType === 'report') {
                blob = await laboratoryAPI.getResultsPDF(id);
                filename = `lab_result_${order.order_number}.pdf`;
            } else if (printModalType === 'receipt') {
                blob = await laboratoryAPI.getReceiptPDF(id);
                filename = `recu_labo_${order.order_number}.pdf`;
            } else if (printModalType === 'tube_labels' || (!printModalType && tubeLabelsModalOpen)) {
                blob = await laboratoryAPI.getTubeLabelsPDF(id, { quantity: tubeLabelsQuantity });
                filename = `etiquettes_tubes_${order.order_number}.pdf`;
            }

            if (action === 'download') {
                const url = window.URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.setAttribute('download', filename);
                document.body.appendChild(link);
                link.click();
                link.remove();
                setTimeout(() => window.URL.revokeObjectURL(url), 100);
            } else if (action === 'preview' || action === 'print') {
                const url = window.URL.createObjectURL(blob);
                const printWindow = window.open(url, '_blank');

                if (printWindow && action === 'print') {
                    printWindow.onload = () => {
                        printWindow.print();
                    };
                }
            }

            setPrintModalOpen(false);
        } catch (error) {
            console.error('Error handling print action:', error);
            enqueueSnackbar('Erreur lors de la génération du document', { variant: 'error' });
        } finally {
            setGeneratingPdf(false);
        }
    };

    const handleGenerateInvoice = async () => {
        try {
            enqueueSnackbar('Génération de la facture...', { variant: 'info' });
            const response = await laboratoryAPI.generateInvoice(id);
            enqueueSnackbar(`Facture ${response.invoice_number} créée avec succès!`, { variant: 'success' });
            // Recharger les données de la commande pour afficher la facture
            fetchOrder();
        } catch (error) {
            console.error('Error generating invoice:', error);
            const errorMsg = error.response?.data?.error || 'Erreur lors de la génération de la facture';
            enqueueSnackbar(errorMsg, { variant: 'error' });
        }
    };

    const handleMarkInvoicePaid = async () => {
        if (!order.lab_invoice) return;

        try {
            const paymentData = {
                payment_date: new Date().toISOString().split('T')[0],
                payment_method: paymentMethod,
                notes: `Paiement pour commande labo ${order.order_number}`
            };
            await invoicesAPI.markPaid(order.lab_invoice.id, paymentData);
            enqueueSnackbar('Facture marquée comme payée', { variant: 'success' });
            setPaymentModalOpen(false);
            fetchOrder(); // Refresh to update invoice status
        } catch (error) {
            console.error('Error marking invoice as paid:', error);
            enqueueSnackbar('Erreur lors du marquage de la facture', { variant: 'error' });
        }
    };

    const handleShowHistory = async (item) => {
        setSelectedItem(item);
        setHistoryModalOpen(true);
        setLoadingHistory(true);

        try {
            const data = await laboratoryAPI.getItemHistory(item.id);
            setHistoryData(data);
        } catch (error) {
            console.error('Error loading history:', error);
            enqueueSnackbar('Erreur de chargement de l\'historique', { variant: 'error' });
        } finally {
            setLoadingHistory(false);
        }
    };

    const handleCloseHistory = () => {
        setHistoryModalOpen(false);
        setHistoryData(null);
        setSelectedItem(null);
    };

    // ─── WYSIWYG modal helpers ───────────────────────────────────────────────
    const openWysiwygModal = (itemId, field, label) => {
        const currentValue =
            field === 'biologist_diagnosis'
                ? biologistDiagnosis
                : (results[itemId]?.[field] || '');
        setWysiwygModal({ open: true, itemId, field, label, value: currentValue });
    };

    const handleModalChange = (newValue) => {
        setWysiwygModal(prev => ({ ...prev, value: newValue }));
    };

    const saveAndCloseModal = () => {
        const { itemId, field, value } = wysiwygModal;
        if (field === 'biologist_diagnosis') {
            setBiologistDiagnosis(value);
        } else {
            handleResultChange(itemId, field, value);
        }
        setWysiwygModal({ open: false, itemId: null, field: null, label: '', value: '' });
    };


    const handleCreateOrder = async () => {
        if (!selectedPatient) {
            enqueueSnackbar('Veuillez sélectionner un patient', { variant: 'warning' });
            return;
        }
        if (selectedTests.length === 0) {
            enqueueSnackbar('Veuillez sélectionner au moins un test', { variant: 'warning' });
            return;
        }

        setSubmitting(true);
        try {
            const orderData = {
                patient_id: selectedPatient.id,
                tests_data: selectedTests.map(t => ({
                    test_id: t.id,
                    discount: parseFloat(t.discount) || 0
                })),
                priority: priority,
                payment_method: payment_method,
                clinical_notes: clinicalNotes
            };

            const newOrder = await laboratoryAPI.createOrder(orderData);
            enqueueSnackbar('Commande créée avec succès', { variant: 'success' });

            navigate(`/healthcare/laboratory/${newOrder.id}/dispatch`);
        } catch (error) {
            console.error('Error creating order:', error);
            enqueueSnackbar('Erreur lors de la création de la commande', { variant: 'error' });
        } finally {
            setSubmitting(false);
        }
    };

    const handleTestToggle = (test) => {
        const exists = selectedTests.find(t => t.id === test.id);
        if (exists) {
            setSelectedTests(selectedTests.filter(t => t.id !== test.id));
        } else {
            // Initialize with default test discount
            setSelectedTests([...selectedTests, { ...test, discount: test.discount || 0 }]);
        }
    };

    const handleDiscountChange = (testId, newDiscount) => {
        setSelectedTests(prev => prev.map(t => 
            t.id === testId ? { ...t, discount: newDiscount } : t
        ));
    };

    const getTotalPrice = () => {
        const testsTotal = selectedTests.reduce((sum, test) => {
            const price = parseFloat(test.price) || 0;
            const discount = parseFloat(test.discount) || 0;
            return sum + (price - discount);
        }, 0);
        return testsTotal + 500; // Kit fee
    };

    if (loading) return <Typography>Chargement...</Typography>;
    if (!order && !isNewOrder) return <Typography>Commande introuvable</Typography>;

    // Handle new order creation
    if (isNewOrder) {
        return (
            <Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3, alignItems: 'center' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <Button startIcon={<ArrowBackIcon />} onClick={() => navigate(-1)} sx={{ mr: 2 }}>
                            Retour
                        </Button>
                        <Typography variant="h4" component="h1" sx={{ fontWeight: 600 }}>
                            Nouvelle Commande de Laboratoire
                        </Typography>
                    </Box>
                    <Button
                        variant="contained"
                        color="primary"
                        startIcon={<SaveIcon />}
                        onClick={handleCreateOrder}
                        disabled={submitting || !selectedPatient || selectedTests.length === 0}
                    >
                        {submitting ? 'Création...' : 'Créer la commande'}
                    </Button>
                </Box>

                <Grid container spacing={3}>
                    {/* Patient Selection */}
                    <Grid item xs={12} md={6}>
                        <Card>
                            <CardContent>
                                <Typography variant="h6" gutterBottom>Informations Patient</Typography>
                                <Autocomplete
                                    options={patients}
                                    getOptionLabel={(option) => `${option.name} ${option.patient_number ? `(${option.patient_number})` : ''}`}
                                    value={selectedPatient}
                                    onChange={(e, newValue) => setSelectedPatient(newValue)}
                                    renderInput={(params) => (
                                        <TextField
                                            {...params}
                                            label="Sélectionner un patient"
                                            required
                                            fullWidth
                                        />
                                    )}
                                    sx={{ mb: 2 }}
                                />

                                {selectedPatient && (
                                    <Box sx={{ p: 2, bgcolor: 'background.default', borderRadius: 1 }}>
                                        <Typography variant="body2"><strong>Nom:</strong> {selectedPatient.name}</Typography>
                                        <Typography variant="body2"><strong>Âge :</strong> {selectedPatient.age || '—'}</Typography>
                                        <Typography variant="body2"><strong>Sexe :</strong> {({ M: 'Homme', F: 'Femme' })[selectedPatient.gender] || selectedPatient.gender || '—'}</Typography>
                                        {selectedPatient.patient_number && (
                                            <Typography variant="body2"><strong>N° Patient:</strong> {selectedPatient.patient_number}</Typography>
                                        )}
                                    </Box>
                                )}
                            </CardContent>
                        </Card>
                    </Grid>

                    {/* Order Details */}
                    <Grid item xs={12} md={6}>
                        <Card>
                            <CardContent>
                                <Typography variant="h6" gutterBottom>Détails de la Commande</Typography>

                                <FormControl fullWidth sx={{ mb: 2 }}>
                                    <InputLabel>Priorité</InputLabel>
                                    <Select
                                        value={priority}
                                        label="Priorité"
                                        onChange={(e) => setPriority(e.target.value)}
                                    >
                                        <MenuItem value="routine">Routine</MenuItem>
                                        <MenuItem value="urgent">Urgent</MenuItem>
                                        <MenuItem value="stat">STAT (Immédiat)</MenuItem>
                                    </Select>
                                </FormControl>

                                <FormControl fullWidth sx={{ mb: 2 }}>
                                    <InputLabel>Mode de paiement</InputLabel>
                                    <Select
                                        value={payment_method}
                                        label="Mode de paiement"
                                        onChange={(e) => setPaymentMethodState(e.target.value)}
                                    >
                                        <MenuItem value="cash">Espèces</MenuItem>
                                        <MenuItem value="mobile_money">Mobile Money</MenuItem>
                                        <MenuItem value="card">Carte Bancaire</MenuItem>
                                        <MenuItem value="insurance">Assurance</MenuItem>
                                        <MenuItem value="other">Autre</MenuItem>
                                    </Select>
                                </FormControl>

                                <TextField
                                    fullWidth
                                    multiline
                                    rows={4}
                                    label="Notes cliniques"
                                    value={clinicalNotes}
                                    onChange={(e) => setClinicalNotes(e.target.value)}
                                    placeholder="Informations pertinentes pour le laboratoire..."
                                />
                            </CardContent>
                        </Card>
                    </Grid>

                    {/* Test Selection */}
                    <Grid item xs={12}>
                        <Card>
                            <CardContent>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                                    <Typography variant="h6">Sélection des Tests</Typography>
                                    <Chip
                                        label={`${selectedTests.length} test(s) sélectionné(s)`}
                                        color="primary"
                                        variant="outlined"
                                    />
                                </Box>

                                <TableContainer component={Paper} elevation={0} sx={{ borderRadius: 1.5, border: '1px solid', borderColor: 'divider' }}>
                                    <Table>
                                        <TableHead>
                                            <TableRow>
                                                <TableCell padding="checkbox">Sélection</TableCell>
                                                <TableCell>Code</TableCell>
                                                <TableCell>Examen</TableCell>
                                                <TableCell>Catégorie</TableCell>
                                                <TableCell>Réduction</TableCell>
                                                <TableCell>À jeun requis</TableCell>
                                                <TableCell>Délai estimé</TableCell>
                                            </TableRow>
                                        </TableHead>
                                        <TableBody>
                                            {availableTests.map((test) => {
                                                const isSelected = selectedTests.some(t => t.id === test.id);
                                                return (
                                                    <TableRow
                                                        key={test.id}
                                                        hover
                                                        selected={isSelected}
                                                        onClick={() => handleTestToggle(test)}
                                                        sx={{ cursor: 'pointer' }}
                                                    >
                                                        <TableCell padding="checkbox">
                                                            <Checkbox checked={isSelected} />
                                                        </TableCell>
                                                        <TableCell>{test.test_code}</TableCell>
                                                        <TableCell><strong>{test.name}</strong></TableCell>
                                                        <TableCell>{test.category_name || '-'}</TableCell>
                                                        <TableCell>{formatCurrency(test.price)}</TableCell>
                                                        <TableCell onClick={(e) => e.stopPropagation()}>
                                                            {isSelected ? (
                                                                <TextField
                                                                    size="small"
                                                                    type="number"
                                                                    value={selectedTests.find(t => t.id === test.id).discount || 0}
                                                                    onChange={(e) => handleDiscountChange(test.id, e.target.value)}
                                                                    sx={{ width: 100 }}
                                                                />
                                                            ) : (
                                                                <Typography variant="body2" color="text.secondary">
                                                                    {formatCurrency(test.discount || 0)}
                                                                </Typography>
                                                            )}
                                                        </TableCell>
                                                        <TableCell>
                                                            {test.fasting_required ? (
                                                                <Chip label="Oui" size="small" color="warning" />
                                                            ) : (
                                                                <Chip label="Non" size="small" />
                                                            )}
                                                        </TableCell>
                                                        <TableCell>{test.estimated_turnaround_hours}h</TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                            {availableTests.length === 0 && (
                                                <TableRow>
                                                    <TableCell colSpan={7} align="center">
                                                        <Typography color="text.secondary">Aucun test disponible</Typography>
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                        </TableBody>
                                    </Table>
                                </TableContainer>

                                {/* Summary */}
                                {selectedTests.length > 0 && (
                                    <Box sx={{ mt: 3, p: 2, bgcolor: 'primary.50', borderRadius: 1.5 }}>
                                        <Grid container spacing={2}>
                                            <Grid item xs={12} sm={4}>
                                                <Typography variant="body2" color="text.secondary">Tests sélectionnés</Typography>
                                                <Typography variant="h6">{selectedTests.length}</Typography>
                                            </Grid>
                                            <Grid item xs={12} sm={4}>
                                                <Typography variant="body2" color="text.secondary">Kit de prélèvement</Typography>
                                                <Typography variant="h6">500 FCFA</Typography>
                                            </Grid>
                                            <Grid item xs={12} sm={4}>
                                                <Typography variant="body2" color="text.secondary">Prix total estimé</Typography>
                                                <Typography variant="h6">{formatCurrency(getTotalPrice())}</Typography>
                                            </Grid>
                                        </Grid>
                                    </Box>
                                )}
                            </CardContent>
                        </Card>
                    </Grid>
                </Grid>
            </Box>
        );
    }

    // item.has_result n'est jamais sérialisé (ni côté liste ni côté détail) — c'est une
    // propriété calculée côté modèle, jamais renvoyée en JSON. On la reconstruit ici à partir
    // des champs reçus, même règle que LabOrderItem.has_result côté backend.
    const itemHasResult = (item) => !!item.result_value
        || (item.result_numeric !== null && item.result_numeric !== undefined)
        || (item.parameter_results?.length > 0);

    // Résultat tapé mais pas encore enregistré : « Valider » est alors proposé aussi
    const hasEnteredResult = Object.values(results || {}).some(r => r && String(r.result_value || '').replace(/<[^>]*>/g, '').trim())
        || Object.values(parameterValues || {}).some(p => Object.values(p || {}).some(v => v && ((v.result_numeric !== '' && v.result_numeric != null) || v.result_text)));

    // Etat propre a CHAQUE examen, independant du statut global de la commande :
    // depuis que la saisie est independante par test, le statut de la commande
    // ne dit plus ce qu'il reste a faire sur une ligne donnee.
    const getItemState = (item) => {
        if (item.result_verified_at) return 'verified';
        if (itemHasResult(item)) return 'resulted';
        if (item.sample_collected_at) return 'collected';
        return 'pending';
    };
    const itemStateStyle = (item) => ITEM_STATES[getItemState(item)];

    // canEdit (niveau commande) : utilisé pour les actions globales (bouton Enregistrer,
    // diagnostic du biologiste). La saisie par test elle-même utilise `itemEditable`
    // (calculé par item dans la boucle plus bas) : chaque test est indépendant, plus
    // besoin d'attendre que TOUS les tests de la commande soient prélevés.
    // Comme pour itemEditable : ne pas se fier uniquement à sample_collected_at (souvent
    // jamais renseigné en pratique) — si la commande a déjà dépassé "pending" (ex: déjà
    // "en cours d'analyse"), Enregistrer doit rester disponible même si aucun item n'a
    // individuellement de sample_collected_at (bug réel constaté : commande TANGA DOLLY,
    // status='in_progress', bouton Enregistrer invisible car ce test précis n'avait jamais
    // été marqué "prélevé").
    const canEdit = !['cancelled', 'results_delivered'].includes(order.status)
        && (order.status !== 'pending'
            || (order.items || []).some(item => !!item.sample_collected_at || itemHasResult(item)));
    // Validation individuelle verrouillée une fois les résultats remis (ou commande annulée)
    const verifyLocked = ['results_delivered', 'cancelled'].includes(order.status);

    const handleDeleteOrder = async () => {
        try {
            await laboratoryAPI.deleteOrder(order.id);
            enqueueSnackbar('Commande supprimée', { variant: 'success' });
            navigate('/healthcare/laboratory');
        } catch {
            enqueueSnackbar('Erreur lors de la suppression', { variant: 'error' });
        }
        setDeleteDialogOpen(false);
    };

    return (
        <Box>
            {/* Header */}
            <Box sx={{ mb: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                    <IconButton size="small" onClick={() => navigate(-1)} title="Retour">
                        <ArrowBackIcon fontSize="small" />
                    </IconButton>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="caption" color="text.secondary" component="div">Demande d'analyses</Typography>
                        <Typography component="h2" sx={{ fontWeight: 600, fontSize: { xs: '1.125rem', sm: '1.25rem' }, lineHeight: 1.3 }}>
                            {order.order_number}
                        </Typography>
                    </Box>
                    {order.is_subcontracted && (
                        <Chip
                            label={isMobile ? 'Sous-traité' : `Sous-traité — ${order.subcontractor_name || 'Laboratoire externe'}`}
                            variant="outlined"
                            size="small"
                        />
                    )}
                </Box>
                {/* Actions : documents regroupés dans un menu, actions du flux visibles */}
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                    {!isNewOrder && (
                        <>
                            <Button
                                variant="outlined"
                                color="inherit"
                                startIcon={<PrintIcon />}
                                endIcon={<ArrowDownIcon />}
                                onClick={(e) => setDocsMenuAnchor(e.currentTarget)}
                                size="small"
                                sx={{ borderColor: 'divider' }}
                            >
                                Documents
                            </Button>
                            <Menu anchorEl={docsMenuAnchor} open={Boolean(docsMenuAnchor)} onClose={() => setDocsMenuAnchor(null)}>
                                {order.status === 'in_progress' && (
                                    <MenuItem data-testid="lab-detail-btn-report-provisional" onClick={() => { setDocsMenuAnchor(null); handleOpenPrintModal('report'); }}>
                                        <ListItemIcon><PdfIcon fontSize="small" /></ListItemIcon>Rapport provisoire
                                    </MenuItem>
                                )}
                                {['completed', 'results_ready', 'results_delivered'].includes(order.status) && (
                                    <MenuItem data-testid="lab-detail-btn-report" onClick={() => { setDocsMenuAnchor(null); handleOpenPrintModal('report'); }}>
                                        <ListItemIcon><PdfIcon fontSize="small" /></ListItemIcon>Compte rendu complet
                                    </MenuItem>
                                )}
                                <MenuItem data-testid="lab-detail-btn-receipt" onClick={() => { setDocsMenuAnchor(null); handleOpenPrintModal('receipt'); }}>
                                    <ListItemIcon><ReceiptIcon fontSize="small" /></ListItemIcon>Reçu
                                </MenuItem>
                                <MenuItem onClick={() => { setDocsMenuAnchor(null); setCollectionsOpen(true); }}>
                                    <ListItemIcon><ScheduleIcon fontSize="small" /></ListItemIcon>Heures de prélèvement
                                </MenuItem>
                                <MenuItem data-testid="lab-detail-btn-labels" onClick={() => { setDocsMenuAnchor(null); handleOpenPrintModal('tube_labels'); }}>
                                    <ListItemIcon><QrCodeIcon fontSize="small" /></ListItemIcon>Étiquettes des tubes
                                </MenuItem>
                                {order.lab_invoice && (
                                    <MenuItem onClick={() => { setDocsMenuAnchor(null); navigate(`/invoices/${order.lab_invoice.id}`); }}>
                                        <ListItemIcon><InvoiceIcon fontSize="small" /></ListItemIcon>Voir la facture
                                    </MenuItem>
                                )}
                                {isAdmin && <Divider />}
                                {isAdmin && (
                                    <MenuItem onClick={() => { setDocsMenuAnchor(null); setDeleteDialogOpen(true); }} sx={{ color: 'error.main' }}>
                                        <ListItemIcon><DeleteIcon fontSize="small" color="error" /></ListItemIcon>Supprimer la demande
                                    </MenuItem>
                                )}
                            </Menu>
                        </>
                    )}

                    {/* Workflow Actions — le prélèvement se fait maintenant test par test
                        (ou "Tout prélever") dans la section dédiée plus bas */}
                    {order.status === 'sample_collected' && (
                        <Button
                            data-testid="lab-detail-btn-analyze"
                            variant="contained"
                            startIcon={<ScienceIcon />}
                            onClick={() => handleStatusUpdate('start_processing')}
                            size="small"
                        >
                            Analyser
                        </Button>
                    )}

                    {canEdit && ['in_progress', 'completed', 'results_ready'].includes(order.status) && (
                        <Button data-testid="lab-detail-btn-save-results" variant="outlined" startIcon={<SaveIcon />} onClick={saveResults} size="small">
                            Enregistrer
                        </Button>
                    )}

                    {/* "Valider" reste disponible meme si des tests n'ont pas de resultat
                        saisi dans l'application : certains examens (NFS...) sont rendus par
                        le logiciel de l'automate, et il arrive qu'on doive cloturer une
                        commande sans avoir tout rempli ni tout preleve. Les tests vides sont
                        listes dans la confirmation avant validation. */}
                    {(order.items?.length > 0) && !verifyLocked && order.status !== 'pending' && order.status !== 'results_ready'
                        && ((order.items || []).some(itemHasResult) || hasEnteredResult) && (
                        <Button data-testid="lab-detail-btn-validate-results" variant="contained" startIcon={<VerifyIcon />} onClick={finalizeOrder} size="small">
                            Valider
                        </Button>
                    )}

                    {order.status === 'results_ready' && (
                        <Button
                            variant="contained"
                            color="primary"
                            startIcon={<SendIcon />}
                            onClick={() => handleStatusUpdate('deliver')}
                            size="small"
                        >
                            {isMobile ? 'Remettre' : 'Remettre les résultats'}
                        </Button>
                    )}

                    {['results_ready', 'results_delivered'].includes(order.status) && (
                        <Button variant="text" color="inherit" onClick={invalidateOrder} size="small">
                            Remettre en analyse
                        </Button>
                    )}
                </Box>
            </Box>

            <Grid container spacing={2} sx={{ mb: 2 }}>
                <Grid item xs={12} md={4}>
                    <Card variant="outlined" sx={{ height: '100%' }}>
                        <CardContent>
                            <Typography variant="caption" color="text.secondary" display="block">Patient</Typography>
                            <Typography
                                variant="body1" fontWeight="bold"
                                sx={{ cursor: 'pointer', width: 'fit-content', '&:hover': { textDecoration: 'underline' } }}
                                onClick={() => navigate(`/healthcare/patients/${order.patient}`)}
                            >
                                {order.patient_name}
                            </Typography>
                            <Typography variant="body2">{[formatAge(order.patient_date_of_birth, order.patient_age), ({ M: 'Homme', F: 'Femme' })[order.patient_gender] || order.patient_gender].filter(Boolean).join(' / ')}</Typography>
                            {order.prescriber_name && (
                                <>
                                    <Divider sx={{ my: 1 }} />
                                    <Typography variant="caption" color="text.secondary">
                                        {order.prescriber_pricing_mode === 'subcontract' ? 'Prescripteur sous-traitant' : 'Prescripteur'}
                                    </Typography>
                                    <Typography variant="body2">{order.prescriber_name}</Typography>
                                </>
                            )}
                        </CardContent>
                    </Card>
                </Grid>
                <Grid item xs={12} md={8}>
                    <Card variant="outlined" sx={{ height: '100%' }}>
                        <CardContent>
                            <Grid container spacing={2}>
                                <Grid item xs={6}>
                                    <Typography variant="caption" color="text.secondary">Statut</Typography>
                                    <Box sx={{ mt: 0.5 }}>
                                        <Chip size="small" label={getStatusLabel(order.status)} color={getStatusColor(order.status)} variant="outlined" />
                                    </Box>
                                </Grid>
                                <Grid item xs={6}>
                                    <Typography variant="caption" color="text.secondary">Priorité</Typography>
                                    <Box sx={{ mt: 0.5 }}>
                                        <Chip size="small" label={getPriorityLabel(order.priority)} color={getPriorityColor(order.priority)} variant="outlined" />
                                    </Box>
                                </Grid>
                                {/* Timestamps des étapes du workflow */}
                                {(order.sample_collected_at || order.results_completed_at || order.results_verified_at) && (
                                    <Grid item xs={12}>
                                        <Typography variant="caption" color="text.secondary" fontWeight="700" display="block" mb={0.5}>
                                            Horodatage des étapes
                                        </Typography>
                                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, pl: 1, borderLeft: '2px solid', borderColor: 'divider' }}>
                                            <Box display="flex" alignItems="baseline" gap={1}>
                                                <Typography variant="caption" color="text.secondary" sx={{ minWidth: 130 }}>Commande créée</Typography>
                                                <Typography variant="body2" fontWeight="600">
                                                    {formatDate(order.order_date || order.created_at)} {formatTime(order.order_date || order.created_at)}
                                                </Typography>
                                            </Box>
                                            {order.sample_collected_at && (
                                                <Box display="flex" alignItems="baseline" gap={1}>
                                                    <Typography variant="caption" color="text.secondary" sx={{ minWidth: 130 }}>Prélevé le</Typography>
                                                    <Typography variant="body2" fontWeight="600">
                                                        {formatDate(order.sample_collected_at)} à {formatTime(order.sample_collected_at)}
                                                        {order.sample_collected_by_name && (
                                                            <Typography component="span" variant="body2" color="text.secondary"> — {order.sample_collected_by_name}</Typography>
                                                        )}
                                                    </Typography>
                                                </Box>
                                            )}
                                            {order.results_completed_at && (
                                                <Box display="flex" alignItems="baseline" gap={1}>
                                                    <Typography variant="caption" color="text.secondary" sx={{ minWidth: 130 }}>Résultats saisis le</Typography>
                                                    <Typography variant="body2" fontWeight="600">
                                                        {formatDate(order.results_completed_at)} à {formatTime(order.results_completed_at)}
                                                        {order.results_entered_by_name && (
                                                            <Typography component="span" variant="body2" color="text.secondary"> — {order.results_entered_by_name}</Typography>
                                                        )}
                                                    </Typography>
                                                </Box>
                                            )}
                                            {order.results_verified_at && (
                                                <Box display="flex" alignItems="baseline" gap={1}>
                                                    <Typography variant="caption" color="text.secondary" sx={{ minWidth: 130 }}>Validé le</Typography>
                                                    <Typography variant="body2" fontWeight="600">
                                                        {formatDate(order.results_verified_at)} à {formatTime(order.results_verified_at)}
                                                        {order.results_verified_by_name && (
                                                            <Typography component="span" variant="body2" color="text.secondary"> — {order.results_verified_by_name}</Typography>
                                                        )}
                                                    </Typography>
                                                </Box>
                                            )}
                                        </Box>
                                    </Grid>
                                )}
                                {order.clinical_notes && (
                                    <Grid item xs={12}>
                                        <Alert severity="info" sx={{ mt: 1 }}>
                                            <strong>Renseignements cliniques :</strong> {order.clinical_notes}
                                        </Alert>
                                    </Grid>
                                )}
                            </Grid>
                        </CardContent>
                    </Card>
                </Grid>
            </Grid>

            {/* Workflow Progress Stepper */}
            {order.status !== 'cancelled' ? (
                isMobile ? (
                    <Box sx={{ mb: 2, display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight="600">Statut :</Typography>
                        <Chip label={getStatusLabel(order.status)} color={getStatusColor(order.status)} size="small" sx={{ fontWeight: 600 }} />
                        <Typography variant="caption" color="text.secondary">étape {getActiveStep(order.status) + 1}/{WORKFLOW_STEPS.length}</Typography>
                    </Box>
                ) : (
                    <Card variant="outlined" sx={{ mb: 2 }}>
                        <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
                            <Stepper activeStep={getActiveStep(order.status)} alternativeLabel>
                                {WORKFLOW_STEPS.map((step) => (
                                    <Step key={step.status} completed={getActiveStep(order.status) > WORKFLOW_STEPS.findIndex(s => s.status === step.status)}>
                                        <StepLabel>{step.label}</StepLabel>
                                    </Step>
                                ))}
                            </Stepper>
                        </CardContent>
                    </Card>
                )
            ) : (
                <Alert severity="error" sx={{ mb: 3 }}>
                    Cette commande a été annulée.
                </Alert>
            )}

            {/* Prélèvement par test — prélèvement partiel possible */}
            {order.status === 'pending' && (order.items?.length > 0) && (() => {
                const collectedCount = order.items.filter(it => it.sample_collected_at).length;
                const totalCount = order.items.length;
                return (
                    <Card variant="outlined" sx={{ mb: 2 }}>
                        <CardContent>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
                                <Typography variant="body2" fontWeight={600}>
                                    Prélèvement par test ({collectedCount}/{totalCount})
                                </Typography>
                                {collectedCount < totalCount && (
                                    <Button
                                        variant="contained" size="small"
                                        startIcon={<ColorizeIcon />}
                                        onClick={() => handleStatusUpdate('collect_sample')}
                                    >
                                        Tout prélever
                                    </Button>
                                )}
                            </Box>
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                                {order.items.map(item => (
                                    <Box key={item.id} sx={{
                                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                        py: 0.75, px: 1, borderRadius: 1,
                                        border: '1px solid', borderColor: 'divider'
                                    }}>
                                        <Typography variant="body2" fontWeight={600}>{item.test_name}</Typography>
                                        {item.sample_collected_at ? (
                                            <Chip
                                                size="small" color="success" variant="outlined"
                                                label={`Prélevé à ${formatTime(item.sample_collected_at)}`}
                                            />
                                        ) : (
                                            <Button
                                                size="small" variant="outlined"
                                                disabled={collectingItemId === item.id}
                                                startIcon={collectingItemId === item.id ? <CircularProgress size={14} /> : <ColorizeIcon fontSize="small" />}
                                                onClick={() => handleCollectItem(item.id)}
                                            >
                                                Prélever
                                            </Button>
                                        )}
                                    </Box>
                                ))}
                            </Box>
                        </CardContent>
                    </Card>
                );
            })()}

            {/* Workflow guidance message */}
            {order.status === 'pending' && (order.items || []).some(it => !it.sample_collected_at) && (
                <Alert severity="info" sx={{ mb: 2 }}>
                    Prélevez chaque test (ou « Tout prélever ») : un test devient saisissable dès qu'il est prélevé.
                </Alert>
            )}
            {order.status === 'sample_collected' && (
                <Alert severity="info" sx={{ mb: 2 }}>
                    Échantillons prélevés : cliquez sur « Analyser » pour commencer la saisie des résultats.
                </Alert>
            )}
            {order.status === 'in_progress' && (
                <Alert severity="info" sx={{ mb: 2 }}>
                    Analyse en cours : saisissez les résultats ci-dessous, puis « Enregistrer » ou « Valider ».
                </Alert>
            )}
            {order.status === 'completed' && (
                <Alert severity="info" sx={{ mb: 2 }}>
                    Résultats saisis : vous pouvez encore les modifier, puis « Valider » pour les finaliser.
                </Alert>
            )}
            {order.status === 'results_ready' && (
                <Alert severity="success" sx={{ mb: 2 }}>
                    Résultats validés : « Remettre les résultats » quand le patient les récupère, ou « Remettre en analyse » pour corriger.
                </Alert>
            )}
            {order.status === 'results_delivered' && (
                <Alert severity="info" sx={{ mb: 2 }}>
                    Résultats remis au patient. Cette commande est terminée.
                </Alert>
            )}

            {isMobile && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5, textAlign: 'center' }}>
                    ← Faites glisser le tableau pour voir toutes les colonnes →
                </Typography>
            )}
            <TableContainer component={Paper} elevation={0} sx={{ borderRadius: 1.5, mb: 3, overflowX: 'auto' }}>
                <Table size={isMobile ? 'small' : 'medium'}>
                    <TableHead>
                        <TableRow>
                            <TableCell>EXAMEN / TEST</TableCell>
                            <TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>CATÉGORIE</TableCell>
                            <TableCell width="25%">RÉSULTAT</TableCell>
                            <TableCell>UNITÉS</TableCell>
                            <TableCell>VALEURS DE RÉFÉRENCE</TableCell>
                            <TableCell>NOTES</TableCell>
                            <TableCell>FLAG</TableCell>
                            <TableCell width="80px">ACTIONS</TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {order.items?.map((item) => {
                            const patientGender = order.patient_gender;
                            const patientAge = order.patient_age ?? order.patient?.age ?? null;
                            // Indépendant par test : ce test précis est modifiable dès qu'IL a
                            // été prélevé, peu importe l'état des autres tests de la commande.
                            // MAIS ~75% des commandes réelles n'ont jamais de sample_collected_at
                            // renseigné du tout (le personnel saisit le résultat directement sans
                            // cliquer "Prélever") — se baser uniquement sur ce champ bloquait la
                            // saisie de commandes bien réelles, déjà "en cours d'analyse" au niveau
                            // de la commande (ex: commande TANGA DOLLY, item jamais marqué prélevé
                            // individuellement alors que order.status === 'in_progress'). Un test
                            // est donc modifiable si LUI a une trace de prélèvement/résultat, OU si
                            // la commande dans son ensemble a déjà dépassé l'état initial "pending"
                            // (même logique que le floor de statut côté serveur, voir
                            // LabOrderListSerializer._STATUS_FLOOR).
                            const itemEditable = (
                                !!item.sample_collected_at
                                || itemHasResult(item)
                                || order.status !== 'pending'
                            ) && !['cancelled', 'results_delivered'].includes(order.status);

                            // ─── COMPOUND TEST (e.g. NFS) ───────────────────────────────────────────
                            if (item.has_parameters && item.parameters?.length > 0) {
                                // Group parameters by group_name
                                const groups = {};
                                item.parameters.forEach(param => {
                                    const g = param.group_name || 'Paramètres';
                                    if (!groups[g]) groups[g] = [];
                                    groups[g].push(param);
                                });

                                const getRefDisplay = (param) => {
                                    let refMin, refMax;
                                    const hasChildRef = (param.child_ref_min ?? null) !== null || (param.child_ref_max ?? null) !== null;
                                    const isChild = patientAge !== null && patientAge !== undefined && patientAge <= (param.child_age_max_years || 17);
                                    if (isChild && hasChildRef) {
                                        refMin = param.child_ref_min;
                                        refMax = param.child_ref_max;
                                    } else if (patientGender === 'M') {
                                        refMin = param.adult_ref_min_male ?? param.adult_ref_min_general;
                                        refMax = param.adult_ref_max_male ?? param.adult_ref_max_general;
                                    } else if (patientGender === 'F') {
                                        refMin = param.adult_ref_min_female ?? param.adult_ref_min_general;
                                        refMax = param.adult_ref_max_female ?? param.adult_ref_max_general;
                                    } else {
                                        refMin = param.adult_ref_min_general;
                                        refMax = param.adult_ref_max_general;
                                    }

                                    const minVal = (refMin !== null && refMin !== undefined && refMin !== '') ? parseFloat(refMin) : null;
                                    const maxVal = (refMax !== null && refMax !== undefined && refMax !== '') ? parseFloat(refMax) : null;
                                    const fmt = formatLabNumber;
                                    // Enfant sans normes pédiatriques : on le signale
                                    const suffixe = isChild && !hasChildRef ? ' (valeurs adultes)' : '';

                                    if (minVal !== null && maxVal !== null) return `${fmt(minVal)} – ${fmt(maxVal)}${suffixe}`;
                                    if (minVal !== null) return `≥ ${fmt(minVal)}${suffixe}`;
                                    if (maxVal !== null) return `≤ ${fmt(maxVal)}${suffixe}`;
                                    return '—';
                                };

                                const getFlagStyle = (flag) => {
                                    if (flag === 'H' || flag === 'H*') return { color: '#dc2626', fontWeight: 700 };
                                    if (flag === 'L' || flag === 'L*') return { color: '#2563eb', fontWeight: 700 };
                                    return {};
                                };

                                const etatCompose = itemStateStyle(item);

                                return (
                                    <TableRow key={item.id} sx={{ verticalAlign: 'top' }}>
                                        <TableCell colSpan={8} sx={{ p: 0 }}>
                                            <Box sx={{ p: 1.5, borderLeft: `4px solid ${etatCompose.color}`, bgcolor: etatCompose.bg }}>
                                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 1 }}>
                                                    <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap' }}>
                                                        <Typography variant="subtitle2" fontWeight={700} sx={{ mr: 1 }}>{item.test_name}</Typography>
                                                        <Chip
                                                            label={etatCompose.label}
                                                            size="small"
                                                            sx={{
                                                                height: 18, fontSize: '0.65rem', fontWeight: 700, mr: 1,
                                                                color: etatCompose.color, bgcolor: '#fff',
                                                                border: `1px solid ${etatCompose.color}`,
                                                            }}
                                                        />
                                                        <Tooltip title="Configurer l'unite et le facteur de conversion">
                                                            <IconButton size="small" onClick={() => handleEditTest(item.lab_test)} color="secondary">
                                                                <SettingsIcon sx={{ fontSize: 16 }} />
                                                            </IconButton>
                                                        </Tooltip>
                                                    </Box>
                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                        <ItemVerifyControl item={item} onVerify={handleVerifyItem} verifying={verifyingItemId === item.id} locked={verifyLocked} compact />
                                                        <ResetCollectionButton item={item} onReset={handleResetItemCollection} resetting={collectingItemId === item.id} locked={verifyLocked} orderStarted={order.status !== 'pending'} />
                                                        <PrintItemButton item={item} onPrint={handlePrintItem} printing={printingItemId === item.id} />
                                                        <IconButton size="small" onClick={() => handleShowHistory(item)} title="Historique" color="primary">
                                                            <HistoryIcon fontSize="small" />
                                                        </IconButton>
                                                    </Box>
                                                </Box>
                                                {Object.entries(groups).map(([groupName, params]) => (
                                                    <Box key={groupName} sx={{ mb: 1 }}>
                                                        <Typography variant="caption" sx={{ fontWeight: 700, color: '#1d4ed8', textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', bgcolor: '#eff6ff', px: 1, py: 0.3, borderRadius: 0.5, mb: 0.5 }}>
                                                            {groupName}
                                                        </Typography>
                                                        <Table size="small" sx={{ '& td': { py: 0.3, px: 0.8 } }}>
                                                            <TableHead>
                                                                <TableRow>
                                                                    <TableCell sx={{ width: '10%', fontWeight: 700, fontSize: '0.7rem', color: '#6b7280' }}>Code</TableCell>
                                                                    <TableCell sx={{ width: '28%', fontWeight: 700, fontSize: '0.7rem', color: '#6b7280' }}>Paramètre</TableCell>
                                                                    <TableCell sx={{ width: '18%', fontWeight: 700, fontSize: '0.7rem', color: '#6b7280' }}>Résultat</TableCell>
                                                                    <TableCell sx={{ width: '6%', fontWeight: 700, fontSize: '0.7rem', color: '#6b7280' }}>Flag</TableCell>
                                                                    <TableCell sx={{ width: '14%', fontWeight: 700, fontSize: '0.7rem', color: '#6b7280' }}>Unité</TableCell>
                                                                    <TableCell sx={{ width: '24%', fontWeight: 700, fontSize: '0.7rem', color: '#6b7280' }}>Plage réf.</TableCell>
                                                                </TableRow>
                                                            </TableHead>
                                                            <TableBody>
                                                                {params.map(param => {
                                                                    const isNumeric = param.value_type === 'numeric';
                                                                    const isPosNeg = param.value_type === 'pos_neg';

                                                                    // Read current value from the right field based on value_type
                                                                    const pvState = parameterValues[item.id]?.[param.id] || {};
                                                                    const currentVal = isNumeric
                                                                        ? (pvState.result_numeric ?? '')
                                                                        : (pvState.result_text ?? '');

                                                                    const existingResult = item.parameter_results?.find(pr => pr.parameter === param.id);
                                                                    const displayVal = itemEditable
                                                                        ? currentVal
                                                                        : (isNumeric
                                                                            ? (existingResult?.result_numeric ?? '')
                                                                            : (existingResult?.result_text ?? ''));

                                                                    // Flag only makes sense for numeric parameters
                                                                    const flag = isNumeric
                                                                        ? (itemEditable
                                                                            ? computeFlag(currentVal, param, patientGender, patientAge)
                                                                            : (existingResult?.flag || ''))
                                                                        : '';
                                                                    const flagStyle = getFlagStyle(flag);
                                                                    const isCritical = flag === 'H*' || flag === 'L*';

                                                                    // Reference range only shown for numeric params
                                                                    const refDisplay = isNumeric ? getRefDisplay(param) : '';

                                                                    return (
                                                                        <TableRow key={param.id} sx={isCritical ? { bgcolor: '#fef9c3' } : {}}>
                                                                            <TableCell sx={{ fontWeight: 600, fontSize: '0.75rem', color: 'text.secondary' }}>{param.code}</TableCell>
                                                                            <TableCell sx={{ fontSize: '0.8rem', color: '#374151' }}>{libelleParametre(param)}</TableCell>
                                                                            <TableCell>
                                                                                {itemEditable ? (
                                                                                    isNumeric ? (
                                                                                        <TextField
                                                                                            size="small"
                                                                                            type="number"
                                                                                            value={currentVal}
                                                                                            onChange={(e) => handleParameterValueChange(item.id, param.id, 'result_numeric', e.target.value)}
                                                                                            inputProps={{ step: 'any' }}
                                                                                            sx={{ width: 90, '& input': { fontSize: '0.8rem', py: 0.4, ...flagStyle } }}
                                                                                        />
                                                                                    ) : isPosNeg ? (
                                                                                        <Select
                                                                                            size="small"
                                                                                            value={currentVal}
                                                                                            onChange={(e) => handleParameterValueChange(item.id, param.id, 'result_text', e.target.value)}
                                                                                            displayEmpty
                                                                                            sx={{ fontSize: '0.8rem', minWidth: 120 }}
                                                                                        >
                                                                                            <MenuItem value=""><em>—</em></MenuItem>
                                                                                            <MenuItem value="Négatif">Négatif</MenuItem>
                                                                                            <MenuItem value="Positif">Positif</MenuItem>
                                                                                        </Select>
                                                                                    ) : (
                                                                                        /* text type — free text input (e.g. stool culture, morphology descriptions) */
                                                                                        <TextField
                                                                                            size="small"
                                                                                            value={currentVal}
                                                                                            onChange={(e) => handleParameterValueChange(item.id, param.id, 'result_text', e.target.value)}
                                                                                            placeholder="Résultat"
                                                                                            sx={{ minWidth: 160, '& input': { fontSize: '0.8rem', py: 0.4 } }}
                                                                                        />
                                                                                    )
                                                                                ) : (
                                                                                    <Typography variant="body2" fontWeight={isNumeric ? 700 : 400} sx={flagStyle}>
                                                                                        {displayVal !== '' && displayVal !== null ? (isNumeric ? formatLabNumber(displayVal) : String(displayVal)) : '—'}
                                                                                    </Typography>
                                                                                )}
                                                                            </TableCell>
                                                                            <TableCell>
                                                                                {/* Flag arrow only for numeric out-of-range results */}
                                                                                {flag && flag !== 'N' && (
                                                                                    <Typography variant="caption" sx={{ ...flagStyle, bgcolor: isCritical ? '#fef9c3' : 'transparent', px: 0.5, borderRadius: 0.5 }}>
                                                                                        {flag === 'H' ? '↑' : flag === 'L' ? '↓' : flag === 'H*' ? '↑↑' : '↓↓'}
                                                                                    </Typography>
                                                                                )}
                                                                            </TableCell>
                                                                            {/* Unit — hidden when not applicable */}
                                                                            <TableCell sx={{ py: 0.3 }}>
                                                                                <QuickConfigSelector 
                                                                                    item={item} 
                                                                                    parameter={param} 
                                                                                    onConfigChanged={onTestSaved}
                                                                                    canEdit={itemEditable}
                                                                                    currentValues={parameterValues}
                                                                                    updateValue={handleParameterValueChange}
                                                                                    patientGender={order.patient_gender}
                                                                                />
                                                                            </TableCell>
                                                                            {/* Ref range — only shown for numeric parameters */}
                                                                            <TableCell sx={{ fontSize: '0.72rem', color: '#6b7280' }}>{refDisplay}</TableCell>
                                                                        </TableRow>
                                                                    );
                                                                })}
                                                            </TableBody>
                                                        </Table>
                                                    </Box>
                                                ))}
                                                {/* Optional notes for compound tests */}
                                                {itemEditable && (
                                                    <CompactNote
                                                        value={results[item.id]?.technician_notes || ''}
                                                        onChange={(val) => handleResultChange(item.id, 'technician_notes', val)}
                                                        placeholder="Commentaires du technicien (optionnel)"
                                                        onExpand={() => openWysiwygModal(item.id, 'technician_notes', `Notes — ${item.test_name}`)}
                                                    />
                                                )}
                                                {!itemEditable && item.technician_notes && (
                                                    <Typography variant="body2" component="div" dangerouslySetInnerHTML={{ __html: item.technician_notes }} sx={{ mt: 1, fontSize: '0.75rem', color: '#4b5563', '& p': { my: 0 } }} />
                                                )}
                                            </Box>
                                        </TableCell>
                                        <TableCell>
                                            {item.is_abnormal && <Chip label="ANORMAL" color="error" size="small" />}
                                        </TableCell>
                                    </TableRow>
                                );
                            }

                            // ─── SIMPLE TEST ─────────────────────────────────────────────────────────
                            const useLargeLayout = item.lab_test_data?.use_large_layout || item.lab_test?.use_large_layout;

                            if (useLargeLayout) {
                                const etatLarge = itemStateStyle(item);
                                return (
                                    <TableRow key={item.id}>
                                        <TableCell colSpan={8} sx={{ p: 0, borderBottom: `2px solid ${etatLarge.color}` }}>
                                            <Box sx={{ 
                                                p: 2,
                                                bgcolor: etatLarge.bg,
                                                borderLeft: `3px solid ${etatLarge.color}`,
                                                m: 1
                                            }}>
                                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3, borderBottom: '1px solid #e5e7eb', pb: 1 }}>
                                                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                                                        <Typography variant="body1" fontWeight={600} sx={{ mr: 2 }}>
                                                            {item.test_name}
                                                        </Typography>
                                                        <Chip
                                                            label={item.category_name}
                                                            size="small"
                                                            variant="outlined" sx={{ mr: 1 }}
                                                        />
                                                        <Chip
                                                            label={etatLarge.label}
                                                            size="small"
                                                            sx={{
                                                                fontWeight: 800, color: etatLarge.color,
                                                                bgcolor: '#fff', border: `1px solid ${etatLarge.color}`,
                                                            }}
                                                        />
                                                    </Box>
                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                        <ItemVerifyControl item={item} onVerify={handleVerifyItem} verifying={verifyingItemId === item.id} locked={verifyLocked} />
                                                        <ResetCollectionButton item={item} onReset={handleResetItemCollection} resetting={collectingItemId === item.id} locked={verifyLocked} orderStarted={order.status !== 'pending'} />
                                                        <PrintItemButton item={item} onPrint={handlePrintItem} printing={printingItemId === item.id} />
                                                        <Button
                                                            startIcon={<HistoryIcon />}
                                                            size="small"
                                                            onClick={() => handleShowHistory(item)}
                                                            variant="outlined"
                                                        >
                                                            Historique
                                                        </Button>
                                                        <Tooltip title="Configuration">
                                                            <IconButton size="small" onClick={() => handleEditTest(item.lab_test)} color="secondary">
                                                                <SettingsIcon />
                                                            </IconButton>
                                                        </Tooltip>
                                                        {item.is_abnormal && <Chip label="RÉSULTAT ANORMAL" color="error" variant="filled" sx={{ fontWeight: 900 }} />}
                                                    </Box>
                                                </Box>

                                                <Grid container spacing={4}>
                                                    <Grid item xs={12} md={8}>
                                                        <Typography variant="overline" sx={{ fontWeight: 900, color: '#64748b', mb: 1, display: 'block' }}>RAPPORT D'ANALYSE DÉTAILLÉ</Typography>
                                                        {itemEditable ? (
                                                            <Box>
                                                                <RichTextEditor
                                                                    value={results[item.id]?.result_value || ''}
                                                                    onChange={(val) => handleResultChange(item.id, 'result_value', val)}
                                                                    placeholder="Saisissez ici le compte-rendu complet (style Word)..."
                                                                    minHeight={350}
                                                                    withTable
                                                                    onExpand={() => openWysiwygModal(item.id, 'result_value', `Rapport — ${item.test_name}`)}
                                                                />
                                                                <Box sx={{ mt: 2, display: 'flex', gap: 2 }}>
                                                                    <Button
                                                                        variant="contained"
                                                                        color="secondary"
                                                                        onClick={() => {
                                                                            // result_template may be HTML (large layout) or plain text
                                                                            const tpl = item.result_template || '';
                                                                            const html = tpl.trim().startsWith('<')
                                                                                ? tpl
                                                                                : tpl.split('\n').map(line => `<p>${line.trim() || '<br>'}</p>`).join('');
                                                                            handleResultChange(item.id, 'result_value', html);
                                                                        }}
                                                                        disabled={!item.result_template}
                                                                    >
                                                                        Charger le modèle type
                                                                    </Button>
                                                                    <Button
                                                                        variant="outlined"
                                                                        onClick={() => handleSaveAsTemplate(item.id)}
                                                                        disabled={!results[item.id]?.result_value}
                                                                    >
                                                                        Enregistrer comme nouveau modèle
                                                                    </Button>
                                                                </Box>
                                                            </Box>
                                                        ) : (
                                                            <Paper elevation={0} sx={{ p: 3, minHeight: 150, bgcolor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 1.5 }}>
                                                                <Typography
                                                                    component="div"
                                                                    dangerouslySetInnerHTML={{ __html: item.result_value || '<em style="color:#9ca3af">Aucun rapport saisi pour le moment.</em>' }}
                                                                    sx={{ 
                                                                        fontSize: '1.05rem',
                                                                        lineHeight: 1.7,
                                                                        '& ul, & ol': { pl: 3 },
                                                                        '& p': { my: 1 } 
                                                                    }}
                                                                />
                                                            </Paper>
                                                        )}
                                                    </Grid>
                                                    <Grid item xs={12} md={4}>
                                                        <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 3 }}>
                                                            <Paper variant="outlined" sx={{ p: 2, bgcolor: '#f1f5f9' }}>
                                                                <Typography variant="overline" sx={{ fontWeight: 900, color: '#475569', mb: 1, display: 'block' }}>PARAMÈTRES DE RÉFÉRENCE</Typography>
                                                                <Box sx={{ mb: 2 }}>
                                                                    <QuickConfigSelector 
                                                                        item={item}
                                                                        onConfigChanged={onTestSaved}
                                                                        canEdit={itemEditable}
                                                                        currentValues={results}
                                                                        updateValue={handleResultChange}
                                                                        patientGender={order.patient_gender}
                                                                    />
                                                                </Box>
                                                                <Box sx={{ p: 1.5, bgcolor: '#fff', borderRadius: 1, border: '1px solid #e2e8f0' }}>
                                                                    <Typography variant="caption" color="text.secondary" display="block">NORMES :</Typography>
                                                                    <Typography variant="body2" fontWeight="700">
                                                                        {(() => {
                                                                            const gender = order.patient_gender;
                                                                            if (gender === 'M') return item.normal_range_male || item.normal_range_general || '—';
                                                                            if (gender === 'F') return item.normal_range_female || item.normal_range_general || '—';
                                                                            return item.normal_range_general || '—';
                                                                        })()}
                                                                    </Typography>
                                                                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>UNITÉ :</Typography>
                                                                    <Typography variant="body2" fontWeight="700">{item.result_unit || item.lab_test_data?.unit_of_measurement || '—'}</Typography>
                                                                </Box>
                                                            </Paper>

                                                            <Box>
                                                                <Typography variant="overline" sx={{ fontWeight: 900, color: '#64748b', mb: 1, display: 'block' }}>NOTES TECHNIQUES</Typography>
                                                                {itemEditable ? (
                                                                    <RichTextEditor
                                                                        value={results[item.id]?.technician_notes || ''}
                                                                        onChange={(val) => handleResultChange(item.id, 'technician_notes', val)}
                                                                        placeholder="Notes internes..."
                                                                        minHeight={100}
                                                                    />
                                                                ) : (
                                                                    <Box sx={{ p: 2, bgcolor: '#fff', border: '1px solid #e5e7eb', borderRadius: 1 }}>
                                                                        {item.technician_notes ? (
                                                                            <div dangerouslySetInnerHTML={{ __html: item.technician_notes }} style={{ fontSize: '0.85rem' }} />
                                                                        ) : (
                                                                            <Typography variant="caption" color="text.disabled">Aucune note technique.</Typography>
                                                                        )}
                                                                    </Box>
                                                                )}
                                                            </Box>
                                                        </Box>
                                                    </Grid>
                                                </Grid>
                                            </Box>
                                        </TableCell>
                                    </TableRow>
                                );
                            }

                            const refRange = (() => {
                                const gender = order.patient_gender;
                                if (gender === 'M') return item.normal_range_male || item.normal_range_general || '';
                                if (gender === 'F') return item.normal_range_female || item.normal_range_general || '';
                                return item.normal_range_general || item.normal_range_male || '';
                            })();

                            // Test chiffré (unité + norme numérique, sans modèle de compte rendu) : champ numérique
                            const valeurBrute = String(results[item.id]?.result_value || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
                            const isQuantitative = !item.result_template
                                && !!(item.result_unit || item.lab_test_data?.unit_of_measurement)
                                && /\d/.test(refRange || '')
                                && (valeurBrute === '' || /^[<>≤≥]?\s*-?\d+([.,]\d+)?$/.test(valeurBrute));

                            const resultField = itemEditable && isQuantitative ? (
                                <TextField
                                    size="small"
                                    value={valeurBrute}
                                    onChange={(e) => handleResultChange(item.id, 'result_value', e.target.value.replace(',', '.'))}
                                    placeholder="Valeur"
                                    inputProps={{ inputMode: 'decimal' }}
                                    InputProps={{ endAdornment: <Typography variant="caption" color="text.secondary" sx={{ ml: 0.5, whiteSpace: 'nowrap' }}>{item.result_unit || item.lab_test_data?.unit_of_measurement}</Typography> }}
                                    sx={{ width: 160 }}
                                />
                            ) : itemEditable ? (
                                <Box>
                                    <RichTextEditor
                                        value={results[item.id]?.result_value || ''}
                                        onChange={(val) => handleResultChange(item.id, 'result_value', val)}
                                        placeholder="Entrer valeur"
                                        minHeight={36}
                                        simple={true}
                                        onExpand={() => openWysiwygModal(item.id, 'result_value', `Résultat — ${item.test_name}`)}
                                    />
                                    <Box sx={{ mt: 0.5, display: 'flex', gap: 1 }}>
                                        {item.result_template && (
                                            <Button
                                                size="small"
                                                variant="outlined"
                                                color="secondary"
                                                sx={{ fontSize: '0.7rem', py: 0.3 }}
                                                onClick={() => {
                                                    const html = item.result_template
                                                        .split('\n')
                                                        .map(line => `<p>${line.trim() || '<br>'}</p>`)
                                                        .join('');
                                                    handleResultChange(item.id, 'result_value', html);
                                                }}
                                            >
                                                Modèle
                                            </Button>
                                        )}
                                        <Button
                                            size="small"
                                            variant="text"
                                            color="primary"
                                            sx={{ fontSize: '0.7rem', py: 0.3 }}
                                            onClick={() => handleSaveAsTemplate(item.id)}
                                            disabled={!results[item.id]?.result_value}
                                        >
                                            Enregistrer comme modèle
                                        </Button>
                                    </Box>
                                </Box>
                            ) : (
                                <Typography
                                    fontWeight="bold"
                                    component="div"
                                    dangerouslySetInnerHTML={{ __html: item.result_value || '-' }}
                                    sx={{ '& ul, & ol': { pl: 2 }, '& p': { my: 0 } }}
                                />
                            );

                            const notesField = itemEditable ? (
                                <CompactNote
                                    value={results[item.id]?.technician_notes || ''}
                                    onChange={(val) => handleResultChange(item.id, 'technician_notes', val)}
                                    placeholder="Commentaires du technicien"
                                    onExpand={() => openWysiwygModal(item.id, 'technician_notes', `Notes — ${item.test_name}`)}
                                />
                            ) : (
                                <Box>
                                    {item.technician_notes ? (
                                        <Typography
                                            variant="body2"
                                            component="div"
                                            dangerouslySetInnerHTML={{ __html: item.technician_notes }}
                                            sx={{ mb: 0.5, '& ul, & ol': { pl: 2 }, '& p': { my: 0 } }}
                                        />
                                    ) : !item.interpretation ? '-' : null}
                                    {item.interpretation && (
                                        <Alert severity="info" sx={{ mt: 1, py: 0 }}>
                                            <Typography variant="caption">
                                                <strong>Interprétation:</strong> {item.interpretation}
                                            </Typography>
                                        </Alert>
                                    )}
                                </Box>
                            );

                            const itemActions = (
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                    <ItemVerifyControl item={item} onVerify={handleVerifyItem} verifying={verifyingItemId === item.id} locked={verifyLocked} compact />
                                    <ResetCollectionButton item={item} onReset={handleResetItemCollection} resetting={collectingItemId === item.id} locked={verifyLocked} orderStarted={order.status !== 'pending'} />
                                    <PrintItemButton item={item} onPrint={handlePrintItem} printing={printingItemId === item.id} />
                                    <IconButton
                                        size="small"
                                        onClick={() => handleShowHistory(item)}
                                        title="Afficher l'historique des valeurs"
                                        color="primary"
                                    >
                                        <HistoryIcon fontSize="small" />
                                    </IconButton>
                                </Box>
                            );

                            // ── Mobile : une carte empilée par test, pas de colonnes serrées ──
                            if (isMobile) {
                                const etatMobile = itemStateStyle(item);
                                return (
                                    <TableRow key={item.id}>
                                        <TableCell
                                            colSpan={8}
                                            sx={{ p: 1.5, borderLeft: `3px solid ${etatMobile.color}`, bgcolor: etatMobile.bg }}
                                        >
                                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1, mb: 1 }}>
                                                <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.5 }}>
                                                    <Typography variant="body2" fontWeight="bold">{item.test_name}</Typography>
                                                    <IconButton size="small" onClick={() => handleEditTest(item.lab_test)} color="secondary">
                                                        <SettingsIcon sx={{ fontSize: 16 }} />
                                                    </IconButton>
                                                    {item.category_name && (
                                                        <Chip label={item.category_name} size="small" variant="outlined" sx={{ height: 18, fontSize: '0.65rem' }} />
                                                    )}
                                                    <Chip
                                                        label={etatMobile.label}
                                                        size="small"
                                                        sx={{
                                                            height: 18, fontSize: '0.65rem', fontWeight: 700,
                                                            color: etatMobile.color, bgcolor: '#fff',
                                                            border: `1px solid ${etatMobile.color}`,
                                                        }}
                                                    />
                                                    {item.is_abnormal && <Chip label="ANORMAL" color="error" size="small" sx={{ height: 18, fontSize: '0.65rem' }} />}
                                                </Box>
                                                {itemActions}
                                            </Box>

                                            <Typography variant="caption" color="text.secondary" fontWeight={600} display="block">RÉSULTAT</Typography>
                                            {resultField}

                                            <Box sx={{ display: 'flex', gap: 2, mt: 1, flexWrap: 'wrap' }}>
                                                <Box sx={{ flex: '1 1 120px' }}>
                                                    <Typography variant="caption" color="text.secondary" fontWeight={600} display="block">UNITÉS</Typography>
                                                    <QuickConfigSelector
                                                        item={item}
                                                        onConfigChanged={onTestSaved}
                                                        canEdit={itemEditable}
                                                        currentValues={results}
                                                        updateValue={handleResultChange}
                                                        patientGender={order.patient_gender}
                                                    />
                                                </Box>
                                                {refRange && (
                                                    <Box sx={{ flex: '1 1 160px' }}>
                                                        <Typography variant="caption" color="text.secondary" fontWeight={600} display="block">VALEURS DE RÉFÉRENCE</Typography>
                                                        <Typography sx={{ fontSize: '0.75rem', whiteSpace: 'pre-line', color: '#6b7280' }}>{refRange}</Typography>
                                                    </Box>
                                                )}
                                            </Box>

                                            <Typography variant="caption" color="text.secondary" fontWeight={600} display="block" sx={{ mt: 1 }}>NOTES</Typography>
                                            {notesField}
                                        </TableCell>
                                    </TableRow>
                                );
                            }

                            const etat = itemStateStyle(item);

                            return (
                                <TableRow
                                    key={item.id}
                                    sx={{
                                        borderLeft: `3px solid ${etat.color}`,
                                        bgcolor: etat.bg,
                                        '& > td': { verticalAlign: 'top', py: 1 },
                                    }}
                                >
                                    <TableCell>
                                        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.5 }}>
                                            <Typography variant="body2" fontWeight="bold" sx={{ mr: 1 }}>{item.test_name}</Typography>
                                            <Chip
                                                label={etat.label}
                                                size="small"
                                                sx={{
                                                    height: 18, fontSize: '0.65rem', fontWeight: 600,
                                                    color: etat.color, bgcolor: `${etat.color}1a`,
                                                }}
                                            />
                                            <Tooltip title="Configurer l'unite et le facteur de conversion">
                                                <IconButton size="small" onClick={() => handleEditTest(item.lab_test)} color="secondary">
                                                    <SettingsIcon sx={{ fontSize: 16 }} />
                                                </IconButton>
                                            </Tooltip>
                                        </Box>
                                    </TableCell>
                                    <TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>{item.category_name}</TableCell>
                                    <TableCell>{resultField}</TableCell>
                                    <TableCell>
                                        <QuickConfigSelector
                                            item={item}
                                            onConfigChanged={onTestSaved}
                                            canEdit={itemEditable}
                                            currentValues={results}
                                            updateValue={handleResultChange}
                                            patientGender={order.patient_gender}
                                        />
                                    </TableCell>
                                    <TableCell sx={{ fontSize: '0.75rem', whiteSpace: 'pre-line', verticalAlign: 'top', maxWidth: 180, color: '#6b7280' }}>
                                        {refRange}
                                    </TableCell>
                                    <TableCell>{notesField}</TableCell>
                                    <TableCell>
                                        {item.is_abnormal && <Chip label="ANORMAL" color="error" size="small" />}
                                    </TableCell>
                                    <TableCell>{itemActions}</TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </TableContainer>

            {/* Biologist Diagnosis Section */}
            <Card variant="outlined" sx={{ mb: 2 }}>
                <CardContent>
                    <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                        <Typography variant="body1" sx={{ fontWeight: 600 }}>
                            Diagnostic du biologiste
                        </Typography>
                        {order.diagnosed_by_name && (
                            <Chip
                                label={`Par: ${order.diagnosed_by_name}`}
                                size="small"
                                color="primary"
                                variant="outlined"
                                sx={{ ml: 2 }}
                            />
                        )}
                        {order.diagnosed_at && (
                            <Typography variant="caption" color="text.secondary" sx={{ ml: 2 }}>
                                {formatDate(order.diagnosed_at)}
                            </Typography>
                        )}
                    </Box>

                    <RichTextEditor
                        value={biologistDiagnosis}
                        onChange={setBiologistDiagnosis}
                        disabled={!canEdit}
                        placeholder="Interprétation globale des résultats par le biologiste superviseur..."
                        minHeight={120}
                        onExpand={canEdit ? () => openWysiwygModal(null, 'biologist_diagnosis', 'Diagnostic du Biologiste') : null}
                    />
                </CardContent>
            </Card>

            {/* Print Modal */}
            <PrintModal
                open={printModalOpen}
                onClose={() => setPrintModalOpen(false)}
                title={
                    printModalType === 'report' ? 'Rapport Complet' :
                        printModalType === 'receipt' ? 'Reçu Labo' :
                            'Document'
                }
                loading={generatingPdf}
                onPreview={() => handlePrintAction('preview')}
                onPrint={() => handlePrintAction('print')}
                onDownload={() => handlePrintAction('download')}
                helpText="Choisissez une action pour générer le document"
            />

            {/* Recapitulatif des prelevements : qui a preleve quoi, et quand.
                Utile pour tracer un ecart (jeune non respecte, tube tardif...)
                et pour repondre a "a quelle heure ce test a-t-il ete preleve ?". */}
            <Dialog open={collectionsOpen} onClose={() => setCollectionsOpen(false)} maxWidth="sm" fullWidth>
                <DialogTitle sx={{ pb: 1 }}>
                    <Typography variant="h6" fontWeight={700}>Prélèvements</Typography>
                    <Typography variant="body2" color="text.secondary">
                        {order?.order_number} — {order?.patient_name || order?.patient?.name || ''}
                    </Typography>
                </DialogTitle>
                <DialogContent dividers>
                    <Table size="small">
                        <TableHead>
                            <TableRow>
                                <TableCell><strong>Examen</strong></TableCell>
                                <TableCell><strong>Prélevé le</strong></TableCell>
                                <TableCell><strong>Par</strong></TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {(order?.items || []).map((item) => (
                                <TableRow key={item.id}>
                                    <TableCell sx={{ fontSize: '0.8rem' }}>
                                        {item.test_name || item.lab_test_data?.name || 'Test'}
                                    </TableCell>
                                    <TableCell sx={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                                        {item.sample_collected_at
                                            ? new Date(item.sample_collected_at).toLocaleString('fr-FR')
                                            : <Typography component="span" variant="caption" color="text.disabled">
                                                Non enregistré
                                              </Typography>}
                                    </TableCell>
                                    <TableCell sx={{ fontSize: '0.8rem' }}>
                                        {item.sample_collected_by_name || '—'}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>

                    {(order?.items || []).every(i => !i.sample_collected_at) && (
                        <Typography variant="caption" color="text.secondary" sx={{ mt: 2, display: 'block' }}>
                            Aucune heure de prélèvement enregistrée pour cette commande : les tests
                            ont été traités sans passer par le bouton « Prélever ».
                        </Typography>
                    )}
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button onClick={() => setCollectionsOpen(false)}>Fermer</Button>
                </DialogActions>
            </Dialog>

            {/* Tube Labels Quantity Modal */}
            <Dialog open={tubeLabelsModalOpen} onClose={() => setTubeLabelsModalOpen(false)}>
                <DialogTitle>Impression Étiquettes Thermiques</DialogTitle>
                <DialogContent>
                    <Alert severity="info" sx={{ mb: 2 }}>
                        <Typography variant="body2" sx={{ mb: 1 }}>
                            <strong>Format:</strong> 100.5mm × 63.5mm (Paysage) - GAP 2mm
                        </Typography>
                        <Typography variant="body2">
                            <strong>💡 Regroupement intelligent:</strong> Les tests utilisant le même type de tube sont regroupés sur une seule étiquette (max 5 tests/tube)
                        </Typography>
                    </Alert>
                    <Typography gutterBottom sx={{ mb: 2 }}>
                        Combien d'exemplaires de chaque étiquette souhaitez-vous imprimer ?
                    </Typography>
                    <TextField
                        autoFocus
                        margin="dense"
                        label="Nombre de copies"
                        type="number"
                        fullWidth
                        variant="outlined"
                        value={tubeLabelsQuantity}
                        onChange={(e) => setTubeLabelsQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                        InputProps={{ inputProps: { min: 1, max: 10 } }}
                        helperText="Une étiquette est générée par tube (plusieurs examens peuvent être sur le même tube)"
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setTubeLabelsModalOpen(false)}>Annuler</Button>
                    <Button
                        onClick={() => {
                            setTubeLabelsModalOpen(false);
                            setPrintModalType('tube_labels');
                            setPrintModalOpen(true);
                        }}
                        variant="contained"
                    >
                        Valider
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Payment Modal */}
            <Dialog open={paymentModalOpen} onClose={() => setPaymentModalOpen(false)}>
                <DialogTitle>Paiement de la Facture</DialogTitle>
                <DialogContent>
                    <Typography gutterBottom sx={{ mb: 2 }}>
                        Veuillez sélectionner le mode de paiement pour marquer cette facture comme payée.
                    </Typography>
                    <FormControl fullWidth>
                        <InputLabel>Mode de Paiement</InputLabel>
                        <Select
                            value={paymentMethod}
                            label="Mode de Paiement"
                            onChange={(e) => setPaymentMethod(e.target.value)}
                        >
                            <MenuItem value="cash">Espèces (Cash)</MenuItem>
                            <MenuItem value="mobile_money">Mobile Money</MenuItem>
                            <MenuItem value="card">Carte Bancaire</MenuItem>
                            <MenuItem value="insurance">Assurance</MenuItem>
                        </Select>
                    </FormControl>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setPaymentModalOpen(false)}>Annuler</Button>
                    <Button onClick={handleMarkInvoicePaid} variant="contained" color="primary">
                        Confirmer le Paiement
                    </Button>
                </DialogActions>
            </Dialog>

            {/* WYSIWYG Expand Modal */}
            <Dialog
                open={wysiwygModal.open}
                onClose={() => setWysiwygModal(prev => ({ ...prev, open: false }))}
                maxWidth="md"
                fullWidth
                PaperProps={{ sx: { minHeight: '70vh' } }}
            >
                <DialogTitle sx={{ fontWeight: 600 }}>{wysiwygModal.label}</DialogTitle>
                <DialogContent sx={{ display: 'flex', flexDirection: 'column', pt: 1 }}>
                    <RichTextEditor
                        value={wysiwygModal.value}
                        onChange={handleModalChange}
                        minHeight={400}
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setWysiwygModal(prev => ({ ...prev, open: false }))}>
                        Annuler
                    </Button>
                    <Button onClick={saveAndCloseModal} variant="contained" startIcon={<CheckIcon />}>
                        Enregistrer
                    </Button>
                </DialogActions>
            </Dialog>

            {/* History Modal */}
            <Dialog
                open={historyModalOpen}
                onClose={handleCloseHistory}
                maxWidth="md"
                fullWidth
            >
                <DialogTitle>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <HistoryIcon color="primary" />
                        <Typography variant="h6">
                            Historique des Valeurs
                        </Typography>
                    </Box>
                    {historyData && (
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                            {historyData.test_name} ({historyData.test_code}) - {historyData.patient_name}
                        </Typography>
                    )}
                </DialogTitle>
                <DialogContent>
                    {loadingHistory ? (
                        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                            <CircularProgress />
                        </Box>
                    ) : historyData?.previous_results?.length > 0 ? (
                        <>
                            <Alert severity="info" sx={{ mb: 2 }}>
                                {historyData.total_previous} résultat(s) antérieur(s) trouvé(s)
                            </Alert>
                            <TableContainer>
                                <Table size="small">
                                    <TableHead>
                                        <TableRow>
                                            <TableCell>Date</TableCell>
                                            <TableCell>Commande</TableCell>
                                            <TableCell>Résultat</TableCell>
                                            <TableCell>Unité</TableCell>
                                            <TableCell>Référence</TableCell>
                                            <TableCell>Statut</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {historyData.previous_results.map((result, index) => (
                                            <TableRow
                                                key={result.id}
                                                sx={{
                                                    bgcolor: index === 0 ? 'action.hover' : 'inherit'
                                                }}
                                            >
                                                <TableCell>
                                                    <Typography variant="body2">
                                                        {formatDate(result.result_entered_at)}
                                                    </Typography>
                                                    <Typography variant="caption" color="text.secondary">
                                                        {formatTime(result.result_entered_at)}
                                                    </Typography>
                                                </TableCell>
                                                <TableCell>
                                                    <Typography variant="body2" fontWeight={index === 0 ? 'bold' : 'normal'}>
                                                        {result.order_number}
                                                    </Typography>
                                                </TableCell>
                                                <TableCell>
                                                    <Typography
                                                        variant="body2"
                                                        fontWeight="bold"
                                                        color={result.is_abnormal ? 'error.main' : 'inherit'}
                                                    >
                                                        {result.result_value}
                                                    </Typography>
                                                </TableCell>
                                                <TableCell>
                                                    <Typography variant="body2">
                                                        {result.result_unit || '-'}
                                                    </Typography>
                                                </TableCell>
                                                <TableCell>
                                                    <Typography variant="caption" color="text.secondary">
                                                        {result.reference_range || '-'}
                                                    </Typography>
                                                </TableCell>
                                                <TableCell>
                                                    {result.is_abnormal ? (
                                                        <Chip
                                                            label={result.abnormality_type || 'Anormal'}
                                                            size="small"
                                                            color="error"
                                                        />
                                                    ) : (
                                                        <Chip label="Normal" size="small" color="success" />
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        </>
                    ) : (
                        <Alert severity="info">
                            Aucun résultat antérieur trouvé pour ce test
                        </Alert>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button onClick={handleCloseHistory}>Fermer</Button>
                </DialogActions>
            </Dialog>

            {/* Dialog confirmation suppression — admin only */}
            <Dialog open={deleteDialogOpen} onClose={() => setDeleteDialogOpen(false)} maxWidth="xs" fullWidth>
                <DialogTitle>Supprimer la commande</DialogTitle>
                <DialogContent>
                    <Typography>
                        Supprimer la commande <strong>#{order?.order_number}</strong> pour{' '}
                        <strong>{order?.patient_name}</strong> ?
                    </Typography>
                    <Typography variant="body2" color="error" sx={{ mt: 1 }}>
                        Cette action est irréversible.
                    </Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeleteDialogOpen(false)}>Annuler</Button>
                    <Button variant="contained" color="error" startIcon={<DeleteIcon />} onClick={handleDeleteOrder}>
                        Supprimer
                    </Button>
                </DialogActions>
            </Dialog>

            <LabTestFormModal
                open={testModalOpen}
                onClose={() => setTestModalOpen(false)}
                test={selectedTestForEdit}
                onSaved={onTestSaved}
            />

            {/* Dialogue : associer une carte privilège au patient avant d'appliquer la réduction */}
            <Dialog open={associateCardDialogOpen} onClose={() => setAssociateCardDialogOpen(false)}>
                <DialogTitle>Associer une carte privilège</DialogTitle>
                <DialogContent>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        {order?.patient_name || 'Ce patient'} n'a pas encore de carte privilège associée à son dossier.
                        Voulez-vous lui en associer une maintenant et appliquer la réduction sur cette facture ?
                    </Typography>
                    <TextField
                        fullWidth
                        label="Numéro de carte (optionnel)"
                        value={associateCardNumber}
                        onChange={(e) => setAssociateCardNumber(e.target.value)}
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setAssociateCardDialogOpen(false)}>Annuler</Button>
                    <Button
                        variant="contained"
                        color="success"
                        onClick={handleConfirmAssociateCard}
                        disabled={privilegeCardSaving}
                        startIcon={privilegeCardSaving ? <CircularProgress size={18} /> : <LoyaltyIcon />}
                    >
                        Associer et appliquer la réduction
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default LabOrderDetail;
