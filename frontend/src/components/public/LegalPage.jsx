import React, { useEffect } from 'react';
import { Box, Container, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';

/**
 * Mise en page commune des pages légales (confidentialité, CGU) :
 * colonne de texte lisible (~760px) et sommaire collant sur ordinateur.
 *
 * sections : [{ id, title, content?, items? }]
 */
export default function LegalPage({ label, title, updated, intro, sections, footer }) {
  const { t } = useTranslation(['public']);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const goTo = (id) => (e) => {
    const el = document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    const top = el.getBoundingClientRect().top + window.scrollY - 96;
    window.scrollTo({ top, behavior: 'smooth' });
  };

  return (
    <Box sx={{ py: { xs: 4, md: 6 } }}>
      <Container maxWidth="lg">
        <Box sx={{ display: 'flex', gap: 6, justifyContent: 'center', alignItems: 'flex-start' }}>
          {/* Sommaire */}
          <Box
            component="nav"
            aria-label={t('public:legal.toc')}
            sx={{
              display: { xs: 'none', md: 'block' },
              width: 220,
              flexShrink: 0,
              position: 'sticky',
              top: 112,
              pt: 0.5,
            }}
          >
            <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: 'text.secondary', mb: 1 }}>
              {t('public:legal.toc')}
            </Typography>
            <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, borderLeft: '1px solid', borderColor: 'divider' }}>
              {sections.map((s) => (
                <Box component="li" key={s.id}>
                  <Box
                    component="a"
                    href={`#${s.id}`}
                    onClick={goTo(s.id)}
                    sx={{
                      display: 'block',
                      pl: 1.5,
                      py: 0.5,
                      ml: '-1px',
                      borderLeft: '1px solid transparent',
                      fontSize: '0.8rem',
                      lineHeight: 1.4,
                      color: 'text.secondary',
                      textDecoration: 'none',
                      '&:hover': { color: 'primary.main', borderLeftColor: 'primary.main' },
                    }}
                  >
                    {s.title}
                  </Box>
                </Box>
              ))}
            </Box>
          </Box>

          {/* Texte */}
          <Box component="article" sx={{ flex: 1, minWidth: 0, maxWidth: 760 }}>
            <Box sx={{ pb: 2.5, mb: 3, borderBottom: '1px solid', borderColor: 'divider' }}>
              {label && (
                <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, color: 'primary.main', mb: 1 }}>
                  {label}
                </Typography>
              )}
              <Typography component="h1" sx={{ fontSize: { xs: '1.625rem', md: '2rem' }, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2, mb: 1 }}>
                {title}
              </Typography>
              <Typography sx={{ fontSize: '0.85rem', color: 'text.secondary' }}>
                {updated}
              </Typography>
            </Box>

            {intro && (
              <Typography sx={{ fontSize: '0.95rem', lineHeight: 1.7, color: 'text.primary', mb: 3 }}>
                {intro}
              </Typography>
            )}

            {sections.map((s) => (
              <Box component="section" key={s.id} id={s.id} sx={{ mb: 3, scrollMarginTop: 96 }}>
                <Typography component="h2" sx={{ fontSize: '1.05rem', fontWeight: 700, mb: 0.75 }}>
                  {s.title}
                </Typography>
                {s.content && (
                  <Typography sx={{ fontSize: '0.9rem', lineHeight: 1.7, color: 'text.secondary', mb: s.items ? 1 : 0 }}>
                    {s.content}
                  </Typography>
                )}
                {Array.isArray(s.items) && (
                  <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                    {s.items.map((item, i) => (
                      <Box component="li" key={i} sx={{ fontSize: '0.9rem', lineHeight: 1.7, color: 'text.secondary', mb: 0.25 }}>
                        {item}
                      </Box>
                    ))}
                  </Box>
                )}
              </Box>
            ))}

            {footer && (
              <Box sx={{ mt: 4, p: 2, borderRadius: 1.5, border: '1px solid', borderColor: 'divider', fontSize: '0.85rem', color: 'text.secondary' }}>
                {footer}
              </Box>
            )}
          </Box>
        </Box>
      </Container>
    </Box>
  );
}
