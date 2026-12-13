import React from 'react';
import { Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import usePageMeta from '../../hooks/usePageMeta';
import LegalPage from '../../components/public/LegalPage';

const SECTIONS_ORDER = [
  'acceptance',
  'services',
  'accounts',
  'usage_rules',
  'subscription',
  'intellectual_property',
  'liability',
  'termination',
  'governing_law',
];

export default function TermsOfService() {
  const { t, i18n } = useTranslation(['public']);
  usePageMeta({ page: 'terms', path: '/terms' });

  const sections = SECTIONS_ORDER.map((key) => {
    const section = t(`public:terms.sections.${key}`, { returnObjects: true });
    if (!section || !section.title) return null;
    return { id: `terms-${key}`, title: section.title, content: section.content };
  }).filter(Boolean);

  return (
    <LegalPage
      label={t('public:terms.legalBadge')}
      title={t('public:terms.title')}
      updated={t('public:terms.lastUpdated', {
        date: new Date().toLocaleDateString(i18n.language || 'fr', { day: 'numeric', month: 'long', year: 'numeric' }),
      })}
      sections={sections}
      footer={(
        <>
          <Typography sx={{ fontSize: 'inherit', fontWeight: 600, color: 'text.primary', mb: 0.25 }}>
            {t('public:terms.footer.questions')}
          </Typography>
          {t('public:terms.footer.contactUs')} <strong>report.makeitreal@gmail.com</strong>
        </>
      )}
    />
  );
}
