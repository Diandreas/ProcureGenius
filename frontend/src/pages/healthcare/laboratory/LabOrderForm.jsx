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
    Chip,
    InputAdornment,
    Tabs,
    Tab,
    Alert,
} from '@mui/material';
import {
    Search as SearchIcon
} from '@mui/icons-material';
import {
    Save as SaveIcon,
    Delete as DeleteIcon,
    Add as AddIcon,
    ArrowBack as ArrowBackIcon
} from '@mui/icons-material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import laboratoryAPI from '../../../services/laboratoryAPI';
import imagingAPI from '../../../services/imagingAPI';
import patientAPI from '../../../services/patientAPI';
import { settingsAPI } from '../../../services/settingsAPI';
import PatientQuickViewButton from '../../../components/patients/PatientQuickView';
import api from '../../../services/api';
import QuickClientCreateModal from './components/QuickClientCreateModal';
import { buildLabOrderGroup, enqueueGroup } from '../../../db/offlineDb';
import { isOfflineError } from '../../../services/syncEngine';
import ProvenanceChips from '../../../components/crm/ProvenanceChips';
import RelancesEnAttente from '../../../components/crm/RelancesEnAttente';
import InvoiceCrmPanel, { INFO_VIDE } from '../../../components/crm/InvoiceCrmPanel';
import crmAPI from '../../../services/crmAPI';
import AcompteFields, { ACOMPTE_VIDE } from '../../../components/invoices/AcompteFields';

const LabOrderForm = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { enqueueSnackbar } = useSnackbar();

    const [loading, setLoading] = useState(false);
    const [patients, setPatients] = useState([]);
    const [tests, setTests] = useState([]);
    const [panels, setPanels] = useState([]);
    const [prescribers, setPrescribers] = useState([]);
    const [prescriberCustomTestPrices, setPrescriberCustomTestPrices] = useState({});
    const [prescriberCustomExamPrices, setPrescriberCustomExamPrices] = useState({});
    const [privilegeCardUsedByMode, setPrivilegeCardUsedByMode] = useState('self');
    const [privilegeCardUsedByPatient, setPrivilegeCardUsedByPatient] = useState(null);
    const [privilegeCardUsedByName, setPrivilegeCardUsedByName] = useState('');
    const [privilegeCardUsedByRelationship, setPrivilegeCardUsedByRelationship] = useState('');
    const [privilegeCardSettings, setPrivilegeCardSettings] = useState({ enabled: false, laboratoryDiscountPercent: 0 });
    const [categories, setCategories] = useState([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [openClientModal, setOpenClientModal] = useState(false);
    // Suivi patients : comme sur une facture, enregistré sur la facture créée avec la demande.
    const [crmInfo, setCrmInfo] = useState(INFO_VIDE);
    const [relanceLiee, setRelanceLiee] = useState('');
    // Acompte : le patient verse une partie maintenant, le reste plus tard (bouton « Encaisser » de la facture).
    const [acompte, setAcompte] = useState(ACOMPTE_VIDE);
    const [selectionTab, setSelectionTab] = useState(0); // 0=examens, 1=imagerie, 2=bilans

    // Rapprochement imagerie : examens d'imagerie individuels, ajoutables au
    // même ordre de labo (crée une ImagingOrder liée, voir LabOrderCreateView).
    const [examTypes, setExamTypes] = useState([]);
    const [imagingCategories, setImagingCategories] = useState([]);
    const [examSearchTerm, setExamSearchTerm] = useState('');
    const [examCategoryFilter, setExamCategoryFilter] = useState('');

    // Import needs to be added at the top, but I can't do it in this chunk easily if I stick to single contiguous block rules strictly without seeing the imports.
    // I will add the handleClientCreated function here though.

    const handleClientCreated = (newPatient) => {
        setPatients(prev => [newPatient, ...prev]);
        setFormData(prev => ({ ...prev, patient: newPatient }));
    };

    const [subcontractors, setSubcontractors] = useState([]);
    const [subcontractorPrices, setSubcontractorPrices] = useState({}); // { test_id: price }

    // Coupon state
    const [couponCode, setCouponCode] = useState('');
    const [couponStatus, setCouponStatus] = useState(null); // null | 'loading' | 'valid' | 'invalid'
    const [couponInfo, setCouponInfo] = useState(null);

    const [formData, setFormData] = useState({
        patient: null,
        prescriber: null,
        subcontractor: null,
        priority: 'routine',
        tests: [], // Array of test objects
        panels: [], // Array of panel objects (bilans)
        exam_types: [], // Array of imaging exam type objects
        clinical_notes: '',
        payment_method: 'cash'
    });

    useEffect(() => {
        const initializeForm = async () => {
            await fetchOptions();

            // If creating new lab order with preselected patient from URL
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

    useEffect(() => {
        const prescriber = formData.prescriber;
        // Prix libre et prescripteur sous-traitant ont tous deux leur propre grille.
        if (prescriber?.pricing_mode === 'custom_price' || prescriber?.pricing_mode === 'subcontract') {
            laboratoryAPI.getPrescriberCustomPrices(prescriber.id).then(data => {
                const list = Array.isArray(data) ? data : data.results || [];
                const testPrices = {};
                const examPrices = {};
                list.forEach(cp => {
                    if (cp.lab_test) testPrices[cp.lab_test] = cp.custom_price;
                    if (cp.exam_type) examPrices[cp.exam_type] = cp.custom_price;
                });
                setPrescriberCustomTestPrices(testPrices);
                setPrescriberCustomExamPrices(examPrices);
            }).catch(() => {
                setPrescriberCustomTestPrices({});
                setPrescriberCustomExamPrices({});
            });
        } else {
            setPrescriberCustomTestPrices({});
            setPrescriberCustomExamPrices({});
        }
    }, [formData.prescriber]);

    const fetchOptions = async () => {
        try {
            const [patData, testData, catData, panelData, prescriberData, subData, examData, imgCatData] = await Promise.all([
                patientAPI.getPatients({ page_size: 1000 }),
                laboratoryAPI.getTests({ page_size: 1000 }),
                laboratoryAPI.getCategories(),
                laboratoryAPI.getPanels({ active_only: true }),
                laboratoryAPI.getPrescribers({ active_only: true }),
                laboratoryAPI.getSubcontractors({ active_only: 'true' }),
                imagingAPI.getExamTypes({ page_size: 1000 }),
                imagingAPI.getCategories(),
            ]);
            setPatients(patData.results || patData || []);
            setTests(testData.results || testData || []);
            setCategories(catData.results || catData || []);
            setPanels(Array.isArray(panelData) ? panelData : panelData.results || []);
            setPrescribers(Array.isArray(prescriberData) ? prescriberData : prescriberData.results || []);
            setSubcontractors(Array.isArray(subData) ? subData : subData.results || []);
            setExamTypes(examData.results || examData || []);
            setImagingCategories(imgCatData.results || imgCatData || []);

            settingsAPI.getAll().then(res => {
                setPrivilegeCardSettings({
                    enabled: !!res.data.privilegeCardEnabled,
                    laboratoryDiscountPercent: parseFloat(res.data.privilegeCardLaboratoryDiscountPercent) || 0,
                });
            }).catch(() => {});
        } catch (error) {
            console.error('Error fetching options:', error);
            enqueueSnackbar('Erreur lors du chargement des données', { variant: 'error' });
        }
    };

    // Filter tests based on search term and category
    const filteredTests = tests.filter(test => {
        const matchesSearch = !searchTerm ||
            test.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            test.test_code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            test.short_name?.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesCategory = !categoryFilter || test.category === categoryFilter;
        return matchesSearch && matchesCategory;
    });

    const handleTestToggle = (test) => {
        const isSelected = formData.tests.some(t => t.id === test.id);

        if (isSelected) {
            setFormData(prev => ({
                ...prev,
                tests: prev.tests.filter(t => t.id !== test.id)
            }));
        } else {
            setFormData(prev => ({
                ...prev,
                tests: [...prev.tests, test]
            }));
        }
    };

    const handleDiscountChange = (testId, newDiscount) => {
        setFormData(prev => ({
            ...prev,
            tests: prev.tests.map(t => 
                t.id === testId ? { ...t, discount: newDiscount } : t
            )
        }));
    };

    const filteredExamTypes = examTypes.filter(exam => {
        const matchesSearch = !examSearchTerm ||
            exam.name?.toLowerCase().includes(examSearchTerm.toLowerCase()) ||
            exam.exam_code?.toLowerCase().includes(examSearchTerm.toLowerCase());
        const matchesCategory = !examCategoryFilter || exam.category === examCategoryFilter;
        return matchesSearch && matchesCategory;
    });

    const handleExamTypeToggle = (exam) => {
        const isSelected = formData.exam_types.some(e => e.id === exam.id);
        if (isSelected) {
            setFormData(prev => ({ ...prev, exam_types: prev.exam_types.filter(e => e.id !== exam.id) }));
        } else {
            setFormData(prev => ({ ...prev, exam_types: [...prev.exam_types, exam] }));
        }
    };

    const handlePanelToggle = (panel) => {
        const isSelected = formData.panels.some(p => p.id === panel.id);
        if (isSelected) {
            setFormData(prev => ({ ...prev, panels: prev.panels.filter(p => p.id !== panel.id) }));
        } else {
            setFormData(prev => ({ ...prev, panels: [...prev.panels, panel] }));
        }
    };

    const getEffectivePrice = (test) => {
        // Priorité : prix libre prescripteur > tarif sous-traitant > prix standard
        const customPrice = prescriberCustomTestPrices[test.id];
        if (customPrice !== undefined) return parseFloat(customPrice);
        const subPrice = subcontractorPrices[test.id];
        return subPrice !== undefined ? parseFloat(subPrice) : (parseFloat(test.price) || 0);
    };

    const getEffectiveExamPrice = (exam) => {
        const customPrice = prescriberCustomExamPrices[exam.id];
        return customPrice !== undefined ? parseFloat(customPrice) : (parseFloat(exam.price) || 0);
    };

    const calculateSubtotal = () => {
        const testsTotal = formData.tests.reduce((sum, test) => {
            const price = getEffectivePrice(test);
            const discount = parseFloat(test.discount) || 0;
            return sum + (price - discount);
        }, 0);
        const panelsTotal = formData.panels.reduce((sum, panel) => {
            return sum + (parseFloat(panel.net_price || panel.price) || 0);
        }, 0);
        const examTypesTotal = formData.exam_types.reduce((sum, e) => {
            return sum + getEffectiveExamPrice(e) - (parseFloat(e.discount) || 0);
        }, 0);
        return testsTotal + panelsTotal + examTypesTotal;
    };

    // Positif = remise (retiré du total), négatif = majoration (ajouté au total)
    const couponDiscount = () => {
        if (couponStatus === 'valid' && couponInfo?.discount_amount) {
            const amount = parseFloat(couponInfo.discount_amount) || 0;
            return couponInfo.is_surcharge ? -amount : Math.min(amount, calculateSubtotal());
        }
        return 0;
    };

    // Carte Privilège : sur les examens individuels seulement, jamais sur les bilans
    // (miroir de apply_privilege_card_discount / is_bilan_item côté serveur, règle du 24/10/2026).
    const privilegeCardDiscount = () => {
        if (!privilegeCardSettings.enabled || !formData.patient?.has_privilege_card) return 0;
        const examensSeuls = formData.tests.reduce((sum, test) => {
            return sum + getEffectivePrice(test) - (parseFloat(test.discount) || 0);
        }, 0);
        return Math.round(examensSeuls * privilegeCardSettings.laboratoryDiscountPercent) / 100;
    };

    const calculateTotal = () => {
        return Math.max(0, calculateSubtotal() - couponDiscount() - privilegeCardDiscount());
    };

    const validateCoupon = async () => {
        const code = couponCode.trim().toUpperCase();
        if (!code) return;
        setCouponStatus('loading');
        setCouponInfo(null);
        try {
            const subtotal = calculateSubtotal();
            const res = await api.post('/documents/coupons/validate/', {
                code,
                invoice_amount: subtotal,
            });
            if (res.data.valid) {
                setCouponStatus('valid');
                setCouponInfo(res.data);
                enqueueSnackbar(`Coupon validé : -${res.data.discount_amount} FCFA`, { variant: 'success' });
            } else {
                setCouponStatus('invalid');
                setCouponInfo({ error: res.data.error });
            }
        } catch (e) {
            setCouponStatus('invalid');
            setCouponInfo({ error: e.response?.data?.error || 'Coupon introuvable.' });
        }
    };

    const clearCoupon = () => {
        setCouponCode('');
        setCouponStatus(null);
        setCouponInfo(null);
    };

    const handleSubmit = async () => {
        if (!formData.patient) {
            enqueueSnackbar('Veuillez sélectionner un patient', { variant: 'warning' });
            return;
        }
        if (formData.tests.length === 0 && formData.panels.length === 0 && formData.exam_types.length === 0) {
            enqueueSnackbar('Veuillez sélectionner au moins un examen, un bilan ou un examen d\'imagerie', { variant: 'warning' });
            return;
        }

        // Les commandes sous-traitées doivent passer par le formulaire batch dédié
        // (qui crée automatiquement la facture de sous-traitance)
        if (formData.subcontractor?.id) {
            enqueueSnackbar(
                'Pour une commande sous-traitée, utilisez la page "Dépôt sous-traitance" afin que la facture soit générée automatiquement.',
                { variant: 'warning', autoHideDuration: 6000 }
            );
            navigate('/healthcare/laboratory/subcontractors/batch-order');
            return;
        }

        setLoading(true);
        let payload = null;
        try {
            payload = {
                patient_id: formData.patient.id,
                prescriber_id: formData.prescriber?.id || null,
                subcontractor_id: formData.subcontractor?.id || null,
                priority: formData.priority,
                clinical_notes: formData.clinical_notes || '',
                payment_method: formData.payment_method || 'cash',
            };
            if (acompte.actif) {
                const montant = parseFloat(acompte.montant) || 0;
                if (montant <= 0 || montant >= calculateTotal()) {
                    enqueueSnackbar("Montant de l'acompte invalide : il doit être supérieur à 0 et inférieur au total", { variant: 'warning' });
                    setLoading(false);
                    return;
                }
                payload.acompte = { montant, date: acompte.date, mode: acompte.mode };
            }

            if (formData.patient.has_privilege_card) {
                if (privilegeCardUsedByMode === 'patient' && privilegeCardUsedByPatient) {
                    payload.privilege_card_used_by_patient_id = privilegeCardUsedByPatient.id;
                } else if (privilegeCardUsedByMode === 'name' && privilegeCardUsedByName) {
                    payload.privilege_card_used_by_name = privilegeCardUsedByName;
                    payload.privilege_card_used_by_relationship = privilegeCardUsedByRelationship;
                }
            }

            if (formData.tests.length > 0) {
                payload.tests_data = formData.tests.map(test => ({
                    test_id: test.id,
                    discount: parseFloat(test.discount) || 0,
                }));
            }

            if (formData.panels.length > 0) {
                payload.panels_data = formData.panels.map(panel => ({
                    panel_id: panel.id,
                }));
            }

            if (formData.exam_types.length > 0) {
                payload.exam_type_ids = formData.exam_types.map(e => e.id);
            }

            const newOrder = await laboratoryAPI.createOrder(payload);
            const linkedImagingOrders = newOrder.linked_imaging_orders || [];

            // Si un coupon valide est saisi, l'appliquer sur la facture générée
            // (celle du labo, ou à défaut celle de l'imagerie liée si la commande
            // ne contenait que des examens d'imagerie — voir cas ci-dessous).
            if (couponStatus === 'valid' && couponCode) {
                try {
                    const invoiceId = newOrder.lab_invoice?.id || newOrder.lab_invoice;
                    if (invoiceId) {
                        await api.post('/documents/coupons/apply/', {
                            code: couponCode.trim().toUpperCase(),
                            invoice_id: invoiceId,
                        });
                        enqueueSnackbar(`Coupon ${couponCode} appliqué sur la facture`, { variant: 'success' });
                    } else {
                        enqueueSnackbar('Ordre créé mais facture introuvable pour appliquer le coupon', { variant: 'warning' });
                    }
                } catch (couponErr) {
                    const msg = couponErr.response?.data?.error || 'Erreur application coupon';
                    enqueueSnackbar(`Ordre créé, mais coupon non appliqué : ${msg}`, { variant: 'warning' });
                }
            }

            // Suivi patients : n'empêche jamais la demande si l'enregistrement échoue.
            let factureCrm = newOrder.lab_invoice?.id || newOrder.lab_invoice;
            if (!factureCrm && linkedImagingOrders.length > 0) {
                // demande d'imagerie seule : la facture est celle de la commande d'imagerie liée
                try {
                    const io = await imagingAPI.getOrder(linkedImagingOrders[0].id);
                    factureCrm = io?.imaging_invoice?.id;
                } catch (e) { /* sans gravité */ }
            }
            if (factureCrm) {
                if (crmInfo.upsold || crmInfo.came_for || crmInfo.note || crmInfo.revisit_date) {
                    await crmAPI.saveInvoiceInfoAfterCreate(factureCrm, {
                        upsold: crmInfo.upsold, came_for: crmInfo.came_for, note: crmInfo.note,
                        revisit_date: crmInfo.revisit_date || null,
                        planned_amount: crmInfo.planned_amount === '' ? null : crmInfo.planned_amount,
                    });
                }
                if (relanceLiee) await crmAPI.linkContactToInvoice(relanceLiee, factureCrm);
            }

            enqueueSnackbar(payload.acompte
                ? `Ordre créé : acompte de ${new Intl.NumberFormat('fr-FR').format(payload.acompte.montant)} XAF enregistré, le reste est à encaisser sur la facture`
                : 'Ordre créé avec succès', { variant: 'success' });

            // Commande sans aucun test labo (uniquement des examens d'imagerie) :
            // la LabOrder créée est vide (pas de facture), la redirection vers son
            // dispatch afficherait une page vide. On redirige plutôt vers la vraie
            // commande d'imagerie liée, où se trouve le contenu facturé.
            if ((!newOrder.items || newOrder.items.length === 0) && linkedImagingOrders.length > 0) {
                navigate(`/healthcare/imaging/${linkedImagingOrders[0].id}`);
            } else {
                navigate(`/healthcare/laboratory/${newOrder.id}/dispatch`);
            }

        } catch (error) {
            if (isOfflineError(error)) {
                const group = buildLabOrderGroup({ payload });
                await enqueueGroup(group);
                enqueueSnackbar('Ordre enregistré hors ligne. Synchronisation automatique dès reconnexion.', { variant: 'info' });
                navigate('/healthcare/laboratory');
                return;
            }
            console.error('Error creating lab order:', error);
            const errorMessage = error?.response?.data?.detail || error?.response?.data?.message ||
                error?.response?.data?.error || 'Erreur lors de la création de l\'ordre de laboratoire';
            enqueueSnackbar(errorMessage, { variant: 'error' });
        } finally {
            setLoading(false);
        }
    };

    return (
        <Box sx={{ p: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3, alignItems: 'center' }}>
                <Stack direction="row" spacing={1} alignItems="center">
                    <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/healthcare/laboratory')}>
                        Retour
                    </Button>
                    <Typography variant="h4" component="h1" sx={{ fontWeight: 600 }}>
                        Nouvel Ordre de Laboratoire
                    </Typography>
                    {formData.patient?.id && (
                        <PatientQuickViewButton patientId={formData.patient.id} patientName={formData.patient.name} size="small" />
                    )}
                </Stack>
                <Button
                    id="manual-btn-creer-ordre"
                    data-testid="lab-btn-submit"
                    variant="contained"
                    startIcon={<SaveIcon />}
                    onClick={handleSubmit}
                    disabled={loading}
                    sx={{ borderRadius: 1.5 }}
                    size="large"
                >
                    Créer l'Ordre
                </Button>
            </Box>

            <Grid container spacing={3}>
                <Grid item xs={12} md={4}>
                    <Card sx={{ mb: 3 }}>
                        <CardContent>
                            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                                <Autocomplete
                                    id="manual-autocomplete-lab-patient"
                                    fullWidth
                                    options={patients}
                                    getOptionLabel={(option) => `${option.name} (${option.patient_number})`}
                                    value={formData.patient}
                                    onChange={(e, v) => setFormData(prev => ({ ...prev, patient: v }))}
                                    renderInput={(params) => <TextField {...params} id="manual-input-lab-patient" label="Rechercher Patient" required inputProps={{...params.inputProps, 'data-testid': 'lab-input-patient'}} />}
                                />
                                <Button
                                    variant="outlined"
                                    sx={{ minWidth: 40, width: 40, height: 56, p: 0 }}
                                    onClick={() => setOpenClientModal(true)}
                                >
                                    <AddIcon />
                                </Button>
                            </Box>

                            {formData.patient && (
                                <Box sx={{ mt: 2, p: 2, bgcolor: 'background.default', borderRadius: 1.5 }}>
                                    <Typography variant="body2"><strong>Âge:</strong> {formData.patient.age} ans</Typography>
                                    <Typography variant="body2"><strong>Sexe:</strong> {formData.patient.gender}</Typography>
                                    <Typography variant="body2" color="error"><strong>Allergies:</strong> {formData.patient.allergies || 'Aucune'}</Typography>
                                </Box>
                            )}

                            {formData.patient?.id && (
                                <>
                                    <Box sx={{ mt: 1.5 }}>
                                        <ProvenanceChips patientId={formData.patient.id} masquerSiRenseigne dense />
                                    </Box>
                                    <Box sx={{ mt: 1.5 }}>
                                        <RelancesEnAttente patientId={formData.patient.id} value={relanceLiee} onChange={setRelanceLiee} />
                                    </Box>
                                    <Box sx={{ mt: 1.5 }}>
                                        <InvoiceCrmPanel value={crmInfo} onChange={setCrmInfo} total={calculateTotal()} />
                                    </Box>
                                </>
                            )}

                            {formData.patient?.has_privilege_card && (
                                <Box sx={{ mt: 2 }}>
                                    <Alert severity="success" sx={{ mb: 1 }}>
                                        Carte Privilège active — {privilegeCardSettings.laboratoryDiscountPercent}% appliqué automatiquement sur les examens individuels (pas sur les bilans).
                                    </Alert>
                                    <TextField
                                        select size="small" fullWidth
                                        label="Carte utilisée par"
                                        value={privilegeCardUsedByMode}
                                        onChange={(e) => setPrivilegeCardUsedByMode(e.target.value)}
                                    >
                                        <MenuItem value="self">Le patient lui-même</MenuItem>
                                        <MenuItem value="patient">Un proche enregistré comme patient</MenuItem>
                                        <MenuItem value="name">Un proche non enregistré</MenuItem>
                                    </TextField>
                                    {privilegeCardUsedByMode === 'patient' && (
                                        <Autocomplete
                                            size="small" sx={{ mt: 1 }}
                                            options={patients}
                                            getOptionLabel={(option) => `${option.name} (${option.patient_number})`}
                                            value={privilegeCardUsedByPatient}
                                            onChange={(_, v) => setPrivilegeCardUsedByPatient(v)}
                                            renderInput={(params) => <TextField {...params} label="Proche (patient)" />}
                                        />
                                    )}
                                    {privilegeCardUsedByMode === 'name' && (
                                        <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                                            <TextField
                                                size="small" fullWidth label="Nom du proche"
                                                value={privilegeCardUsedByName}
                                                onChange={(e) => setPrivilegeCardUsedByName(e.target.value)}
                                            />
                                            <TextField
                                                size="small" fullWidth label="Lien de parenté"
                                                value={privilegeCardUsedByRelationship}
                                                onChange={(e) => setPrivilegeCardUsedByRelationship(e.target.value)}
                                            />
                                        </Stack>
                                    )}
                                </Box>
                            )}
                        </CardContent>
                    </Card>

                    <QuickClientCreateModal
                        open={openClientModal}
                        onClose={() => setOpenClientModal(false)}
                        onSuccess={handleClientCreated}
                    />

                    <Card>
                        <CardContent>
                            <Typography variant="h6" gutterBottom>Prescripteur</Typography>
                            <Autocomplete
                                options={prescribers}
                                getOptionLabel={(option) =>
                                    `${option.full_name || `Dr ${option.last_name} ${option.first_name}`}${option.clinic_name ? ` – ${option.clinic_name}` : ''}`
                                }
                                value={formData.prescriber}
                                onChange={(_, v) => setFormData(prev => ({ ...prev, prescriber: v }))}
                                renderInput={(params) => (
                                    <TextField {...params} label="Prescripteur (optionnel)" size="small" fullWidth />
                                )}
                                isOptionEqualToValue={(a, b) => a.id === b.id}
                            />
                            {formData.prescriber?.pricing_mode === 'custom_price' && (
                                <Alert severity="info" sx={{ mt: 1.5 }}>
                                    Ce prescripteur est en mode "prix libre" — ses prix personnalisés (quand définis) remplacent le tarif catalogue pour les tests/examens sélectionnés ci-dessous.
                                </Alert>
                            )}
                            {formData.prescriber?.pricing_mode === 'subcontract' && (
                                <Alert severity="info" sx={{ mt: 1.5 }}>
                                    <strong>Prescripteur sous-traitant</strong> — ses tarifs négociés remplacent le prix
                                    catalogue pour les examens sélectionnés ci-dessous. Le rapport reste à l'en-tête de
                                    la clinique et rien ne lui est reversé.
                                    {formData.prescriber?.show_on_report === false && " Son nom n'apparaîtra pas sur le rapport."}
                                </Alert>
                            )}

                            {subcontractors.length > 0 && (
                                <>
                                    <Divider sx={{ my: 2 }} />
                                    <Typography variant="h6" gutterBottom>Sous-traitance</Typography>
                                    <Autocomplete
                                        options={[{ id: null, name: 'Réalisé en interne' }, ...subcontractors]}
                                        getOptionLabel={(option) => option.name}
                                        value={formData.subcontractor || { id: null, name: 'Réalisé en interne' }}
                                        onChange={async (_, v) => {
                                            const sub = v?.id ? v : null;
                                            setFormData(prev => ({ ...prev, subcontractor: sub }));
                                            if (sub?.id) {
                                                try {
                                                    const data = await laboratoryAPI.getSubcontractorTests(sub.id);
                                                    const priceMap = {};
                                                    (data.tests || []).forEach(t => {
                                                        if (t.has_subcontractor_price) {
                                                            priceMap[t.id] = t.subcontractor_price;
                                                        }
                                                    });
                                                    setSubcontractorPrices(priceMap);
                                                } catch { setSubcontractorPrices({}); }
                                            } else {
                                                setSubcontractorPrices({});
                                            }
                                        }}
                                        renderInput={(params) => (
                                            <TextField {...params} label="Laboratoire sous-traitant" size="small" fullWidth
                                                helperText={formData.subcontractor ? `Tarifs sous-traitance appliqués` : 'Optionnel — laisser vide pour analyse interne'} />
                                        )}
                                        isOptionEqualToValue={(a, b) => a.id === b.id}
                                    />
                                    {formData.subcontractor && (
                                        <Chip
                                            size="small"
                                            label={`Sous-traité à ${formData.subcontractor.name}`}
                                            color="warning"
                                            sx={{ mt: 1 }}
                                        />
                                    )}
                                </>
                            )}

                            <Divider sx={{ my: 2 }} />

                            <Typography variant="h6" gutterBottom>Priorité</Typography>
                            <TextField
                                fullWidth
                                select
                                value={formData.priority}
                                onChange={(e) => setFormData(prev => ({ ...prev, priority: e.target.value }))}
                            >
                                <MenuItem value="routine">Routine</MenuItem>
                                <MenuItem value="urgent">Urgente</MenuItem>
                                <MenuItem value="stat">STAT (Immédiat)</MenuItem>
                            </TextField>

                            <Divider sx={{ my: 2 }} />

                            <Typography variant="h6" gutterBottom>Méthode de Paiement</Typography>
                            <TextField
                                fullWidth
                                select
                                value={formData.payment_method}
                                onChange={(e) => setFormData(prev => ({ ...prev, payment_method: e.target.value }))}
                            >
                                <MenuItem value="cash">Espèces</MenuItem>
                                <MenuItem value="mobile_money">Mobile Money</MenuItem>
                                <MenuItem value="card">Carte Bancaire</MenuItem>
                                <MenuItem value="insurance">Assurance</MenuItem>
                                <MenuItem value="other">Autre</MenuItem>
                            </TextField>

                            {!formData.subcontractor && (
                                <Box sx={{ mt: 1.5 }}>
                                    <AcompteFields value={acompte} onChange={setAcompte} total={calculateTotal()} />
                                </Box>
                            )}

                            <Divider sx={{ my: 2 }} />

                            <Typography variant="h6" gutterBottom>Résumé</Typography>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                <Typography>Examens sélectionnés:</Typography>
                                <Typography fontWeight="bold">{formData.tests.length}</Typography>
                            </Box>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                <Typography>Bilans sélectionnés:</Typography>
                                <Typography fontWeight="bold">{formData.panels.length}</Typography>
                            </Box>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                <Typography>Examens imagerie:</Typography>
                                <Typography fontWeight="bold">{formData.exam_types.length}</Typography>
                            </Box>

                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1, mt: 1 }}>
                                <Typography variant="body2">Sous-total:</Typography>
                                <Typography variant="body2" fontWeight="bold">
                                    {new Intl.NumberFormat('fr-FR').format(calculateSubtotal())} XAF
                                </Typography>
                            </Box>

                            {/* Coupon de réduction */}
                            <Box sx={{ mt: 1, mb: 1 }}>
                                <Typography variant="body2" sx={{ mb: 0.5, fontWeight: 600 }}>
                                    Coupon de réduction
                                </Typography>
                                <Stack direction="row" spacing={1} alignItems="center">
                                    <TextField
                                        size="small"
                                        placeholder="Code coupon"
                                        value={couponCode}
                                        onChange={(e) => {
                                            setCouponCode(e.target.value);
                                            if (couponStatus) {
                                                setCouponStatus(null);
                                                setCouponInfo(null);
                                            }
                                        }}
                                        disabled={couponStatus === 'valid' || couponStatus === 'loading'}
                                        sx={{ flex: 1 }}
                                        error={couponStatus === 'invalid'}
                                        helperText={
                                            couponStatus === 'invalid'
                                                ? (couponInfo?.error || 'Coupon invalide')
                                                : couponStatus === 'valid'
                                                ? `${couponInfo?.label || ''} — ${new Intl.NumberFormat('fr-FR').format(couponInfo?.discount_amount || 0)} FCFA`
                                                : ''
                                        }
                                    />
                                    {couponStatus !== 'valid' ? (
                                        <Button
                                            variant="outlined"
                                            size="small"
                                            onClick={validateCoupon}
                                            disabled={!couponCode.trim() || couponStatus === 'loading'}
                                        >
                                            {couponStatus === 'loading' ? '...' : 'Valider'}
                                        </Button>
                                    ) : (
                                        <Button
                                            variant="outlined"
                                            color="error"
                                            size="small"
                                            onClick={clearCoupon}
                                        >
                                            Retirer
                                        </Button>
                                    )}
                                </Stack>
                            </Box>

                            {couponDiscount() !== 0 && (
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                    <Typography variant="body2" color={couponDiscount() < 0 ? 'warning.main' : 'error.main'}>
                                        {couponDiscount() < 0 ? 'Majoration coupon:' : 'Remise coupon:'}
                                    </Typography>
                                    <Typography variant="body2" color={couponDiscount() < 0 ? 'warning.main' : 'error.main'} fontWeight="bold">
                                        {couponDiscount() < 0 ? '+' : '−'}{new Intl.NumberFormat('fr-FR').format(Math.abs(couponDiscount()))} XAF
                                    </Typography>
                                </Box>
                            )}

                            {privilegeCardDiscount() > 0 && (
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                    <Typography variant="body2" color="success.main">
                                        Réduction Carte Privilège ({privilegeCardSettings.laboratoryDiscountPercent}% sur les examens, hors bilans) :
                                    </Typography>
                                    <Typography variant="body2" color="success.main" fontWeight="bold">
                                        −{new Intl.NumberFormat('fr-FR').format(privilegeCardDiscount())} XAF
                                    </Typography>
                                </Box>
                            )}

                            <Divider sx={{ my: 1 }} />
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 2 }}>
                                <Typography variant="h6">Total:</Typography>
                                <Typography variant="h6" color="primary" fontWeight="bold">
                                    {new Intl.NumberFormat('fr-FR').format(calculateTotal())} XAF
                                </Typography>
                            </Box>
                        </CardContent>
                    </Card>
                </Grid>

                <Grid item xs={12} md={8}>
                    <Card sx={{ mb: 3 }}>
                        <CardContent>
                            <Typography variant="h6" gutterBottom>Notes Cliniques</Typography>
                            <TextField
                                fullWidth
                                multiline
                                rows={3}
                                value={formData.clinical_notes}
                                onChange={(e) => setFormData(prev => ({ ...prev, clinical_notes: e.target.value }))}
                                placeholder="Informations cliniques pertinentes, symptômes, diagnostic suspecté..."
                            />
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent>
                            <Tabs value={selectionTab} onChange={(_, v) => setSelectionTab(v)} sx={{ mb: 2 }}>
                                <Tab value={0} label={`Examens Labo (${formData.tests.length} sélectionnés)`} />
                                <Tab value={1} label={`Imagerie (${formData.exam_types.length} sélectionnés)`} />
                                <Tab value={2} label={`Bilans (${formData.panels.length} sélectionnés)`} />
                            </Tabs>

                            {/* Tab 0: Examens individuels */}
                            {selectionTab === 0 && (<>
                                <Grid container spacing={2} sx={{ mb: 2 }}>
                                    <Grid item xs={12} md={6}>
                                        <TextField
                                            fullWidth
                                            size="small"
                                            placeholder="Rechercher un test..."
                                            value={searchTerm}
                                            onChange={(e) => setSearchTerm(e.target.value)}
                                            InputProps={{
                                                startAdornment: (
                                                    <InputAdornment position="start"><SearchIcon /></InputAdornment>
                                                ),
                                            }}
                                        />
                                    </Grid>
                                    <Grid item xs={12} md={6}>
                                        <TextField
                                            fullWidth
                                            size="small"
                                            select
                                            value={categoryFilter}
                                            onChange={(e) => setCategoryFilter(e.target.value)}
                                            label="Catégorie"
                                        >
                                            <MenuItem value="">Toutes les catégories</MenuItem>
                                            {categories.map((cat) => (
                                                <MenuItem key={cat.id} value={cat.id}>{cat.name}</MenuItem>
                                            ))}
                                        </TextField>
                                    </Grid>
                                </Grid>

                                <TableContainer sx={{ maxHeight: 400 }}>
                                    <Table stickyHeader size="small">
                                        <TableHead>
                                            <TableRow>
                                                <TableCell>Nom du Test</TableCell>
                                                <TableCell>Catégorie</TableCell>
                                                <TableCell>Prix</TableCell>
                                                <TableCell>Réduction</TableCell>
                                                <TableCell align="center">Sélection</TableCell>
                                            </TableRow>
                                        </TableHead>
                                        <TableBody>
                                            {filteredTests.map((test) => {
                                                const isSelected = formData.tests.some(t => t.id === test.id);
                                                return (
                                                    <TableRow
                                                        key={test.id}
                                                        hover
                                                        onClick={() => handleTestToggle(test)}
                                                        sx={{ cursor: 'pointer', backgroundColor: isSelected ? 'action.selected' : 'inherit' }}
                                                    >
                                                        <TableCell>
                                                            <Typography fontWeight={isSelected ? 'bold' : 'normal'}>{test.name}</Typography>
                                                            {test.test_code && (
                                                                <Typography variant="caption" color="text.secondary">{test.test_code}</Typography>
                                                            )}
                                                        </TableCell>
                                                        <TableCell>
                                                            <Chip label={test.category_name || 'N/A'} size="small" variant="outlined" />
                                                        </TableCell>
                                                        <TableCell>
                                            {getEffectivePrice(test)} XAF
                                            {subcontractorPrices[test.id] !== undefined && (
                                                <Typography variant="caption" color="text.secondary" display="block">
                                                    (catalogue: {test.price || 0})
                                                </Typography>
                                            )}
                                        </TableCell>
                                                        <TableCell onClick={(e) => e.stopPropagation()}>
                                                            {isSelected ? (
                                                                <TextField
                                                                    size="small"
                                                                    type="number"
                                                                    value={formData.tests.find(t => t.id === test.id).discount || 0}
                                                                    onChange={(e) => handleDiscountChange(test.id, e.target.value)}
                                                                    sx={{ width: 100 }}
                                                                    InputProps={{ endAdornment: <InputAdornment position="end">XAF</InputAdornment> }}
                                                                />
                                                            ) : (
                                                                <Typography variant="body2" color="text.secondary">{test.discount || 0} XAF</Typography>
                                                            )}
                                                        </TableCell>
                                                        <TableCell align="center">
                                                            {isSelected ? <Chip label="✓" color="primary" size="small" /> : <Chip label="+" variant="outlined" size="small" />}
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                        </TableBody>
                                    </Table>
                                </TableContainer>
                                {filteredTests.length === 0 && (
                                    <Box sx={{ textAlign: 'center', py: 4 }}>
                                        <Typography color="text.secondary">
                                            {tests.length === 0
                                                ? "Aucun test disponible."
                                                : "Aucun test ne correspond aux critères."}
                                        </Typography>
                                    </Box>
                                )}
                            </>)}

                            {/* Tab 1: Examens d'imagerie individuels */}
                            {selectionTab === 1 && (<>
                                <Grid container spacing={2} sx={{ mb: 2 }}>
                                    <Grid item xs={12} md={6}>
                                        <TextField
                                            fullWidth
                                            size="small"
                                            placeholder="Rechercher un examen d'imagerie..."
                                            value={examSearchTerm}
                                            onChange={(e) => setExamSearchTerm(e.target.value)}
                                            InputProps={{
                                                startAdornment: (
                                                    <InputAdornment position="start"><SearchIcon /></InputAdornment>
                                                ),
                                            }}
                                        />
                                    </Grid>
                                    <Grid item xs={12} md={6}>
                                        <TextField
                                            fullWidth
                                            size="small"
                                            select
                                            value={examCategoryFilter}
                                            onChange={(e) => setExamCategoryFilter(e.target.value)}
                                            label="Catégorie"
                                        >
                                            <MenuItem value="">Toutes les catégories</MenuItem>
                                            {imagingCategories.map((cat) => (
                                                <MenuItem key={cat.id} value={cat.id}>{cat.name}</MenuItem>
                                            ))}
                                        </TextField>
                                    </Grid>
                                </Grid>

                                <TableContainer sx={{ maxHeight: 400 }}>
                                    <Table stickyHeader size="small">
                                        <TableHead>
                                            <TableRow>
                                                <TableCell>Examen</TableCell>
                                                <TableCell>Modalité</TableCell>
                                                <TableCell>Prix</TableCell>
                                                <TableCell align="center">Sélection</TableCell>
                                            </TableRow>
                                        </TableHead>
                                        <TableBody>
                                            {filteredExamTypes.map((exam) => {
                                                const isSelected = formData.exam_types.some(e => e.id === exam.id);
                                                return (
                                                    <TableRow
                                                        key={exam.id}
                                                        hover
                                                        onClick={() => handleExamTypeToggle(exam)}
                                                        sx={{ cursor: 'pointer', backgroundColor: isSelected ? 'action.selected' : 'inherit' }}
                                                    >
                                                        <TableCell>
                                                            <Typography fontWeight={isSelected ? 'bold' : 'normal'}>{exam.name}</Typography>
                                                            {exam.exam_code && (
                                                                <Typography variant="caption" color="text.secondary">{exam.exam_code}</Typography>
                                                            )}
                                                        </TableCell>
                                                        <TableCell>
                                                            <Chip label={exam.modality_display || exam.modality} size="small" variant="outlined" />
                                                        </TableCell>
                                                        <TableCell>{exam.price} XAF</TableCell>
                                                        <TableCell align="center">
                                                            {isSelected ? <Chip label="✓" color="primary" size="small" /> : <Chip label="+" variant="outlined" size="small" />}
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                        </TableBody>
                                    </Table>
                                </TableContainer>
                                {filteredExamTypes.length === 0 && (
                                    <Box sx={{ textAlign: 'center', py: 4 }}>
                                        <Typography color="text.secondary">
                                            {examTypes.length === 0
                                                ? "Aucun examen d'imagerie disponible."
                                                : "Aucun examen ne correspond aux critères."}
                                        </Typography>
                                    </Box>
                                )}
                            </>)}

                            {/* Tab 2: Bilans */}
                            {selectionTab === 2 && (<>
                                <TableContainer sx={{ maxHeight: 400 }}>
                                    <Table stickyHeader size="small">
                                        <TableHead>
                                            <TableRow>
                                                <TableCell>Bilan</TableCell>
                                                <TableCell>Examens inclus</TableCell>
                                                <TableCell align="right">Prix forfaitaire</TableCell>
                                                <TableCell align="center">Sélection</TableCell>
                                            </TableRow>
                                        </TableHead>
                                        <TableBody>
                                            {panels.length === 0 ? (
                                                <TableRow>
                                                    <TableCell colSpan={4} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                                                        Aucun bilan configuré. Créez des bilans dans le Catalogue Bilans.
                                                    </TableCell>
                                                </TableRow>
                                            ) : panels.map((panel) => {
                                                const isSelected = formData.panels.some(p => p.id === panel.id);
                                                const netPrice = parseFloat(panel.net_price || panel.price) || 0;
                                                return (
                                                    <TableRow
                                                        key={panel.id}
                                                        hover
                                                        onClick={() => handlePanelToggle(panel)}
                                                        sx={{ cursor: 'pointer', backgroundColor: isSelected ? 'action.selected' : 'inherit' }}
                                                    >
                                                        <TableCell>
                                                            <Typography fontWeight={isSelected ? 'bold' : 'normal'}>{panel.name}</Typography>
                                                            <Typography variant="caption" color="text.secondary">{panel.code}</Typography>
                                                        </TableCell>
                                                        <TableCell>
                                                            <Box display="flex" flexWrap="wrap" gap={0.5}>
                                                                {(panel.tests_detail || []).map(t => (
                                                                    <Chip key={t.id} label={t.test_code} size="small" variant="outlined" />
                                                                ))}
                                                                {(panel.imaging_exam_types_detail || []).map(e => (
                                                                    <Chip key={e.id} label={e.short_name || e.name} size="small" variant="outlined" color="secondary" />
                                                                ))}
                                                            </Box>
                                                        </TableCell>
                                                        <TableCell align="right">
                                                            <Typography fontWeight={600} color="primary">
                                                                {netPrice.toLocaleString()} XAF
                                                            </Typography>
                                                        </TableCell>
                                                        <TableCell align="center">
                                                            {isSelected ? <Chip label="✓" color="primary" size="small" /> : <Chip label="+" variant="outlined" size="small" />}
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                        </TableBody>
                                    </Table>
                                </TableContainer>
                            </>)}
                        </CardContent>
                    </Card>
                </Grid>
            </Grid>
        </Box>
    );
};

export default LabOrderForm;
