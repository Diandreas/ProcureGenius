import { useNavigate, useLocation } from 'react-router-dom';
import {
  BottomNavigation, Paper, Box,
  SwipeableDrawer, List, ListItemButton, ListItemIcon, ListItemText, Typography,
} from '@mui/material';
import { MoreHoriz as MoreIcon } from '@mui/icons-material';
import { useState } from 'react';
import { SafeBottomNavigationAction } from './safe';
import { NAV_GROUPS } from '../layouts/navConfig';
import NavIcon from './NavIcon';

// Nombre max d'entrées affichées directement dans la barre — au-delà, le reste
// part dans le tiroir « Plus » pour ne jamais surcharger l'écran.
const MAX_VISIBLE_ITEMS = 4;

// Entrées éligibles à la barre du bas : les modules de premier niveau, sans
// la partie Paramètres (accessible par le menu latéral).
const ALL_ITEMS = NAV_GROUPS
  .filter((g) => g.id !== 'settings')
  .flatMap((g) => g.items.map((item) => ({ ...item, group: g.label })))
  .filter((item) => !item.allowedUsernames);

function MobileBottomNav({ enabledModules = ['dashboard'] }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const path = location.pathname;
  // Pages où la barre est masquée : assistant IA, formulaires, assistants
  const hidden = path.startsWith('/ai-chat')
    || path.endsWith('/new') || path.endsWith('/edit') || path.includes('/edit/')
    || path.includes('/wizard');
  if (hidden) return null;

  const items = ALL_ITEMS.filter((item) => {
    if (item.isCore) return true;
    const modules = item.anyModule || [item.moduleId];
    return modules.some((m) => enabledModules.includes(m));
  });

  const visibleItems = items.slice(0, MAX_VISIBLE_ITEMS);
  const overflowItems = items.slice(MAX_VISIBLE_ITEMS);
  const hasOverflow = overflowItems.length > 0;

  const matches = (p) => path === p || path.startsWith(p + '/');
  const current = items
    .filter((i) => matches(i.path) || (i.matchPrefixes || []).some(matches))
    .sort((a, b) => b.path.length - a.path.length)[0]?.path;
  const isOverflowActive = hasOverflow && overflowItems.some((i) => i.path === current);

  return (
    <Paper
      data-tutorial="mobile-nav"
      elevation={0}
      square
      sx={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        display: { xs: 'block', md: 'none' },
        zIndex: 1000,
        bgcolor: 'background.paper',
        borderTop: '1px solid',
        borderColor: 'divider',
        borderRadius: 0,
        pb: 'env(safe-area-inset-bottom)',
      }}
    >
      <BottomNavigation
        value={isOverflowActive ? '__more__' : (current || false)}
        onChange={(_event, newValue) => {
          if (newValue === '__more__') setMoreMenuOpen(true);
          else navigate(newValue);
        }}
        showLabels
        sx={{
          bgcolor: 'transparent',
          height: 56,
          maxWidth: 520,
          mx: 'auto',
          '& .MuiBottomNavigationAction-root': {
            minWidth: 0,
            px: 0.5,
            color: 'text.secondary',
            '&.Mui-selected': { color: 'primary.main' },
          },
          '& .MuiBottomNavigationAction-label': {
            fontSize: '0.6875rem',
            mt: '2px',
            whiteSpace: 'nowrap',
            '&.Mui-selected': { fontSize: '0.6875rem', fontWeight: 600 },
          },
        }}
      >
        {visibleItems.map((item) => {
                    return (
            <SafeBottomNavigationAction
              key={item.path}
              label={item.short || item.text}
              value={item.path}
              icon={<NavIcon src={item.iconSrc} fallback={item.Icon} size={22} />}
              data-tutorial={`menu-${item.moduleId || 'core'}`}
            />
          );
        })}
        {hasOverflow && (
          <SafeBottomNavigationAction
            key="__more__"
            label="Plus"
            value="__more__"
            icon={<MoreIcon sx={{ fontSize: 22 }} />}
            data-tutorial="menu-more"
          />
        )}
      </BottomNavigation>

      {/* Tiroir « Plus » : les autres modules, regroupés par domaine */}
      <SwipeableDrawer
        anchor="bottom"
        open={moreMenuOpen}
        onOpen={() => setMoreMenuOpen(true)}
        onClose={() => setMoreMenuOpen(false)}
        disableSwipeToOpen
        PaperProps={{ sx: { borderTopLeftRadius: 8, borderTopRightRadius: 8, pb: 'env(safe-area-inset-bottom)', maxHeight: '80vh' } }}
      >
        <Box sx={{ px: 2, pt: 1.25, pb: 0.5 }}>
          <Box sx={{ width: 32, height: 4, bgcolor: 'divider', borderRadius: 1, mx: 'auto', mb: 1.25 }} />
          <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>Autres modules</Typography>
        </Box>
        <List dense sx={{ pt: 0 }}>
          {overflowItems.map((item, idx) => {
                        const showGroup = item.group && item.group !== overflowItems[idx - 1]?.group;
            return (
              <Box key={item.path}>
                {showGroup && (
                  <Typography sx={{ px: 2, pt: 1, pb: 0.25, fontSize: '0.6875rem', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'text.disabled' }}>
                    {item.group}
                  </Typography>
                )}
                <ListItemButton
                  selected={current === item.path}
                  onClick={() => { setMoreMenuOpen(false); navigate(item.path); }}
                  sx={{ mx: 1 }}
                >
                  <ListItemIcon sx={{ minWidth: 36, color: current === item.path ? 'primary.main' : 'text.secondary' }}>
                    <NavIcon src={item.iconSrc} fallback={item.Icon} size={20} />
                  </ListItemIcon>
                  <ListItemText primary={item.text} primaryTypographyProps={{ fontSize: '0.875rem' }} />
                </ListItemButton>
              </Box>
            );
          })}
        </List>
      </SwipeableDrawer>
    </Paper>
  );
}

export default MobileBottomNav;
