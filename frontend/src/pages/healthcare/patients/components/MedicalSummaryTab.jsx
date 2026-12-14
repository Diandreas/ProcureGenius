import React, { useState, useEffect } from 'react';
import {
    Box,
    Typography,
    Chip,
    CircularProgress,
    Divider,
    Avatar,
} from '@mui/material';
import {
    Warning as WarningIcon,
    Favorite as HeartIcon,
    Science as LabIcon,
    MedicalServices as ConsultIcon,
    LocalPharmacy as RxIcon,
    TrackChanges as FollowUpIcon,
    Thermostat as TempIcon,
    MonitorWeight as WeightIcon,
    Air as RespIcon,
    WaterDrop as GlucoseIcon,
    ErrorOutline as CriticalIcon,
} from '@mui/icons-material';
import patientAPI from '../../../../services/patientAPI';
import { formatDate } from '../../../../utils/formatters';
import { StatusChip, StatTile, StatStrip, SectionCard, InfoRow } from '../../../../components/healthcare/HealthUI';

const MedicalSummaryTab = ({ patientId, initialSummary = null }) => {
    const [loading, setLoading] = useState(false);
    const [summary, setSummary] = useState(null);

    useEffect(() => {
        if (initialSummary) {
            setSummary(initialSummary);
            return;
        }
        let cancelled = false;
        setLoading(true);
        patientAPI.getMedicalSummary(patientId)
            .then(data => { if (!cancelled) setSummary(data); })
            .catch(err => console.error('Error fetching medical summary:', err))
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [patientId]);

    if (loading) {
        return (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                <CircularProgress />
            </Box>
        );
    }

    if (!summary) {
        return <Typography color="text.secondary">Impossible de charger le résumé médical.</Typography>;
    }

    const v = summary.latest_vitals;
    const hasCritical = summary.abnormal_results?.some(r => r.is_critical);

    const lc = summary.last_consultation;

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>

            {/* Alertes et compteurs */}
            <StatStrip cols={6} sx={{ mb: 0, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(0, 1fr))', lg: 'repeat(6, minmax(0, 1fr))' } }}>
                <StatTile label="Groupe sanguin" value={summary.alerts?.blood_type || '—'} />
                <StatTile
                    label="Allergies"
                    value={<Typography component="span" sx={{ fontSize: '0.875rem', fontWeight: 600, color: summary.alerts?.allergies ? 'error.main' : 'text.primary' }}>{summary.alerts?.allergies || 'Aucune connue'}</Typography>}
                    tone={summary.alerts?.allergies ? 'error' : undefined}
                />
                <StatTile
                    label="Conditions chroniques"
                    value={<Typography component="span" sx={{ fontSize: '0.875rem', fontWeight: 600 }}>{summary.alerts?.chronic_conditions || 'Aucune'}</Typography>}
                />
                <StatTile label="Consultations" value={summary.statistics?.total_consultations ?? 0} />
                <StatTile label="Examens labo" value={summary.statistics?.total_lab_orders ?? 0} />
                <StatTile label="Visites" value={summary.statistics?.total_visits ?? 0} />
            </StatStrip>

            {/* Paramètres vitaux */}
            {v && (
                <SectionCard
                    title="Derniers paramètres vitaux"
                    actions={v.date ? <Typography variant="caption" color="text.secondary">{formatDate(v.date)}</Typography> : null}
                    contentSx={{ p: 0 }}
                >
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0,1fr))', sm: 'repeat(4, minmax(0,1fr))', md: 'repeat(7, minmax(0,1fr))' } }}>
                        {v.systolic && v.diastolic && <VitalCard label="Tension" value={`${v.systolic}/${v.diastolic}`} unit="mmHg" />}
                        {v.temperature && <VitalCard label="Température" value={v.temperature} unit="°C" />}
                        {v.heart_rate && <VitalCard label="Fréq. cardiaque" value={v.heart_rate} unit="bpm" />}
                        {v.spo2 && <VitalCard label="SpO2" value={v.spo2} unit="%" />}
                        {v.respiratory_rate && <VitalCard label="Fréq. resp." value={v.respiratory_rate} unit="c/min" />}
                        {v.weight && <VitalCard label="Poids" value={v.weight} unit="kg" />}
                        {v.blood_glucose && <VitalCard label="Glycémie" value={v.blood_glucose} unit="g/L" />}
                    </Box>
                </SectionCard>
            )}

            {/* Résultats anormaux + ordonnances */}
            {(summary.abnormal_results?.length > 0 || summary.active_prescriptions?.length > 0) && (
                <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: summary.abnormal_results?.length > 0 && summary.active_prescriptions?.length > 0 ? '1fr 1fr' : '1fr' }, alignItems: 'start' }}>
                    {summary.abnormal_results?.length > 0 && (
                        <SectionCard
                            title="Résultats anormaux récents"
                            actions={<StatusChip label={summary.abnormal_results.length} tone={hasCritical ? 'error' : 'warning'} />}
                            noPadding
                        >
                            {summary.abnormal_results.map((r, i) => (
                                <Box key={i} sx={{ px: 2, py: 1.25, borderTop: i ? '1px solid' : 'none', borderColor: 'divider', display: 'flex', justifyContent: 'space-between', gap: 2 }}>
                                    <Box sx={{ minWidth: 0 }}>
                                        <Typography variant="body2" fontWeight={600}>{r.test_name}</Typography>
                                        <Typography variant="caption" color="text.secondary">
                                            Réf. {r.reference_range || '—'}{r.date ? ` · ${formatDate(r.date)}` : ''}
                                        </Typography>
                                    </Box>
                                    <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
                                        <Typography variant="body2" fontWeight={700} color={r.is_critical ? 'error.main' : 'warning.dark'}>
                                            {r.result_value}
                                        </Typography>
                                        {r.is_critical && <StatusChip label="Critique" tone="error" />}
                                    </Box>
                                </Box>
                            ))}
                        </SectionCard>
                    )}

                    {summary.active_prescriptions?.length > 0 && (
                        <SectionCard title="Ordonnances récentes" noPadding>
                            {summary.active_prescriptions.map((rx, i) => (
                                <Box key={i} sx={{ px: 2, py: 1.25, borderTop: i ? '1px solid' : 'none', borderColor: 'divider' }}>
                                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                                        {rx.date ? formatDate(rx.date) : ''}
                                    </Typography>
                                    {rx.items?.map((item, j) => (
                                        <Box key={j} sx={{ mb: 0.5 }}>
                                            <Typography variant="body2" fontWeight={600}>{item.medication_name}</Typography>
                                            <Typography variant="caption" color="text.secondary">
                                                {[item.dosage, item.frequency, item.duration].filter(Boolean).join(' · ')}
                                            </Typography>
                                        </Box>
                                    ))}
                                </Box>
                            ))}
                        </SectionCard>
                    )}
                </Box>
            )}

            {/* Dernière consultation */}
            {lc && (
                <SectionCard
                    title="Dernière consultation"
                    subtitle={`${formatDate(lc.date)} · Dr ${lc.doctor_name || '—'}`}
                    actions={<StatusChip label={lc.status_display} tone={lc.status === 'completed' ? 'success' : 'warning'} />}
                >
                    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
                        <InfoRow label="Motif">{lc.chief_complaint || '—'}</InfoRow>
                        <InfoRow label="Diagnostic">{lc.diagnosis || '—'}</InfoRow>
                    </Box>
                </SectionCard>
            )}

            {/* Derniers suivis */}
            {summary.recent_follow_ups?.length > 0 && (
                <SectionCard title={`Derniers suivis (${summary.recent_follow_ups.length})`} noPadding>
                    {summary.recent_follow_ups.map((fu, idx) => (
                        <Box key={fu.id} sx={{ px: 2, py: 1.5, borderTop: idx ? '1px solid' : 'none', borderColor: 'divider' }}>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, flexWrap: 'wrap', gap: 1 }}>
                                <Typography variant="body2" fontWeight={600}>
                                    {fu.follow_up_date ? formatDate(fu.follow_up_date) : '—'}
                                </Typography>
                                {fu.provided_by_name && (
                                    <Typography variant="caption" color="text.secondary">{fu.provided_by_name}</Typography>
                                )}
                            </Box>
                            {(fu.blood_pressure || fu.temperature || fu.heart_rate || fu.oxygen_saturation || fu.weight) && (
                                <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 1 }}>
                                    {fu.blood_pressure && <MiniVital label="TA" value={`${fu.blood_pressure} mmHg`} />}
                                    {fu.temperature && <MiniVital label="T°" value={`${fu.temperature}°C`} />}
                                    {fu.heart_rate && <MiniVital label="FC" value={`${fu.heart_rate} bpm`} />}
                                    {fu.oxygen_saturation && <MiniVital label="SpO2" value={`${fu.oxygen_saturation}%`} />}
                                    {fu.weight && <MiniVital label="Poids" value={`${fu.weight} kg`} />}
                                    {fu.blood_glucose && <MiniVital label="Gly" value={`${fu.blood_glucose}`} />}
                                </Box>
                            )}
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                                {fu.chief_complaint && <ClinRow label="Plaintes" value={fu.chief_complaint} />}
                                {fu.physical_examination && <ClinRow label="Examen" value={fu.physical_examination} />}
                                {fu.diagnosis && <ClinRow label="Diagnostic" value={fu.diagnosis} bold />}
                                {fu.evolution && <ClinRow label="Évolution" value={fu.evolution} />}
                                {fu.treatment && <ClinRow label="Traitement" value={fu.treatment} />}
                                {fu.notes && <ClinRow label="Notes" value={fu.notes} />}
                            </Box>
                        </Box>
                    ))}
                </SectionCard>
            )}
        </Box>
    );
};

/* ── Sous-composants ──────────────────────────────────────────────────────── */

const VitalCard = ({ label, value, unit }) => (
    <Box sx={{ px: 2, py: 1.25, borderRight: '1px solid', borderBottom: '1px solid', borderColor: 'divider', mr: '-1px', mb: '-1px' }}>
        <Typography variant="caption" color="text.secondary" display="block" noWrap>{label}</Typography>
        <Typography sx={{ fontSize: '1rem', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
            {value} <Typography component="span" variant="caption" color="text.secondary">{unit}</Typography>
        </Typography>
    </Box>
);

const MiniVital = ({ label, value }) => (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, bgcolor: 'grey.100', borderRadius: 1, px: 0.75, py: 0.25 }}>
        <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.68rem' }}>{label}</Typography>
        <Typography variant="caption" sx={{ color: 'text.primary', fontSize: '0.72rem', fontWeight: 600 }}>{value}</Typography>
    </Box>
);

const ClinRow = ({ label, value, color = 'text.primary', bold = false }) => (
    <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
        <Typography variant="caption" sx={{
            fontWeight: 500,
            color: 'text.secondary',
            whiteSpace: 'nowrap',
            pt: '1px',
            minWidth: 70,
        }}>
            {label}
        </Typography>
        <Typography variant="body2" sx={{ color, fontWeight: bold ? 600 : 400, lineHeight: 1.45, flex: 1 }}>
            {value}
        </Typography>
    </Box>
);

export default MedicalSummaryTab;
