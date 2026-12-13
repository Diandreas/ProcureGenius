import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cheminLangue } from '../seo/site';
import { useSelector } from 'react-redux';
import { motion, AnimatePresence } from 'framer-motion';
import { Box, Container, Typography, Button, Divider, useTheme } from '@mui/material';
import { LightMode, DarkMode, Translate, SpaceDashboard } from '@mui/icons-material';
import { useColorMode } from '../App';
import LanguageSwitcher from '../components/common/LanguageSwitcher';
import useLienPublic from '../hooks/useLienPublic';

export default function PublicLayout() {
  const { t, i18n } = useTranslation(['landing', 'public']);
  // Blog dans la langue affichée : /blog, /en/blog, /de/blog
  const lienBlog = cheminLangue('/blog', (i18n.resolvedLanguage || i18n.language || 'fr').slice(0, 2));
  const lien = useLienPublic();
  const navigate = useNavigate();
  const isAuthenticated = useSelector((state) => state.auth.isAuthenticated);
  const theme = useTheme();
  const { toggleColorMode } = useColorMode();
  const isDark = theme.palette.mode === 'dark';
  const location = useLocation();
  const [scrollY, setScrollY] = useState(0);

  useEffect(() => {
    const handleScroll = () => setScrollY(window.scrollY);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const headerBgActive = isDark ? 'rgba(9,9,11,0.95)' : 'rgba(248,250,252,0.95)';
  const isLanding = location.pathname === '/landing' || location.pathname === '/';
  const hasScrollStyle = !isLanding || scrollY > 50;
  // Pied de page compact (une ligne) pour le centre d'aide et pour les
  // utilisateurs connectés ; le pied de page marketing complet reste réservé
  // aux visiteurs anonymes des autres pages publiques.
  const isHelpRoute = location.pathname === '/help' || location.pathname.startsWith('/help/');
  const compactFooter = isHelpRoute || (isAuthenticated && !isLanding);
  const footerLinkSx = {
    color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.6)',
    fontSize: '0.8rem', textDecoration: 'none', '&:hover': { color: '#2563eb' },
  };
  // Au sommet (non scrollé) : pas de barre pleine, mais un léger dégradé pour
  // garantir la lisibilité du texte de la nav (sinon invisible sur certains
  // fonds, notamment les halos clairs du hero en mode sombre).
  const headerScrim = isDark
    ? 'linear-gradient(to bottom, rgba(9,9,11,0.92), rgba(9,9,11,0))'
    : 'linear-gradient(to bottom, rgba(248,250,252,0.92), rgba(248,250,252,0))';

  return (
    <Box sx={{
      bgcolor: isDark ? '#09090b' : '#f8fafc',
      color: isDark ? '#fff' : '#0f172a',
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
      overflowX: 'hidden'
    }}>
      <header>
      <motion.div
        initial={{ y: -100 }}
        animate={{ y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 1000 }}
      >
        <Box
          sx={{
            background: hasScrollStyle ? headerBgActive : headerScrim,
            borderBottom: hasScrollStyle ? `1px solid ${isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'}` : '1px solid transparent',
            transition: 'all 0.3s',
            backdropFilter: hasScrollStyle ? 'blur(10px)' : 'none',
            boxShadow: hasScrollStyle ? (isDark ? '0 4px 20px rgba(0,0,0,0.2)' : '0 4px 20px rgba(0,0,0,0.03)') : 'none',
          }}
        >
          <Container maxWidth="lg">
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', py: 2 }}>
              
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, cursor: 'pointer' }} onClick={() => navigate(lien('/landing'))}>
                <img 
                  src="/main.png" 
                  alt={t('landing:nav.logoAlt')} 
                  style={{ width: 32, height: 32, objectFit: 'contain' }}
                  onError={(e) => { e.target.src = 'https://via.placeholder.com/32'; }} 
                />
                <Typography sx={{ fontWeight: 800, fontSize: { xs: '1.1rem', sm: '1.4rem' }, letterSpacing: -0.5, color: isDark ? '#fff' : '#0f172a', display: { xs: 'none', xsm: 'block', sm: 'block' } }}>
                  Procura
                </Typography>
              </Box>

              <Box sx={{ display: 'flex', gap: { xs: 1, sm: 2 }, alignItems: 'center' }}>
                <LanguageSwitcher sx={{ color: isDark ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.7)' }} />
                <Button 
                  onClick={toggleColorMode} 
                  sx={{ 
                    minWidth: 'auto', p: 1, 
                    color: isDark ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.7)', 
                    '&:hover': { color: isDark ? '#fff' : '#000', bgcolor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' }, 
                    borderRadius: 1 
                  }}
                >
                  {isDark ? <LightMode fontSize="small" /> : <DarkMode fontSize="small" />}
                </Button>
                <Button 
                  component="a"
                  href={lien('/landing#pricing-section')}
                  sx={{ 
                    color: isDark ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.7)', 
                    textTransform: 'none', 
                    fontWeight: 600, 
                    fontSize: '0.95rem', 
                    '&:hover': { color: isDark ? '#fff' : '#000', bgcolor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' }, 
                    borderRadius: 1, 
                    px: 1,
                    display: { xs: 'none', lg: 'block' }
                  }}
                >
                  {t('landing:nav.pricing', 'Pricing')}
                </Button>
                <Button
                  component="a"
                  href="/help"
                  sx={{
                    color: isDark ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.7)',
                    textTransform: 'none',
                    fontWeight: 600,
                    fontSize: '0.95rem',
                    '&:hover': { color: isDark ? '#fff' : '#000', bgcolor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' },
                    borderRadius: 1,
                    px: 1,
                    display: { xs: 'none', md: 'block' }
                  }}
                >
                  {t('landing:nav.documentation')}
                </Button>
                <Button
                  component="a"
                  href={lienBlog}
                  sx={{
                    color: isDark ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.7)',
                    textTransform: 'none',
                    fontWeight: 600,
                    fontSize: '0.95rem',
                    '&:hover': { color: isDark ? '#fff' : '#000', bgcolor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' },
                    borderRadius: 1,
                    px: 1,
                    display: { xs: 'none', md: 'block' }
                  }}
                >
                  {t('landing:nav.blog')}
                </Button>
                {isAuthenticated ? (
                  <Button
                    variant="contained"
                    startIcon={<SpaceDashboard />}
                    onClick={() => navigate('/dashboard')}
                    sx={{
                      bgcolor: '#2563eb', textTransform: 'none', fontWeight: 700,
                      fontSize: { xs: '0.8rem', sm: '0.95rem' }, borderRadius: 1,
                      px: { xs: 1.5, sm: 3.5 }, color: '#fff',
                      '&:hover': { bgcolor: '#1d4ed8' },
                    }}
                  >
                    {t('landing:nav.goToDashboard')}
                  </Button>
                ) : (
                  <>
                    <Button
                      onClick={() => navigate('/login')}
                      sx={{
                        color: isDark ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.7)',
                        textTransform: 'none', fontWeight: 600,
                        fontSize: { xs: '0.85rem', sm: '0.95rem' },
                        '&:hover': { color: isDark ? '#fff' : '#000', bgcolor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' },
                        borderRadius: 1, px: { xs: 1, sm: 2 },
                      }}
                    >
                      {t('nav.login')}
                    </Button>
                    <Button
                      variant="contained"
                      onClick={() => navigate('/register')}
                      sx={{
                        bgcolor: '#2563eb', textTransform: 'none', fontWeight: 700,
                        fontSize: { xs: '0.8rem', sm: '0.95rem' }, borderRadius: 1,
                        px: { xs: 1.5, sm: 4 }, color: '#fff',
                        '&:hover': { bgcolor: '#1d4ed8' },
                      }}
                    >
                      {t('nav.freeTrial')}
                    </Button>
                  </>
                )}
              </Box>

            </Box>
          </Container>
        </Box>
      </motion.div>
      </header>

      <Box component="main" sx={{ flexGrow: 1, pt: isLanding ? 0 : { xs: 10, sm: 12 } }}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: [0.4, 0, 0.2, 1] } }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.15, ease: [0.4, 0, 1, 1] } }}
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </Box>

      <footer>
      {compactFooter ? (
      <Box sx={{ py: 1.5, borderTop: `1px solid ${isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'}`, bgcolor: isDark ? '#09090b' : '#f8fafc' }}>
        <Container maxWidth="lg" sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 2, rowGap: 0.5 }}>
          <Typography sx={{ color: isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.4)', fontSize: '0.8rem' }}>
            &copy; {new Date().getFullYear()} Procura
          </Typography>
          <Box component="nav" sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1.5, rowGap: 0.25 }}>
            <Typography component="a" href="/help/faq" sx={footerLinkSx}>{t('landing:footer.faq')}</Typography>
            <Typography component="a" href={lien('/support')} sx={footerLinkSx}>{t('public:compactFooter.support')}</Typography>
            <Typography component="a" href={lienBlog} sx={footerLinkSx}>{t('landing:nav.blog')}</Typography>
            <Typography component="a" href={lien('/privacy')} sx={footerLinkSx}>{t('public:compactFooter.privacy')}</Typography>
            <Typography component="a" href={lien('/terms')} sx={footerLinkSx}>{t('public:compactFooter.terms')}</Typography>
          </Box>
        </Container>
      </Box>
      ) : (
      <Box sx={{ py: 6, borderTop: `1px solid ${isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'}`, position: 'relative', zIndex: 1, bgcolor: isDark ? '#09090b' : '#f8fafc' }}>
        <Container maxWidth="lg">
          <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, alignItems: { xs: 'flex-start', md: 'center' }, justifyContent: 'space-between', gap: 4 }}>
            <Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
                <img src="/main.png" alt="Procura" style={{ width: 32, height: 32 }} />
                <Typography sx={{ fontWeight: 800, fontSize: '1.2rem', color: isDark ? '#fff' : '#0f172a' }}>
                  Procura
                </Typography>
              </Box>
              <Typography sx={{ color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.5)', fontSize: '0.85rem', maxWidth: 300 }}>
                {t('footer.subtitle', 'Automatisez, analysez et maîtrisez vos flux d\'achats')}
              </Typography>

              {/* Réseaux sociaux */}
              <Box sx={{ display: 'flex', gap: 1.5, mt: 2.5 }}>
                <Box
                  component="a"
                  href="https://www.tiktok.com/@procura.mirlab.cloud"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="TikTok Procura"
                  sx={{
                    width: 38, height: 38, borderRadius: 2,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    bgcolor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
                    color: isDark ? '#fff' : '#0f172a',
                    transition: 'all 0.2s',
                    '&:hover': { bgcolor: '#2563eb', color: '#fff', transform: 'translateY(-2px)' },
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5 2.59 2.59 0 0 1-2.59-2.59 2.59 2.59 0 0 1 3.43-2.45V9.4a5.66 5.66 0 0 0-.84-.06A5.69 5.69 0 0 0 4.18 15a5.69 5.69 0 0 0 9.71 4.02 5.66 5.66 0 0 0 1.67-4.02V8.83a7.33 7.33 0 0 0 4.27 1.36V7.1a4.28 4.28 0 0 1-3.23-1.28z"/>
                  </svg>
                </Box>
              </Box>
            </Box>
            
            <Box sx={{ display: 'flex', gap: { xs: 4, sm: 8 } }}>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                <Typography sx={{ color: isDark ? '#fff' : '#0f172a', fontWeight: 700, fontSize: '0.9rem', mb: 1 }}>{t('landing:footer.product')}</Typography>
                <Typography component="a" href={lien('/landing#demo-section')} sx={{ color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.6)', fontSize: '0.85rem', textDecoration: 'none', '&:hover': { color: '#2563eb' } }}>{t('landing:footer.features')}</Typography>
                <Typography component="a" href={lien('/landing#pricing-section')} sx={{ color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.6)', fontSize: '0.85rem', textDecoration: 'none', '&:hover': { color: '#2563eb' } }}>{t('landing:pricing.title')}</Typography>
                <Typography component="a" href={lien('/privacy')} sx={{ color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.6)', fontSize: '0.85rem', textDecoration: 'none', '&:hover': { color: '#2563eb' } }}>{t('public:privacy.title')}</Typography>
                <Typography component="a" href={lien('/terms')} sx={{ color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.6)', fontSize: '0.85rem', textDecoration: 'none', '&:hover': { color: '#2563eb' } }}>{t('public:terms.title')}</Typography>
              </Box>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                <Typography sx={{ color: isDark ? '#fff' : '#0f172a', fontWeight: 700, fontSize: '0.9rem', mb: 1 }}>{t('landing:footer.resources')}</Typography>
                <Typography component="a" href={lienBlog} sx={{ color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.6)', fontSize: '0.85rem', textDecoration: 'none', '&:hover': { color: '#2563eb' } }}>{t('landing:nav.blog')}</Typography>
                <Typography component="a" href="/help" sx={{ color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.6)', fontSize: '0.85rem', textDecoration: 'none', '&:hover': { color: '#2563eb' } }}>{t('landing:nav.documentation')}</Typography>
                <Typography component="a" href="/help/faq" sx={{ color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.6)', fontSize: '0.85rem', textDecoration: 'none', '&:hover': { color: '#2563eb' } }}>{t('landing:footer.faq')}</Typography>
                <Typography component="a" href={lien('/support')} sx={{ color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.6)', fontSize: '0.85rem', textDecoration: 'none', '&:hover': { color: '#2563eb' } }}>{t('landing:footer.support')}</Typography>
              </Box>
            </Box>
          </Box>
          
          <Divider sx={{ borderColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)', my: 4 }} />
          
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography sx={{ color: isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.4)', fontSize: '0.8rem' }}>
              &copy; {new Date().getFullYear()} Procura. {t('landing:footer.allRightsReserved')}
            </Typography>
          </Box>
        </Container>
      </Box>
      )}
      </footer>
    </Box>
  );
}
