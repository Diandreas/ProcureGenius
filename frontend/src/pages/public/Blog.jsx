import React, { useEffect, useState, useMemo } from 'react';
import { Box, Container, Typography, useTheme, Chip, Grid, Card, CardActionArea, Stack } from '@mui/material';
import { motion } from 'framer-motion';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ArticleIcon from '@mui/icons-material/Article';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import { AUDIENCES, articlesDeLangue, cheminArticle } from '../../data/blogPosts';
import { cheminSansLangue } from '../../seo/site';

const LOCALE_DATE = { fr: 'fr-FR', en: 'en-US', de: 'de-DE' };
import usePageMeta from '../../hooks/usePageMeta';

// Catégories des articles (données en français) -> clés de traduction affichées dans l'interface
const CATEGORY_KEYS = {
  'Gestion': 'management',
  'Image de marque': 'branding',
  'Intelligence artificielle': 'ai',
  'Trésorerie': 'cashFlow',
  'Stock': 'stock',
  'Comptabilité': 'accounting',
  'Productivité': 'productivity',
  'Facturation': 'invoicing',
};

export default function Blog() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const navigate = useNavigate();
  const location = useLocation();
  // La langue des articles suit l'adresse : /blog (français), /en/blog, /de/blog
  const langue = cheminSansLangue(location.pathname).langue || 'fr';
  const posts = useMemo(() => articlesDeLangue(langue), [langue]);
  const [audience, setAudience] = useState('all');
  const { t } = useTranslation(['public']);
  const categoryLabel = (c) => (CATEGORY_KEYS[c] ? t(`public:blog.categories.${CATEGORY_KEYS[c]}`) : c);

  usePageMeta({ page: 'blog', path: '/blog' });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const headingColor = isDark ? '#fff' : '#0f172a';
  const textColor = isDark ? 'rgba(255,255,255,0.6)' : '#475569';
  const cardBg = isDark ? 'rgba(255,255,255,0.04)' : '#ffffff';
  const borderColor = isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0';
  const accent = '#2563eb';
  const chipSx = { mb: 1.25, height: 22, borderRadius: 0.75, bgcolor: `${accent}14`, color: accent, fontWeight: 700, fontSize: '0.72rem' };

  const formatDate = (iso) =>
    new Date(iso).toLocaleDateString(LOCALE_DATE[langue] || 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

  const filtered = useMemo(
    () => (audience === 'all' ? posts : posts.filter((p) => p.audience === audience)),
    [audience, posts],
  );
  const [featured, ...rest] = filtered;

  return (
    <Box sx={{ pt: { xs: 1, md: 3 }, pb: { xs: 5, md: 8 }, minHeight: '100vh' }}>
      <Container maxWidth="lg">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>

          {/* En-tête */}
          <Box sx={{ mb: { xs: 2.5, md: 3 } }}>
            <Typography sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: accent, mb: 1 }}>
              <ArticleIcon sx={{ fontSize: 15 }} />
              {t('public:blog.badge')}
            </Typography>
            <Typography variant="h1" sx={{ fontSize: { xs: '1.75rem', sm: '2.1rem', md: '2.5rem' }, fontWeight: 800, lineHeight: 1.15, letterSpacing: '-0.025em', color: headingColor, mb: 1 }}>
              {t('public:blog.title')}
            </Typography>
            <Typography sx={{ color: textColor, fontSize: { xs: '0.95rem', md: '1.05rem' }, lineHeight: 1.6, maxWidth: 640 }}>
              {t('public:blog.subtitle')}
            </Typography>
          </Box>

          {/* Filtre par profil */}
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mb: { xs: 2.5, md: 3 } }}>
            {AUDIENCES.map((a) => {
              const active = audience === a.key;
              return (
                <Chip
                  key={a.key}
                  label={t(`public:blog.audiences.${a.key}`)}
                  onClick={() => setAudience(a.key)}
                  sx={{
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    height: 30,
                    borderRadius: 1,
                    cursor: 'pointer',
                    bgcolor: active ? accent : (isDark ? 'rgba(255,255,255,0.05)' : '#fff'),
                    color: active ? '#fff' : (isDark ? 'rgba(255,255,255,0.8)' : '#475569'),
                    border: `1px solid ${active ? accent : borderColor}`,
                    '&:hover': { bgcolor: active ? accent : `${accent}12` },
                  }}
                />
              );
            })}
          </Stack>

          {/* Article à la une */}
          {featured && (
            <Card
              elevation={0}
              sx={{ mb: { xs: 2, md: 2.5 }, borderRadius: 1.5, overflow: 'hidden', border: `1px solid ${borderColor}`, bgcolor: cardBg, transition: 'border-color 0.2s', '&:hover': { borderColor: `${accent}80` } }}
            >
              <CardActionArea onClick={() => navigate(cheminArticle(featured))}>
                <Grid container>
                  <Grid item xs={12} md={6}>
                    <Box
                      sx={{
                        height: { xs: 180, md: '100%' },
                        minHeight: { md: 260 },
                        backgroundImage: `url(${featured.cover})`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'top center',
                      }}
                    />
                  </Grid>
                  <Grid item xs={12} md={6}>
                    <Box sx={{ p: { xs: 2.5, md: 4 } }}>
                      <Chip label={categoryLabel(featured.category)} size="small" sx={chipSx} />
                      <Typography variant="h2" sx={{ fontSize: { xs: '1.25rem', md: '1.6rem' }, fontWeight: 800, letterSpacing: '-0.02em', color: headingColor, mb: 1, lineHeight: 1.2 }}>
                        {featured.title}
                      </Typography>
                      <Typography sx={{ color: textColor, fontSize: '0.95rem', mb: 2, lineHeight: 1.6 }}>
                        {featured.excerpt}
                      </Typography>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, color: textColor, fontSize: '0.85rem' }}>
                        <span>{formatDate(featured.date)}</span>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                          <AccessTimeIcon sx={{ fontSize: 16 }} /> {featured.readingTime}
                        </Box>
                      </Box>
                    </Box>
                  </Grid>
                </Grid>
              </CardActionArea>
            </Card>
          )}

          {/* Autres articles */}
          <Grid container spacing={{ xs: 2, md: 2.5 }}>
            {rest.map((post) => (
              <Grid item xs={12} sm={6} md={4} key={post.slug}>
                <Card
                  elevation={0}
                  sx={{ height: '100%', borderRadius: 1.5, overflow: 'hidden', border: `1px solid ${borderColor}`, bgcolor: cardBg, transition: 'border-color 0.2s', '&:hover': { borderColor: `${accent}80` } }}
                >
                  <CardActionArea onClick={() => navigate(cheminArticle(post))} sx={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}>
                    <Box sx={{ height: 160, borderBottom: `1px solid ${borderColor}`, backgroundImage: `url(${post.cover})`, backgroundSize: 'cover', backgroundPosition: 'top center' }} />
                    <Box sx={{ p: 2.5, flexGrow: 1 }}>
                      <Chip label={categoryLabel(post.category)} size="small" sx={chipSx} />
                      <Typography sx={{ fontSize: '1.05rem', fontWeight: 700, color: headingColor, mb: 1, lineHeight: 1.25 }}>
                        {post.title}
                      </Typography>
                      <Typography sx={{ color: textColor, fontSize: '0.875rem', mb: 1.5, lineHeight: 1.5 }}>
                        {post.excerpt}
                      </Typography>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, color: textColor, fontSize: '0.8rem' }}>
                        <span>{formatDate(post.date)}</span>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                          <AccessTimeIcon sx={{ fontSize: 14 }} /> {post.readingTime}
                        </Box>
                      </Box>
                    </Box>
                  </CardActionArea>
                </Card>
              </Grid>
            ))}
          </Grid>
        </motion.div>
      </Container>
    </Box>
  );
}
