import React from 'react';
import { Navigate } from 'react-router-dom';
import { Box, Typography, CircularProgress } from '@mui/material';
import LockIcon from '@mui/icons-material/Lock';
import useCurrentUser from '../../hooks/useCurrentUser';
import { canAccessAccounting } from '../../layouts/navConfig';

/**
 * Guard pour le module comptabilité : Boris, Ashley, et les administrateurs
 * ou comptables de l'établissement (même règle que l'API, apps/accounting/views.py).
 */
const AccountingRoute = ({ children }) => {
    const { user, loading } = useCurrentUser();

    if (loading) {
        return (
            <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
                <CircularProgress />
            </Box>
        );
    }

    if (!canAccessAccounting(user)) {
        return (
            <Box
                display="flex"
                flexDirection="column"
                alignItems="center"
                justifyContent="center"
                minHeight="60vh"
                gap={2}
            >
                <LockIcon sx={{ fontSize: 64, color: 'text.disabled' }} />
                <Typography variant="h6" color="text.secondary">
                    Accès restreint
                </Typography>
                <Typography variant="body2" color="text.disabled">
                    La comptabilité est réservée aux administrateurs et aux comptables de l'établissement.
                </Typography>
            </Box>
        );
    }

    return children;
};

export default AccountingRoute;
