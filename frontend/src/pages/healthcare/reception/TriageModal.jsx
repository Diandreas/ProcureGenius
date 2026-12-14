import React, { useState } from 'react';
import {
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Button,
    Grid,
    TextField,
    Typography,
    Box,
    InputAdornment,
    ToggleButton,
    ToggleButtonGroup
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import patientAPI from '../../../services/patientAPI';
import { useSnackbar } from 'notistack';

const TriageModal = ({ open, onClose, visit, onVitalsSaved }) => {
    const { t } = useTranslation();
    const { enqueueSnackbar } = useSnackbar();
    const [loading, setLoading] = useState(false);

    // Initialize with existing vitals if present, or defaults
    const [formData, setFormData] = useState({
        vitals_weight: visit?.vitals_weight || '',
        vitals_height: visit?.vitals_height || '',
        vitals_temperature: visit?.vitals_temperature || '',
        vitals_systolic: visit?.vitals_systolic || '',
        vitals_diastolic: visit?.vitals_diastolic || '',
        vitals_blood_glucose: visit?.vitals_blood_glucose || '',
        vitals_spo2: visit?.vitals_spo2 || '',
        vitals_heart_rate: visit?.vitals_heart_rate || '',
        vitals_respiratory_rate: visit?.vitals_respiratory_rate || '',
        notes: visit?.notes || '' // Allow updating notes during triage
    });
    const [priority, setPriority] = useState(visit?.priority === 'urgent' || visit?.priority === 'emergency' ? visit.priority : 'routine');

    const numericFields = new Set([
        'vitals_weight', 'vitals_height', 'vitals_temperature',
        'vitals_systolic', 'vitals_diastolic', 'vitals_blood_glucose',
        'vitals_spo2', 'vitals_heart_rate', 'vitals_respiratory_rate'
    ]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        const normalizedValue = numericFields.has(name) ? value.replace(',', '.') : value;
        setFormData(prev => ({ ...prev, [name]: normalizedValue }));
    };

    const handleSubmit = async () => {
        setLoading(true);
        try {
            // Update visit with new vitals and status
            // Champs vides : null (sinon le serveur refuse la valeur « »)
            const payload = Object.fromEntries(Object.entries(formData).map(([k, v]) => [k, numericFields.has(k) && v === '' ? null : v]));
            payload.priority = priority;
            // le patient enregistré passe en attente du médecin ; les autres gardent leur étape
            if (['registered', 'checked_in'].includes(visit?.status)) payload.status = 'waiting_consultation';

            await patientAPI.updateVisit(visit.id, payload);

            enqueueSnackbar('Constantes enregistrées', { variant: 'success' });
            onVitalsSaved(); // Callback to refresh dashboard
            onClose();
        } catch (error) {
            console.error('Error saving vitals:', error);
            const d = error.response?.data;
            const detail = d && typeof d === 'object' ? Object.values(d).flat().join(' ') : '';
            enqueueSnackbar(`Constantes non enregistrées${detail ? ` : ${detail}` : ''}`, { variant: 'error' });
        } finally {
            setLoading(false);
        }
    };

    return (
        <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
            <DialogTitle>
                Constantes et tri — {visit?.patient_name}
            </DialogTitle>
            <DialogContent dividers>
                <Grid container spacing={3}>
                    <Grid item xs={12}>
                        <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                            Priorité
                        </Typography>
                        <ToggleButtonGroup size="small" exclusive value={priority} onChange={(e, v) => v && setPriority(v)}>
                            <ToggleButton value="routine">Normale</ToggleButton>
                            <ToggleButton value="urgent" color="warning">Urgent</ToggleButton>
                            <ToggleButton value="emergency" color="error">Urgence vitale</ToggleButton>
                        </ToggleButtonGroup>
                    </Grid>
                    <Grid item xs={12}>
                        <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                            Mesures
                        </Typography>
                    </Grid>

                    {/* Weight & Height */}
                    <Grid item xs={6} md={3}>
                        <TextField
                            fullWidth
                            label="Poids"
                            name="vitals_weight"
                            type="number"
                            value={formData.vitals_weight}
                            onChange={handleChange}
                            InputProps={{
                                endAdornment: <InputAdornment position="end">kg</InputAdornment>,
                            }}
                        />
                    </Grid>
                    <Grid item xs={6} md={3}>
                        <TextField
                            fullWidth
                            label="Taille"
                            name="vitals_height"
                            type="number"
                            value={formData.vitals_height}
                            onChange={handleChange}
                            InputProps={{
                                endAdornment: <InputAdornment position="end">cm</InputAdornment>,
                            }}
                        />
                    </Grid>

                    {/* Temp & Spo2 */}
                    <Grid item xs={6} md={3}>
                        <TextField
                            fullWidth
                            label="Température"
                            name="vitals_temperature"
                            type="number"
                            value={formData.vitals_temperature}
                            onChange={handleChange}
                            InputProps={{
                                endAdornment: <InputAdornment position="end">°C</InputAdornment>,
                            }}
                        />
                    </Grid>
                    <Grid item xs={6} md={3}>
                        <TextField
                            fullWidth
                            label="SpO2"
                            name="vitals_spo2"
                            type="number"
                            value={formData.vitals_spo2}
                            onChange={handleChange}
                            InputProps={{
                                endAdornment: <InputAdornment position="end">%</InputAdornment>,
                            }}
                        />
                    </Grid>

                    {/* BP & HR */}
                    <Grid item xs={6} md={4}>
                        <TextField
                            fullWidth
                            label="Tension systolique"
                            name="vitals_systolic"
                            type="number"
                            value={formData.vitals_systolic}
                            onChange={handleChange}
                            InputProps={{
                                endAdornment: <InputAdornment position="end">mmHg</InputAdornment>,
                            }}
                        />
                    </Grid>
                    <Grid item xs={6} md={4}>
                        <TextField
                            fullWidth
                            label="Tension diastolique"
                            name="vitals_diastolic"
                            type="number"
                            value={formData.vitals_diastolic}
                            onChange={handleChange}
                            InputProps={{
                                endAdornment: <InputAdornment position="end">mmHg</InputAdornment>,
                            }}
                        />
                    </Grid>
                    <Grid item xs={6} md={4}>
                        <TextField
                            fullWidth
                            label="Fréquence cardiaque (FC)"
                            name="vitals_heart_rate"
                            type="number"
                            value={formData.vitals_heart_rate}
                            onChange={handleChange}
                            InputProps={{
                                endAdornment: <InputAdornment position="end">pls/min</InputAdornment>,
                            }}
                        />
                    </Grid>
                    <Grid item xs={6} md={4}>
                        <TextField
                            fullWidth
                            label="Fréquence respiratoire (FR)"
                            name="vitals_respiratory_rate"
                            type="number"
                            value={formData.vitals_respiratory_rate}
                            onChange={handleChange}
                            InputProps={{
                                endAdornment: <InputAdornment position="end">cycle/min</InputAdornment>,
                            }}
                        />
                    </Grid>
                    <Grid item xs={12} md={4}>
                        <TextField
                            fullWidth
                            label="Glycémie"
                            name="vitals_blood_glucose"
                            type="number"
                            inputProps={{ step: "0.01" }}
                            value={formData.vitals_blood_glucose}
                            onChange={handleChange}
                            InputProps={{
                                endAdornment: <InputAdornment position="end">g/L</InputAdornment>,
                            }}
                        />
                    </Grid>

                    <Grid item xs={12}>
                        <Typography variant="subtitle2" color="text.secondary" gutterBottom sx={{ mt: 2 }}>
                            Observations
                        </Typography>
                        <TextField
                            fullWidth
                            label="Notes de tri"
                            name="notes"
                            multiline
                            rows={3}
                            value={formData.notes}
                            onChange={handleChange}
                        />
                    </Grid>
                </Grid>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} color="inherit">
                    Annuler
                </Button>
                <Button onClick={handleSubmit} variant="contained" color="primary" disabled={loading}>
                    {loading ? 'Enregistrement…' : 'Enregistrer et envoyer au médecin'}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export default TriageModal;
