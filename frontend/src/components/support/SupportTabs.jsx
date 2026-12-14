import React from 'react';
import { Tabs, Tab } from '@mui/material';
import { useLocation, useNavigate } from 'react-router-dom';
import useCurrentUser from '../../hooks/useCurrentUser';

/**
 * Onglets de l'entrée « Support » : Mes tickets / Tous les tickets.
 * « Tous les tickets » n'apparaît que pour qui gère les utilisateurs.
 */
export default function SupportTabs() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user } = useCurrentUser();
  const canSeeAll = !!user?.permissions?.can_manage_users;
  if (!canSeeAll) return null;
  const value = pathname.startsWith('/settings/support-tickets') ? '/settings/support-tickets' : '/support/my-tickets';
  return (
    <Tabs value={value} onChange={(_, v) => navigate(v)} sx={{ mb: 2, minHeight: 36, borderBottom: 1, borderColor: 'divider' }}>
      <Tab value="/support/my-tickets" label="Mes tickets" sx={{ minHeight: 36, textTransform: 'none' }} />
      <Tab value="/settings/support-tickets" label="Tous les tickets" sx={{ minHeight: 36, textTransform: 'none' }} />
    </Tabs>
  );
}
