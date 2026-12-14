import React from 'react';
import { Box, Typography, CircularProgress } from '@mui/material';
import LockIcon from '@mui/icons-material/Lock';
import useCurrentUser from '../../hooks/useCurrentUser';

/** Même règle que l'API (CanViewRevenue, apps/analytics/healthcare_analytics.py). */
export const canViewRevenue = (user) => !!user && (
  user.is_superuser || user.role === 'admin' || !!user.permissions?.can_view_analytics
);

/** Guard des analyses financières (chiffre d'affaires, prescripteurs). */
const AnalyticsRoute = ({ children }) => {
  const { user, loading } = useCurrentUser();
  if (loading) {
    return <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px"><CircularProgress /></Box>;
  }
  if (!canViewRevenue(user)) {
    return (
      <Box display="flex" flexDirection="column" alignItems="center" justifyContent="center" minHeight="60vh" gap={2}>
        <LockIcon sx={{ fontSize: 64, color: 'text.disabled' }} />
        <Typography variant="h6" color="text.secondary">Accès restreint</Typography>
        <Typography variant="body2" color="text.disabled">
          Les analyses financières sont réservées aux comptes autorisés. Adressez-vous à un administrateur.
        </Typography>
      </Box>
    );
  }
  return children;
};

export default AnalyticsRoute;
