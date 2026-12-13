import React from 'react';
import {
  Box,
  Container,
  Typography,
  Grid,
  Card,
  CardContent,
  Chip,
  Button,
  alpha,
  useTheme,
} from '@mui/material';
import {
  ArrowBack,
  Keyboard as KeyboardIcon,
  Navigation,
  Add,
  Search,
  ViewList,
  Edit,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const KeyboardShortcuts = () => {
  const { t } = useTranslation(['help', 'common']);
  const navigate = useNavigate();
  const theme = useTheme();

  // Raccourcis clavier RÉELLEMENT IMPLÉMENTÉS
  // Note : Seuls les raccourcis listés ci-dessous sont fonctionnels
  const shortcutsData = [
    {
      category: 'Navigation entre modules',
      icon: Navigation,
      color: theme.palette.primary.main,
      shortcuts: [
        {
          keys: ['Alt', '1'],
          macKeys: ['Option', '1'],
          description: 'Aller au tableau de bord',
        },
        {
          keys: ['Alt', '2'],
          macKeys: ['Option', '2'],
          description: 'Aller aux fournisseurs',
        },
        {
          keys: ['Alt', '3'],
          macKeys: ['Option', '3'],
          description: 'Aller aux bons de commande',
        },
        {
          keys: ['Alt', '4'],
          macKeys: ['Option', '4'],
          description: 'Aller aux factures',
        },
      ],
    },
    {
      category: 'Recherche et aide',
      icon: Search,
      color: theme.palette.info.main,
      shortcuts: [
        {
          keys: ['Ctrl', 'K'],
          macKeys: ['Cmd', 'K'],
          description: 'Ouvrir la recherche globale',
        },
        {
          keys: ['Ctrl', '/'],
          macKeys: ['Cmd', '/'],
          description: 'Ouvrir le centre d\'aide',
        },
      ],
    },
    {
      category: 'Actions dans les formulaires',
      icon: Edit,
      color: theme.palette.success.main,
      shortcuts: [
        {
          keys: ['Ctrl', 'S'],
          macKeys: ['Cmd', 'S'],
          description: 'Enregistrer le formulaire en cours',
        },
        {
          keys: ['Ctrl', 'N'],
          macKeys: ['Cmd', 'N'],
          description: 'Créer un nouveau document (contextuel)',
        },
      ],
    },
  ];

  const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;

  const KeyChip = ({ keyName }) => (
    <Chip
      label={keyName}
      size="small"
      sx={{
        fontFamily: 'monospace',
        fontWeight: 600,
        backgroundColor: alpha(theme.palette.text.primary, 0.08),
        border: `1px solid ${alpha(theme.palette.text.primary, 0.2)}`,
        color: 'text.primary',
        height: 22,
        fontSize: '0.7rem',
        borderRadius: 1,
        '& .MuiChip-label': { px: 0.75 },
      }}
    />
  );

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 1.5, md: 3 }, px: { xs: 1.5, sm: 3 } }}>
      {/* En-tête */}
      <Box sx={{ mb: { xs: 1.5, md: 2 } }}>
        <Button
          startIcon={<ArrowBack />}
          onClick={() => navigate('/help')}
          size="small"
          sx={{ mb: { xs: 0.5, md: 1 }, minHeight: 40, ml: -1 }}
        >
          {t('help:shortcuts.backToHelp', 'Retour à l\'aide')}
        </Button>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 0.5 }}>
          <KeyboardIcon
            sx={{
              fontSize: { xs: 22, md: 28 },
              color: theme.palette.primary.main,
            }}
          />
          <Typography
            variant="h5"
            component="h1"
            fontWeight={700}
            sx={{ fontSize: { xs: '1.15rem', md: '1.5rem' }, mr: 'auto' }}
          >
            {t('help:shortcuts.title', 'Raccourcis clavier')}
          </Typography>

          {/* Indication plateforme */}
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              px: 1,
              py: 0.25,
              backgroundColor: alpha(theme.palette.info.main, 0.1),
              borderRadius: 1,
              border: `1px solid ${alpha(theme.palette.info.main, 0.3)}`,
            }}
          >
            <Typography variant="caption" color="info.main" fontWeight={500}>
              {isMac
                ? t('help:shortcuts.macDetected', 'Raccourcis pour Mac détectés')
                : t('help:shortcuts.windowsDetected', 'Raccourcis pour Windows détectés')}
            </Typography>
          </Box>
        </Box>

        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ display: { xs: 'none', sm: 'block' } }}
        >
          {t(
            'help:shortcuts.subtitle',
            'Gagnez du temps en utilisant les raccourcis clavier'
          )}
        </Typography>
      </Box>

      {/* Grille des raccourcis */}
      <Grid container spacing={{ xs: 1.5, md: 2 }}>
        {shortcutsData.map((category, index) => {
          const IconComponent = category.icon;
          return (
            <Grid item xs={12} md={6} key={index}>
              <Card
                elevation={0}
                sx={{
                  height: '100%',
                  border: 1,
                  borderColor: alpha(category.color, 0.3),
                  borderRadius: 1.5,
                  transition: 'border-color 0.2s',
                  '&:hover': {
                    borderColor: category.color,
                  },
                }}
              >
                <CardContent sx={{ p: { xs: 1.25, md: 1.5 }, '&:last-child': { pb: { xs: 1.25, md: 1.5 } } }}>
                  {/* En-tête de catégorie */}
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.75 }}>
                    <Box
                      sx={{
                        width: 28,
                        height: 28,
                        borderRadius: 1,
                        backgroundColor: alpha(category.color, 0.15),
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <IconComponent sx={{ color: category.color, fontSize: 16 }} />
                    </Box>
                    <Typography variant="subtitle2" fontWeight={600} color={category.color}>
                      {category.category}
                    </Typography>
                  </Box>

                  {/* Liste des raccourcis */}
                  <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                    {category.shortcuts.map((shortcut, idx) => (
                      <Box
                        key={idx}
                        sx={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 1,
                          py: 0.6,
                          borderBottom:
                            idx < category.shortcuts.length - 1
                              ? `1px solid ${theme.palette.divider}`
                              : 'none',
                        }}
                      >
                        <Typography
                          variant="body2"
                          sx={{ flex: 1, color: 'text.primary', fontSize: { xs: '0.8rem', md: '0.875rem' } }}
                        >
                          {shortcut.description}
                        </Typography>
                        <Box sx={{ display: 'flex', gap: 0.5, flexShrink: 0 }}>
                          {(isMac ? shortcut.macKeys : shortcut.keys).map((key, keyIdx) => (
                            <KeyChip key={keyIdx} keyName={key} />
                          ))}
                        </Box>
                      </Box>
                    ))}
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      {/* Conseil */}
      <Box
        sx={{
          mt: { xs: 1.5, md: 2 },
          px: { xs: 1.25, md: 1.5 },
          py: 1,
          backgroundColor: alpha(theme.palette.primary.main, 0.05),
          borderRadius: 1.5,
          border: `1px solid ${alpha(theme.palette.primary.main, 0.2)}`,
        }}
      >
        <Typography variant="body2" color="text.secondary">
          <Box component="span" sx={{ fontWeight: 600, color: 'primary.main', mr: 0.75 }}>
            {t('help:shortcuts.tipTitle', 'Conseil')}
          </Box>
          {t(
            'help:shortcuts.tipContent',
            'Utilisez Ctrl+/ (Cmd+/ sur Mac) à tout moment pour afficher l\'aide contextuelle et les raccourcis disponibles sur la page actuelle.'
          )}
        </Typography>
      </Box>

      {/* Imprimer */}
      <Box sx={{ mt: { xs: 1.5, md: 2 }, display: 'flex', gap: 1, justifyContent: 'center', flexWrap: 'wrap' }}>
        <Button
          variant="outlined"
          size="small"
          sx={{ minHeight: 40 }}
          onClick={() => window.print()}
        >
          {t('help:shortcuts.print', 'Imprimer cette page')}
        </Button>
        <Button
          variant="contained"
          size="small"
          sx={{ minHeight: 40 }}
          onClick={() => navigate('/help')}
        >
          {t('help:shortcuts.backToHelp', 'Retour à l\'aide')}
        </Button>
      </Box>
    </Container>
  );
};

export default KeyboardShortcuts;
