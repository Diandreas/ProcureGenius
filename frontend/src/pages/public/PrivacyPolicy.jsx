import React from 'react';
import { Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import usePageMeta from '../../hooks/usePageMeta';
import LegalPage from '../../components/public/LegalPage';

const SECTIONS_ORDER = [
  'intro',
  'data',
  'usage',
  'ai',
  'security',
  'rights',
  'cookies',
  'contact',
];

export default function PrivacyPolicy() {
  const { t, i18n } = useTranslation(['public']);
  usePageMeta({ page: 'privacy', path: '/privacy' });

  const sections = SECTIONS_ORDER.map((key) => {
    const section = t(`public:privacy.sections.${key}`, { returnObjects: true });
    if (!section || !section.title) return null;
    const items = Array.isArray(section.items)
      ? section.items.map((item) => (item.includes(':') ? (
        <>
          <Typography component="strong" sx={{ fontSize: 'inherit', fontWeight: 600, color: 'text.primary' }}>
            {item.split(':')[0]}{t('public:privacy.labelSeparator')}
          </Typography>
          {item.split(':').slice(1).join(':')}
        </>
      ) : item))
      : undefined;
    return { id: `privacy-${key}`, title: section.title, content: section.content, items };
  }).filter(Boolean);

  return (
    <LegalPage
      label={t('public:privacy.gdprBadge')}
      title={t('public:privacy.title')}
      updated={t('public:privacy.lastUpdated', {
        date: new Date().toLocaleDateString(i18n.language || 'fr', { day: 'numeric', month: 'long', year: 'numeric' }),
      })}
      intro={t('public:privacy.intro')}
      sections={sections}
      footer={(
        <>
          <Typography sx={{ fontSize: 'inherit', fontWeight: 600, color: 'text.primary', mb: 0.25 }}>
            {t('public:privacy.footer.protected')}
          </Typography>
          {t('public:privacy.footer.exerciseRights')} <strong>report.makeitreal@gmail.com</strong>
        </>
      )}
    />
  );
}
