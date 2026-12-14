import React, { useState, useEffect } from 'react';
import {
    Box,
    Button,
    Card,
    CardContent,
    Grid,
    Typography,
    Divider,
    Chip,
    Accordion,
    AccordionSummary,
    AccordionDetails,
    Stack,
    Paper,
    CircularProgress
} from '@mui/material';
import {
    Edit as EditIcon,
    PictureAsPdf as PdfIcon,
    ArrowBack as ArrowBackIcon,
    ArrowForward as ArrowForwardIcon,
    ExpandMore as ExpandMoreIcon,
    Medication as MedicationIcon,
    Assignment as AssignmentIcon
} from '@mui/icons-material';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import useCurrentUser from '../../../hooks/useCurrentUser';
import consultationAPI from '../../../services/consultationAPI';
import PrintModal from '../../../components/PrintModal';
import { formatDate } from '../../../utils/formatters';
import ConsultationTimer from '../../../components/healthcare/ConsultationTimer';

const ConsultationDetail = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { user } = useCurrentUser();
    const { id } = useParams();
    const { enqueueSnackbar } = useSnackbar();

    const [loading, setLoading] = useState(true);
    const [consultation, setConsultation] = useState(null);
    const [printModalOpen, setPrintModalOpen] = useState(false);
    const [printModalType, setPrintModalType] = useState(null);
    const [generatingPdf, setGeneratingPdf] = useState(false);

    const fetchData = async () => {
        try {
            setLoading(true);
            const data = await consultationAPI.getConsultation(id);
            setConsultation(data);
        } catch (error) {
            console.error('Fetch error:', error);
            enqueueSnackbar('Erreur lors du chargement de la consultation', { variant: 'error' });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, [id]);

    const handleTimerAction = async (timestamp, field) => {
        try {
            await consultationAPI.updateConsultation(id, { [field]: timestamp });
            fetchData();
        } catch (error) {
            console.error('Timer update error:', error);
        }
    };

    const handlePrintAction = async (action) => {
        if (!printModalType) return;
        setGeneratingPdf(true);
        try {
            let blob;
            let filename;
            if (printModalType === 'report') {
                blob = await consultationAPI.getConsultationReportPDF(id);
                filename = `rapport_${consultation.consultation_number}.pdf`;
            } else if (printModalType === 'prescription') {
                if (consultation.prescriptions?.length > 0) {
                    blob = await consultationAPI.getPrescriptionPDF(consultation.prescriptions[0].id);
                    filename = `ordonnance_${consultation.consultation_number}.pdf`;
                } else {
                    enqueueSnackbar('Aucune ordonnance', { variant: 'warning' });
                    return;
                }
            }

            if (action === 'download') {
                const url = window.URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.setAttribute('download', filename);
                document.body.appendChild(link);
                link.click();
                link.remove();
            } else {
                const url = window.URL.createObjectURL(blob);
                window.open(url, '_blank');
            }
            setPrintModalOpen(false);
        } catch (error) {
            console.error('PDF error:', error);
            enqueueSnackbar('Erreur lors de la génération du PDF', { variant: 'error' });
        } finally {
            setGeneratingPdf(false);
        }
    };

    if (loading || !consultation) return <Box sx={{ display: 'flex', justifyContent: 'center', p: 5 }}><CircularProgress /></Box>;

    return (
        <Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2, alignItems: { xs: 'flex-start', sm: 'center' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 1.5 }}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                    <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/healthcare/consultations')}>Retour</Button>
                    <Box>
                        <Typography component="h2" sx={{ fontWeight: 600, fontSize: { xs: '1.125rem', sm: '1.25rem' } }}>{consultation.patient_name}</Typography>
                        {consultation.doctor_name && (
                            <Typography variant="body2" color="text.secondary">
                                Terminé par : <strong>{consultation.doctor_name}</strong>
                            </Typography>
                        )}
                    </Box>
                </Stack>
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                    <Button data-testid="consult-detail-btn-report" variant="outlined" startIcon={<PdfIcon />} onClick={() => { setPrintModalType('report'); setPrintModalOpen(true); }}>Rapport</Button>
                    {(!consultation.status || consultation.status !== 'completed' || (consultation.completed_by === user?.id)) && (
                        <Button variant="outlined" startIcon={<EditIcon />} onClick={() => navigate(`/healthcare/consultations/${id}/edit`)}>Modifier</Button>
                    )}
                    <Button variant="contained" onClick={async () => {
                        const next = await consultationAPI.getNextPatient();
                        if (next?.id) navigate(`/healthcare/consultations/${next.id}/edit`);
                        else navigate('/healthcare/consultations');
                    }}>Suivant</Button>
                </Box>
            </Box>

            <Box sx={{ mb: 2 }}>
                <ConsultationTimer
                    onStart={(t) => handleTimerAction(t, 'started_at')}
                    onEnd={(t) => handleTimerAction(t, 'ended_at')}
                    initialStartTime={consultation.started_at}
                    initialEndTime={consultation.ended_at}
                    compact
                />
            </Box>

            <Grid container spacing={2}>
                <Grid item xs={12} md={3}>
                    <Paper variant="outlined" sx={{ p: 2, borderRadius: 1.5 }}>
                        <Typography variant="body1" fontWeight={600} sx={{ cursor: consultation.patient ? 'pointer' : 'default' }} onClick={() => consultation.patient && navigate(`/healthcare/patients/${consultation.patient}`)}>{consultation.patient_name}</Typography>
                        <Typography variant="caption" display="block" gutterBottom>{consultation.patient_number}</Typography>
                        <Divider sx={{ my: 1 }} />
                        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                            <Chip label={`T°: ${consultation.temperature || '-'}`} size="small" />
                            <Chip label={`TA: ${consultation.blood_pressure || '-'}`} size="small" />
                            <Chip label={`FC: ${consultation.heart_rate || '-'}`} size="small" />
                            <Chip label={`IMC: ${consultation.bmi || '-'}`} size="small" />
                        </Box>
                    </Paper>
                </Grid>

                <Grid item xs={12} md={6}>
                    <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: 1.5 }}>
                        <Stack spacing={2}>
                            {(consultation.specialty && consultation.specialty !== 'general') || consultation.practitioner_name ? (
                                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                                    {consultation.specialty && consultation.specialty !== 'general' && <Chip size="small" variant="outlined" label={consultation.specialty_display} />}
                                    {consultation.practitioner_name && <Chip size="small" variant="outlined" label={/^dr\.?\s/i.test(consultation.practitioner_name) ? consultation.practitioner_name : `Dr ${consultation.practitioner_name}`} />}
                                </Box>
                            ) : null}
                            <Box><Typography variant="caption" color="text.secondary" fontWeight={500}>Motif</Typography><Typography variant="body2" sx={{ whiteSpace: 'pre-line' }}>{consultation.chief_complaint}</Typography></Box>
                            {consultation.physical_examination && (
                                <Box><Typography variant="caption" color="text.secondary" fontWeight={500}>Examen physique</Typography><Typography variant="body2" sx={{ whiteSpace: 'pre-line' }}>{consultation.physical_examination}</Typography></Box>
                            )}
                            {consultation.specialty_data?.resume && (
                                <Box><Typography variant="caption" fontWeight={700}>EXAMEN — {(consultation.specialty_display || '').toUpperCase()}</Typography>
                                    <Typography variant="body2" sx={{ whiteSpace: 'pre-line' }}>{consultation.specialty_data.resume}</Typography></Box>
                            )}
                            {consultation.photos?.length > 0 && (
                                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                                    {consultation.photos.map(p => (
                                        <Box key={p.id} component="a" href={p.url} target="_blank" rel="noreferrer" sx={{ textAlign: 'center', textDecoration: 'none', color: 'text.secondary' }}>
                                            <Box component="img" src={p.url} alt={p.moment_display} sx={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 1, border: 1, borderColor: 'divider', display: 'block' }} />
                                            <Typography variant="caption">{p.moment_display}</Typography>
                                        </Box>
                                    ))}
                                </Box>
                            )}
                            <Box><Typography variant="caption" color="text.secondary" fontWeight={500}>Diagnostic</Typography><Typography variant="body2" fontWeight={600} sx={{ whiteSpace: 'pre-line' }}>{consultation.diagnosis}</Typography></Box>
                            {consultation.follow_up_date && (
                                <Box><Typography variant="caption" color="text.secondary" fontWeight={500}>À revoir le</Typography><Typography variant="body2">{new Date(consultation.follow_up_date).toLocaleDateString('fr-FR')}</Typography></Box>
                            )}
                            <Accordion elevation={0} variant="outlined" disableGutters>
                                <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography variant="caption" color="text.secondary" fontWeight={500}>Antécédents</Typography></AccordionSummary>
                                <AccordionDetails>
                                    <Typography variant="caption" display="block">Médicaux: {consultation.antecedents_medical || '-'}</Typography>
                                    <Typography variant="caption" display="block">Chirurgicaux: {consultation.antecedents_surgical || '-'}</Typography>
                                    <Typography variant="caption" display="block">Allergies: {consultation.antecedents_immuno_allergies || '-'}</Typography>
                                </AccordionDetails>
                            </Accordion>
                            <Box><Typography variant="caption" color="text.secondary" fontWeight={500}>Plan de traitement</Typography><Typography variant="body2">{consultation.treatment_plan}</Typography></Box>
                        </Stack>
                    </Paper>

                    <Accordion defaultExpanded elevation={0} variant="outlined" disableGutters sx={{ borderRadius: 1.5, '&:before': { display: 'none' } }}>
                        <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ borderBottom: '1px solid', borderColor: 'divider' }}>
                            <MedicationIcon sx={{ mr: 1, color: 'text.secondary' }} fontSize="small" /><Typography variant="body2" fontWeight={600}>Ordonnance</Typography>
                        </AccordionSummary>
                        <AccordionDetails>
                            {consultation.prescriptions?.map((p, i) => (
                                <Box key={i} sx={{ mb: 2 }}>
                                    <Typography variant="caption" fontWeight={700}>Ordonnance N° {p.prescription_number}</Typography>
                                    {p.items?.map((item, idx) => (
                                        <Box key={idx} sx={{ pl: 1, borderLeft: '2px solid', borderColor: 'primary.main', mt: 1 }}>
                                            <Typography variant="body2" fontWeight={700}>{[item.medication_name, item.dosage].filter(Boolean).join(' — ')}</Typography>
                                            <Typography variant="caption" color="text.secondary">{[item.frequency, item.duration, item.instructions].filter(Boolean).join(' · ')}</Typography>
                                        </Box>
                                    ))}
                                </Box>
                            ))}
                        </AccordionDetails>
                    </Accordion>

                    {(consultation.prescribed_lab_tests_data?.length > 0 || consultation.prescribed_imaging_exam_types_data?.length > 0 || consultation.complementary_exams || consultation.imaging) && (
                        <Accordion defaultExpanded elevation={0} variant="outlined" disableGutters sx={{ mt: 2, borderRadius: 1.5, '&:before': { display: 'none' } }}>
                            <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ borderBottom: '1px solid', borderColor: 'divider' }}>
                                <AssignmentIcon sx={{ mr: 1, color: 'text.secondary' }} fontSize="small" /><Typography variant="body2" fontWeight={600}>Examens et analyses</Typography>
                            </AccordionSummary>
                            <AccordionDetails>
                                {consultation.prescribed_lab_tests_data?.length > 0 && (
                                    <Box sx={{ mb: 2 }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={500} display="block" gutterBottom>Laboratoire</Typography>
                                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                                            {consultation.prescribed_lab_tests_data.map((test, i) => (
                                                <Chip key={i} label={`${test.test_code} - ${test.name}`} variant="outlined" size="small" />
                                            ))}
                                        </Box>
                                    </Box>
                                )}
                                {consultation.prescribed_imaging_exam_types_data?.length > 0 && (
                                    <Box sx={{ mb: 2 }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={500} display="block" gutterBottom>Imagerie</Typography>
                                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                                            {consultation.prescribed_imaging_exam_types_data.map((exam, i) => (
                                                <Chip key={i} label={exam.exam_code ? `${exam.exam_code} - ${exam.name}` : exam.name} variant="outlined" size="small" />
                                            ))}
                                        </Box>
                                    </Box>
                                )}
                                {consultation.complementary_exams && (
                                    <Box sx={{ mb: 2 }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={500} display="block">Autres examens</Typography>
                                        <Typography variant="body2">{consultation.complementary_exams}</Typography>
                                    </Box>
                                )}
                                {consultation.imaging && (
                                    <Box>
                                        <Typography variant="caption" color="text.secondary" fontWeight={500} display="block">Imagerie</Typography>
                                        <Typography variant="body2">{consultation.imaging}</Typography>
                                    </Box>
                                )}
                            </AccordionDetails>
                        </Accordion>
                    )}
                </Grid>

                <Grid item xs={12} md={3}>
                    <Paper variant="outlined" sx={{ p: 2, borderRadius: 1.5 }}>
                        <Typography variant="caption" fontWeight={500} color="text.secondary">Instructions au patient</Typography>
                        <Typography variant="body2" sx={{ mt: 1 }}>{consultation.patient_instructions || 'Aucune instruction'}</Typography>
                    </Paper>
                </Grid>
            </Grid>

            <PrintModal
                open={printModalOpen}
                onClose={() => setPrintModalOpen(false)}
                title={printModalType === 'report' ? "Rapport" : "Ordonnance"}
                loading={generatingPdf}
                onPreview={() => handlePrintAction('preview')}
                onPrint={() => handlePrintAction('print')}
                onDownload={() => handlePrintAction('download')}
            />
        </Box>
    );
};

export default ConsultationDetail;
