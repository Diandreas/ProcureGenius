import React from 'react';
import { Box, Typography, Stack } from '@mui/material';
import BrandMark from '../brand/BrandMark';
import Mascot from '../Mascot';

// Les trois promesses, chacune avec son icône illustrée (public/icon).
const POINTS = [
  { icon: '/icon/patient.svg', text: 'Dossier patient unique : accueil, consultations, examens et factures' },
  { icon: '/icon/laboratory.svg', text: 'Laboratoire, imagerie et pharmacie reliés à la facturation' },
  { icon: '/icon/patient-followup.svg', text: 'Suivi des patients et relances sans effort' },
];

/**
 * Cadre commun des pages d'authentification Procura Santé :
 * panneau de marque à gauche (ordinateur) avec la mascotte Procura, formulaire à droite.
 * `mascotPose` : 'happy' (accueil, défaut) ou 'error' (échec de connexion).
 */
export default function AuthShell({ title, subtitle, children, footer, maxWidth = 380, mascotPose = 'happy' }) {
  return (
    <Box sx={{ minHeight: '100vh', width: '100%', display: 'flex', bgcolor: 'background.paper' }}>
      {/* Panneau de marque */}
      <Box
        sx={{
          display: { xs: 'none', md: 'flex' },
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: { md: 400, lg: 460 },
          flexShrink: 0,
          px: 5,
          py: 4,
          bgcolor: '#063472', // bleu marine des contours d'icônes
          color: '#e2e8f0',
        }}
      >
        <BrandMark dark />
        <Box>
          <Mascot pose={mascotPose} size={168} sx={{ mb: 2.5, display: 'block' }} />
          <Typography sx={{ fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.3, color: '#fff', mb: 1 }}>
            La gestion de votre clinique, au même endroit.
          </Typography>
          <Typography sx={{ fontSize: '0.9rem', color: '#bfd4f2', mb: 3 }}>
            De l'accueil du patient à la facture, chaque équipe travaille sur le même dossier.
          </Typography>
          <Stack spacing={1.25}>
            {POINTS.map((p) => (
              <Box key={p.text} sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                <Box sx={{ width: 32, height: 32, borderRadius: '6px', bgcolor: '#d2e8fe', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Box component="img" src={p.icon} alt="" aria-hidden="true" sx={{ width: 22, height: 22 }} />
                </Box>
                <Typography sx={{ fontSize: '0.875rem', color: '#e2ecfb' }}>{p.text}</Typography>
              </Box>
            ))}
          </Stack>
        </Box>
        <Typography sx={{ fontSize: '0.75rem', color: '#8fb0dd' }}>
          © {new Date().getFullYear()} Procura Santé
        </Typography>
      </Box>

      {/* Formulaire */}
      <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <Box sx={{ display: { xs: 'flex', md: 'none' }, px: 2.5, py: 2 }}>
          <BrandMark />
        </Box>
        <Box
          sx={{
            flex: 1,
            display: 'flex',
            alignItems: { xs: 'flex-start', sm: 'center' },
            justifyContent: 'center',
            px: { xs: 2.5, sm: 3 },
            pt: { xs: 3, sm: 0 },
            pb: { xs: 4, sm: 6 },
          }}
        >
          <Box sx={{ width: '100%', maxWidth }}>
            <Mascot pose={mascotPose} size={72} sx={{ display: { xs: 'block', md: 'none' }, mb: 1.5 }} />
            <Typography component="h1" sx={{ fontSize: { xs: '1.375rem', sm: '1.5rem' }, fontWeight: 700, color: 'text.primary', mb: 0.5, letterSpacing: '-0.01em' }}>
              {title}
            </Typography>
            {subtitle && (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                {subtitle}
              </Typography>
            )}
            {children}
            {footer && <Box sx={{ mt: 3 }}>{footer}</Box>}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
