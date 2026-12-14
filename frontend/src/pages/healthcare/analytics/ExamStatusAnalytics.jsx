import React, { useState, useEffect } from 'react';
import { Box, Grid, Paper, Typography, Container } from '@mui/material';
import FilterPanel from '../../../components/analytics/FilterPanel';
import BarChart from '../../../components/analytics/charts/BarChart';
import PieChart from '../../../components/analytics/charts/PieChart';
import { formatTooltipDate } from '../../../utils/chartFormat';
import TableChart from '../../../components/analytics/charts/TableChart';
import healthcareAnalyticsAPI from '../../../services/healthcareAnalyticsAPI';
import LoadingState from '../../../components/LoadingState';
import Breadcrumbs from '../../../components/navigation/Breadcrumbs';
import BackButton from '../../../components/navigation/BackButton';

const ExamStatusAnalytics = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    start_date: null,
    end_date: null,
    patient_id: null,
    status: null
  });

  useEffect(() => {
    fetchData();
  }, [filters]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const result = await healthcareAnalyticsAPI.getExamStatus(filters);
      setData(result);
    } catch (error) {
      console.error('Error fetching exam status data:', error);
    } finally {
      setLoading(false);
    }
  };

  // Mêmes étapes que la liste des demandes du laboratoire
  const statusOptions = [
    { value: 'pending', label: 'À prélever' },
    { value: 'sample_collected', label: 'Prélevé' },
    { value: 'in_progress', label: 'En analyse' },
    { value: 'completed', label: 'Résultats saisis' },
    { value: 'results_ready', label: 'Validé' },
    { value: 'results_delivered', label: 'Remis' },
    { value: 'cancelled', label: 'Annulé' },
  ];
  const statusLabel = (s) => statusOptions.find((o) => o.value === s)?.label || s;

  // Format data for charts
  const statusChartData = data?.summary?.by_status?.map(item => ({
    name: statusLabel(item.status),
    value: item.count
  })) || [];

  const tableColumns = [
    { field: 'patient_name', header: 'Patient' },
    { field: 'total_exams', header: 'Examens' },
    { field: 'pending', header: 'À prélever' },
    { field: 'analyzing', header: 'En analyse' },
    { field: 'completed', header: 'Terminés' },
    { field: 'last_exam_date', header: 'Dernier examen', render: (v) => (v ? formatTooltipDate(String(v)) : '—') }
  ];

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', py: { xs: 2, md: 3 } }}>
      <Container maxWidth="xl">
        <Breadcrumbs />
        {/* Header */}
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
          <BackButton to="/dashboard?tab=2" />
          <Box>
            <Typography variant="h6" component="h1" sx={{ fontWeight: 600, fontSize: '1rem' }}>
              Statut des examens par patient
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Suivi détaillé de l'avancement des examens
            </Typography>
          </Box>
        </Box>

        {/* Filters */}
        <FilterPanel
          filters={filters}
          onChange={setFilters}
          showDateRange={true}
          showStatus={true}
          statusOptions={statusOptions}
        />

        {loading ? (
          <LoadingState />
        ) : (
          <>
            {/* Summary Stats */}
            <Grid container spacing={3} mb={3}>
              <Grid item xs={12} md={4}>
                <Paper sx={{ p: 3, textAlign: 'center' }}>
                  <Typography sx={{ fontSize: '1.75rem', fontWeight: 700 }}>
                    {data?.summary?.total_orders || 0}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Examens
                  </Typography>
                </Paper>
              </Grid>
              <Grid item xs={12} md={4}>
                <Paper sx={{ p: 3, textAlign: 'center' }}>
                  <Typography sx={{ fontSize: '1.75rem', fontWeight: 700 }}>
                    {data?.by_patient?.reduce((sum, p) => sum + p.pending, 0) || 0}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    À prélever
                  </Typography>
                </Paper>
              </Grid>
              <Grid item xs={12} md={4}>
                <Paper sx={{ p: 3, textAlign: 'center' }}>
                  <Typography sx={{ fontSize: '1.75rem', fontWeight: 700 }}>
                    {data?.by_patient?.reduce((sum, p) => sum + p.completed, 0) || 0}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Terminés
                  </Typography>
                </Paper>
              </Grid>
            </Grid>

            {/* Charts */}
            <Grid container spacing={3} mb={3}>
              <Grid item xs={12} md={6}>
                <Paper sx={{ p: 3 }}>
                  <PieChart
                    data={statusChartData}
                    title="Répartition par étape"
                    height={350}
                  />
                </Paper>
              </Grid>
              <Grid item xs={12} md={6}>
                <Paper sx={{ p: 3 }}>
                  <BarChart
                    data={statusChartData}
                    dataKey="value"
                    seriesName="Examens"
                    xAxisKey="name"
                    title="Examens par étape"
                    height={350}
                  />
                </Paper>
              </Grid>
            </Grid>

            {/* Detailed Table */}
            <Paper sx={{ p: 3 }}>
              <TableChart
                data={data?.by_patient || []}
                columns={tableColumns}
                title="Détail par patient"
              />
            </Paper>
          </>
        )}
      </Container>
    </Box>
  );
};

export default ExamStatusAnalytics;
