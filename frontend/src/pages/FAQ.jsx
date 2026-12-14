import React, { useState } from 'react';
import {
  Box,
  Container,
  Typography,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  TextField,
  InputAdornment,
  Chip,
  Button,
  alpha,
  useTheme,
} from '@mui/material';
import {
  ExpandMore,
  Search as SearchIcon,
  ArrowBack,
  QuestionAnswer,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const FAQ = () => {
  const { t } = useTranslation(['help', 'common']);
  const navigate = useNavigate();
  const theme = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [expanded, setExpanded] = useState(false);

  // Données FAQ organisées par catégorie (centre de santé)
  const faqData = [
    {
      category: "general",
      categoryTitle: "Général",
      questions: [
        { id: 'faq-1', question: "Qu'est-ce que Procura Santé ?", answer: "Procura Santé est le logiciel de gestion de votre centre de santé : accueil et file d'attente, dossiers patients, consultations, laboratoire, imagerie, pharmacie, facturation, suivi des patients et comptabilité, dans une seule interface." },
        { id: 'faq-2', question: "Pourquoi je ne vois pas tous les modules dans le menu ?", answer: "Le menu dépend de votre rôle. Un médecin voit les soins et le plateau technique, l'accueil voit les patients et la facturation, un pharmacien voit la pharmacie et le stock. Si un module vous manque, demandez à un administrateur de l'ajouter à votre compte dans Utilisateurs et rôles." },
        { id: 'faq-3', question: "Puis-je utiliser Procura Santé sur téléphone ?", answer: "Oui. L'interface s'adapte au téléphone et peut être installée comme une application depuis le navigateur. Les actions courantes (nouvelle visite, encaisser) sont accessibles d'un pouce." },
      ],
    },
    {
      category: "patients",
      categoryTitle: "Patients et soins",
      questions: [
        { id: 'faq-4', question: "Comment éviter de créer un patient en double ?", answer: "Avant de créer un patient, recherchez-le par nom ou par numéro de téléphone dans Patients. S'il existe déjà, créez simplement une nouvelle visite à partir de son dossier." },
        { id: 'faq-5', question: "Comment un examen prescrit arrive-t-il au laboratoire ?", answer: "Quand le médecin prescrit un examen dans la consultation, la demande apparaît automatiquement dans Laboratoire > Demandes. Le laboratoire saisit les résultats, qui reviennent dans le dossier du patient." },
        { id: 'faq-6', question: "Où trouver les rappels de vaccins et les contrôles prévus ?", answer: "Dans Suivi patients : la liste des patients à recontacter, avec le motif (rappel de vaccin, contrôle, résultat à remettre)." },
      ],
    },
    {
      category: "pharmacy",
      categoryTitle: "Pharmacie et stock",
      questions: [
        { id: 'faq-7', question: "Comment sont gérées les dates de péremption ?", answer: "Chaque entrée en stock est un lot avec sa date de péremption. À la dispensation, le lot qui expire en premier est proposé. Les lots proches de la péremption sont signalés dans Stock et lots." },
        { id: 'faq-8', question: "Où modifier le prix d'une consultation ?", answer: "Les prix des consultations et des actes ne sont pas du stock : ils se trouvent dans Facturation > Tarifs des actes." },
      ],
    },
    {
      category: "billing",
      categoryTitle: "Facturation et caisse",
      questions: [
        { id: 'faq-9', question: "Comment encaisser un paiement Mobile Money ?", answer: "Ouvrez la facture, cliquez sur Encaisser, choisissez Mobile Money, puis l'opérateur (MTN MoMo ou Orange Money) et saisissez le numéro de transaction reçu par SMS. Ce numéro est obligatoire et figure sur le reçu." },
        { id: 'faq-10', question: "Un patient ne peut payer qu'une partie : que faire ?", answer: "Enregistrez le montant reçu comme acompte. La facture passe à « Acompte versé » et le reste dû apparaît dans À encaisser et dans Soldes patients." },
        { id: 'faq-11', question: "Comment faire la clôture de caisse ?", answer: "L'onglet Caisse du jour de la page Facturation donne le total des espèces, du Mobile Money et le total encaissé de la journée." },
        { id: 'faq-12', question: "Pourquoi les montants n'ont pas de centimes ?", answer: "Le franc CFA (FCFA) ne s'utilise pas avec des centimes : tous les montants sont arrondis au franc." },
      ],
    },
    {
      category: "settings",
      categoryTitle: "Paramètres et comptes",
      questions: [
        { id: 'faq-13', question: "Comment ajouter un membre du personnel ?", answer: "Un administrateur ouvre Utilisateurs et rôles, clique sur Nouvel utilisateur, saisit le nom et l'e-mail et choisit le rôle : les modules adaptés au rôle sont sélectionnés automatiquement." },
        { id: 'faq-14', question: "Qui peut voir le chiffre d'affaires et la comptabilité ?", answer: "Le chiffre d'affaires et les analyses sont réservés aux comptes autorisés (administrateurs, comptables). La comptabilité est réservée aux administrateurs et aux comptables." },
        { id: 'faq-15', question: "Comment signaler un problème ?", answer: "Cliquez sur Signaler un problème dans la barre d'en-tête. Vous suivez ensuite votre demande dans Support." },
      ],
    },
    {
      category: "technical",
      categoryTitle: "Technique",
      questions: [
        { id: 'faq-16', question: "Mes données sont-elles sécurisées ?", answer: "Chaque compte est personnel et protégé par mot de passe ; chaque utilisateur n'accède qu'aux modules de son rôle. Les données de l'établissement sont séparées de celles des autres établissements." },
        { id: 'faq-17', question: "Puis-je exporter mes données ?", answer: "Oui : les listes s'exportent depuis leurs pages, et Paramètres propose un export comptable (patients, factures, paiements, produits)." },
      ],
    },
  ];

  const categories = [
    { id: 'all', label: 'Toutes' },
    { id: 'general', label: "Général" },
    { id: 'patients', label: "Patients et soins" },
    { id: 'pharmacy', label: "Pharmacie et stock" },
    { id: 'billing', label: "Facturation et caisse" },
    { id: 'settings', label: "Paramètres et comptes" },
    { id: 'technical', label: "Technique" },
  ];

  // Filtrer les questions
  const filteredFaq = faqData
    .map((categoryData) => {
      if (selectedCategory !== 'all' && categoryData.category !== selectedCategory) {
        return null;
      }

      const filteredQuestions = categoryData.questions.filter((q) => {
        if (!searchQuery) return true;
        const search = searchQuery.toLowerCase();
        return (
          q.question.toLowerCase().includes(search) ||
          q.answer.toLowerCase().includes(search)
        );
      });

      if (filteredQuestions.length === 0) return null;

      return {
        ...categoryData,
        questions: filteredQuestions,
      };
    })
    .filter(Boolean);

  const handleChange = (panel) => (event, isExpanded) => {
    setExpanded(isExpanded ? panel : false);
  };

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      {/* En-tête */}
      <Box sx={{ mb: 4 }}>
        <Button
          startIcon={<ArrowBack />}
          onClick={() => navigate('/help')}
          sx={{ mb: 2 }}
        >
          {t('help:faq.backToHelp', 'Retour à l\'aide')}
        </Button>

        <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
          <QuestionAnswer
            sx={{
              fontSize: 40,
              mr: 2,
              color: theme.palette.primary.main,
            }}
          />
          <Typography variant="h4" component="h1" fontWeight={700}>
            {t('help:faq.title', 'Questions fréquentes (FAQ)')}
          </Typography>
        </Box>

        <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>
          {t(
            'help:faq.subtitle',
            'Trouvez rapidement des réponses aux questions les plus courantes'
          )}
        </Typography>

        {/* Barre de recherche */}
        <TextField
          fullWidth
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t('help:faq.searchPlaceholder', 'Rechercher une question...')}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon />
              </InputAdornment>
            ),
          }}
          sx={{ mb: 3 }}
        />

        {/* Filtres par catégorie */}
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {categories.map((cat) => (
            <Chip
              key={cat.id}
              label={cat.label}
              onClick={() => setSelectedCategory(cat.id)}
              color={selectedCategory === cat.id ? 'primary' : 'default'}
              variant={selectedCategory === cat.id ? 'filled' : 'outlined'}
              sx={{ cursor: 'pointer' }}
            />
          ))}
        </Box>
      </Box>

      {/* Liste des questions */}
      {filteredFaq.length > 0 ? (
        filteredFaq.map((categoryData) => (
          <Box key={categoryData.category} sx={{ mb: 4 }}>
            <Typography
              variant="h6"
              fontWeight={600}
              sx={{
                mb: 2,
                color: theme.palette.primary.main,
                display: 'flex',
                alignItems: 'center',
                gap: 1,
              }}
            >
              {categoryData.categoryTitle}
              <Chip
                label={categoryData.questions.length}
                size="small"
                sx={{
                  backgroundColor: alpha(theme.palette.primary.main, 0.1),
                  color: theme.palette.primary.main,
                }}
              />
            </Typography>

            {categoryData.questions.map((question) => (
              <Accordion
                key={question.id}
                expanded={expanded === question.id}
                onChange={handleChange(question.id)}
                elevation={0}
                sx={{
                  mb: 1,
                  border: 1,
                  borderColor: 'divider',
                  borderRadius: '8px !important',
                  '&:before': {
                    display: 'none',
                  },
                  '&.Mui-expanded': {
                    borderColor: theme.palette.primary.main,
                  },
                }}
              >
                <AccordionSummary
                  expandIcon={<ExpandMore />}
                  sx={{
                    '&.Mui-expanded': {
                      backgroundColor: alpha(theme.palette.primary.main, 0.05),
                    },
                  }}
                >
                  <Typography fontWeight={500}>{question.question}</Typography>
                </AccordionSummary>
                <AccordionDetails>
                  <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7 }}>
                    {question.answer}
                  </Typography>
                </AccordionDetails>
              </Accordion>
            ))}
          </Box>
        ))
      ) : (
        <Box sx={{ textAlign: 'center', py: 6 }}>
          <Typography variant="h6" color="text.secondary" gutterBottom>
            {t('help:faq.noResults', 'Aucune question trouvée')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('help:faq.tryDifferent', 'Essayez avec d\'autres mots-clés ou catégories')}
          </Typography>
        </Box>
      )}

      {/* Contact support */}
      <Box
        sx={{
          mt: 6,
          p: 4,
          textAlign: 'center',
          background: `linear-gradient(135deg, ${alpha(
            theme.palette.primary.main,
            0.05
          )} 0%, ${alpha(theme.palette.secondary.main, 0.05)} 100%)`,
          borderRadius: 2,
          border: 1,
          borderColor: 'divider',
        }}
      >
        <Typography variant="h6" fontWeight={600} gutterBottom>
          {t('help:faq.stillNeedHelp', 'Vous n\'avez pas trouvé votre réponse ?')}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t('help:faq.contactUs', 'Notre équipe de support est là pour vous aider')}
        </Typography>
        <Button
          variant="contained"
          onClick={() => navigate('/support/my-tickets')}
        >
          {t('help:faq.contactSupport', 'Contacter le support')}
        </Button>
      </Box>
    </Container>
  );
};

export default FAQ;
