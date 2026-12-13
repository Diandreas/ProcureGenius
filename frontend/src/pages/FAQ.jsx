import React, { useState, useEffect } from 'react';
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
  useMediaQuery,
  ButtonBase,
  Collapse,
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
  const isPhone = useMediaQuery(theme.breakpoints.down('sm'));
  // Groupes de catégories : repliés par défaut sur mobile (sauf recherche / filtre)
  const [openGroups, setOpenGroups] = useState({});
  const isGroupOpen = (cat) =>
    openGroups[cat] ?? (!isPhone || Boolean(searchQuery) || selectedCategory !== 'all');
  const toggleGroup = (cat) =>
    setOpenGroups((prev) => ({ ...prev, [cat]: !isGroupOpen(cat) }));
  // Une nouvelle recherche / un nouveau filtre réouvre les groupes correspondants
  useEffect(() => { setOpenGroups({}); }, [searchQuery, selectedCategory]);

  // Données FAQ organisées par catégorie
  const faqData = [
    {
      category: 'general',
      categoryTitle: 'Général',
      questions: [
        {
          id: 'faq-1',
          question: 'Qu\'est-ce que ProcureGenius ?',
          answer:
            'ProcureGenius est une solution complète de gestion des achats et de la relation fournisseur. Elle vous permet de gérer vos fournisseurs, bons de commande, factures, produits et clients dans une interface unique et intuitive.',
        },
        {
          id: 'faq-2',
          question: 'Comment créer un compte ?',
          answer:
            'Vous pouvez créer un compte en cliquant sur "S\'inscrire" sur la page d\'accueil. Remplissez le formulaire avec vos informations professionnelles. Vous recevrez un email de confirmation pour activer votre compte.',
        },
        {
          id: 'faq-3',
          question: 'Combien coûte ProcureGenius ?',
          answer:
            'ProcureGenius propose plusieurs formules adaptées à vos besoins. Consultez notre page Tarifs pour voir les différentes options. Nous offrons également une période d\'essai gratuite pour tester la plateforme.',
        },
        {
          id: 'faq-4',
          question: 'Puis-je importer mes données existantes ?',
          answer:
            'Oui, ProcureGenius propose plusieurs options d\'import : import Excel pour les données en masse, import de factures PDF via l\'IA, et une API pour des intégrations personnalisées. Notre équipe peut vous accompagner dans la migration de vos données.',
        },
      ],
    },
    {
      category: 'suppliers',
      categoryTitle: 'Fournisseurs',
      questions: [
        {
          id: 'faq-5',
          question: 'Comment ajouter un fournisseur ?',
          answer:
            'Allez dans le module Fournisseurs, cliquez sur "Nouveau fournisseur", remplissez les informations obligatoires (nom, email) et les informations complémentaires. Vous pouvez également créer un fournisseur rapidement lors de la création d\'un bon de commande.',
        },
        {
          id: 'faq-6',
          question: 'Peut-on gérer plusieurs contacts par fournisseur ?',
          answer:
            'Oui, vous pouvez ajouter autant de contacts que nécessaire pour chaque fournisseur. Dans la fiche fournisseur, section "Contacts", vous pouvez ajouter des personnes de contact avec leurs coordonnées et définir un contact principal.',
        },
        {
          id: 'faq-7',
          question: 'Comment désactiver un fournisseur ?',
          answer:
            'Ouvrez la fiche du fournisseur et cliquez sur "Désactiver". Le fournisseur reste dans votre base mais n\'apparaît plus dans les listes actives. Vous pouvez le réactiver à tout moment. La suppression définitive n\'est possible que si aucune transaction n\'existe.',
        },
      ],
    },
    {
      category: 'purchase-orders',
      categoryTitle: 'Bons de commande',
      questions: [
        {
          id: 'faq-8',
          question: 'Comment créer un bon de commande ?',
          answer:
            'Allez dans Bons de commande > Nouveau. Sélectionnez le fournisseur, ajoutez les produits depuis le catalogue ou créez-en de nouveaux, indiquez les quantités et validez. Le numéro de commande est généré automatiquement.',
        },
        {
          id: 'faq-9',
          question: 'Peut-on modifier un bon de commande après envoi ?',
          answer:
            'Un bon de commande envoyé ne peut pas être modifié directement. Vous devez l\'annuler et en créer un nouveau, ou créer un bon de commande complémentaire. Seuls les brouillons sont modifiables librement.',
        },
        {
          id: 'faq-10',
          question: 'Comment réceptionner une commande ?',
          answer:
            'Ouvrez le bon de commande et cliquez sur "Réceptionner". Vous pouvez faire une réception complète (toutes les quantités) ou partielle. Les stocks sont mis à jour automatiquement si la gestion de stock est activée pour les produits.',
        },
        {
          id: 'faq-11',
          question: 'Peut-on envoyer le bon de commande par email au fournisseur ?',
          answer:
            'Oui, lors de l\'enregistrement du bon de commande, vous pouvez choisir "Enregistrer et envoyer". Un email avec le PDF du bon de commande sera envoyé automatiquement au fournisseur.',
        },
      ],
    },
    {
      category: 'invoices',
      categoryTitle: 'Factures',
      questions: [
        {
          id: 'faq-12',
          question: 'Comment créer une facture ?',
          answer:
            'Vous pouvez créer une facture depuis un bon de commande reçu (méthode recommandée) ou manuellement depuis le module Factures. L\'assistant IA permet également d\'importer automatiquement des factures PDF.',
        },
        {
          id: 'faq-13',
          question: 'Comment importer des factures avec l\'IA ?',
          answer:
            'Allez dans l\'Assistant IA, glissez-déposez vos PDFs de factures. L\'IA extrait automatiquement toutes les informations (numéro, dates, fournisseur, lignes, montants). Vérifiez les données et validez pour créer les factures.',
        },
        {
          id: 'faq-14',
          question: 'Comment enregistrer un paiement ?',
          answer:
            'Ouvrez la facture, cliquez sur "Enregistrer un paiement", indiquez la date, le montant, le mode de paiement et la référence. Vous pouvez faire des paiements partiels. Le solde restant est calculé automatiquement.',
        },
        {
          id: 'faq-15',
          question: 'Peut-on gérer les relances de paiement ?',
          answer:
            'Oui, les factures en retard apparaissent en rouge dans la liste. Vous pouvez envoyer des emails de relance directement depuis la fiche facture. L\'historique des relances est conservé.',
        },
      ],
    },
    {
      category: 'products',
      categoryTitle: 'Produits',
      questions: [
        {
          id: 'faq-16',
          question: 'Comment ajouter un produit au catalogue ?',
          answer:
            'Module Produits > Nouveau produit. Remplissez les informations de base (nom, référence, prix), choisissez la catégorie, ajoutez une image et les fournisseurs. Vous pouvez activer la gestion de stock si c\'est un produit physique.',
        },
        {
          id: 'faq-17',
          question: 'Comment gérer les stocks ?',
          answer:
            'Activez la gestion de stock dans la fiche produit. Définissez un stock minimum pour recevoir des alertes. Les stocks se mettent à jour automatiquement lors des réceptions et ventes. Vous pouvez faire des ajustements manuels et des inventaires.',
        },
        {
          id: 'faq-18',
          question: 'Peut-on avoir plusieurs fournisseurs pour un même produit ?',
          answer:
            'Oui, dans la fiche produit, section "Fournisseurs", vous pouvez ajouter plusieurs fournisseurs avec un prix différent pour chacun. Cela vous permet de comparer et choisir le meilleur prix lors de la création d\'un bon de commande.',
        },
        {
          id: 'faq-19',
          question: 'Comment importer un catalogue de produits ?',
          answer:
            'Module Produits > Importer. Téléchargez le modèle Excel fourni, remplissez-le avec vos données (nom, référence, prix, catégorie, etc.) et importez le fichier. Le système vérifie les données avant import.',
        },
      ],
    },
    {
      category: 'settings',
      categoryTitle: 'Paramètres',
      questions: [
        {
          id: 'faq-20',
          question: 'Comment ajouter un utilisateur ?',
          answer:
            'Paramètres > Utilisateurs > Inviter un utilisateur. Entrez l\'email, le nom et choisissez le rôle (Administrateur, Manager, Utilisateur, Lecture seule). L\'utilisateur reçoit un email d\'invitation pour créer son compte.',
        },
        {
          id: 'faq-21',
          question: 'Quels sont les différents rôles ?',
          answer:
            'Administrateur : accès complet. Manager : gestion des données sans accès aux paramètres. Utilisateur : consultation et création limitée. Lecture seule : consultation uniquement. Vous pouvez aussi créer des rôles personnalisés.',
        },
        {
          id: 'faq-22',
          question: 'Comment personnaliser la numérotation ?',
          answer:
            'Paramètres > Entreprise > Numérotation. Définissez le format pour les factures, devis, bons de commande, etc. Utilisez les variables {YYYY}, {MM}, {N} pour créer votre format personnalisé (ex: FAC-2024-0001).',
        },
        {
          id: 'faq-23',
          question: 'Comment activer/désactiver un module ?',
          answer:
            'Paramètres > Modules. Activez ou désactivez les modules selon vos besoins (Fournisseurs, Clients, E-Sourcing, etc.). L\'activation dépend de votre formule d\'abonnement.',
        },
      ],
    },
    {
      category: 'technical',
      categoryTitle: 'Technique',
      questions: [
        {
          id: 'faq-24',
          question: 'Est-ce que mes données sont sécurisées ?',
          answer:
            'Oui, vos données sont hébergées sur des serveurs sécurisés avec chiffrement. Nous effectuons des sauvegardes quotidiennes automatiques. L\'accès est protégé par authentification forte et vous pouvez activer la 2FA.',
        },
        {
          id: 'faq-25',
          question: 'Puis-je exporter mes données ?',
          answer:
            'Oui, vous pouvez exporter vos données à tout moment en Excel ou CSV depuis chaque module. Les factures et bons de commande peuvent être exportés en PDF. Une exportation complète est disponible dans les paramètres.',
        },
        {
          id: 'faq-26',
          question: 'Y a-t-il une application mobile ?',
          answer:
            'ProcureGenius est une application web responsive qui fonctionne parfaitement sur mobile et tablette. Vous pouvez l\'installer comme application (PWA) sur votre téléphone pour un accès rapide.',
        },
        {
          id: 'faq-27',
          question: 'Puis-je intégrer ProcureGenius avec d\'autres outils ?',
          answer:
            'Oui, ProcureGenius propose une API REST pour des intégrations personnalisées. Nous proposons également des connecteurs pour les logiciels comptables populaires. Contactez le support pour plus d\'informations.',
        },
      ],
    },
  ];

  const categories = [
    { id: 'all', label: 'Toutes' },
    { id: 'general', label: 'Général' },
    { id: 'suppliers', label: 'Fournisseurs' },
    { id: 'purchase-orders', label: 'Bons de commande' },
    { id: 'invoices', label: 'Factures' },
    { id: 'products', label: 'Produits' },
    { id: 'settings', label: 'Paramètres' },
    { id: 'technical', label: 'Technique' },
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
    <Container maxWidth="lg" sx={{ py: { xs: 1, md: 2 }, px: { xs: 1.5, sm: 3 } }}>
      {/* En-tête */}
      <Box sx={{ mb: { xs: 1, md: 1.5 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: { xs: 0.5, md: 1 }, flexWrap: 'wrap' }}>
          <Button
            startIcon={<ArrowBack />}
            onClick={() => navigate('/help')}
            size="small"
            sx={{ minHeight: 36, ml: -1 }}
          >
            {t('help:faq.backToHelp', 'Retour à l\'aide')}
          </Button>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
          <QuestionAnswer
            sx={{
              fontSize: { xs: 22, md: 28 },
              color: theme.palette.primary.main,
            }}
          />
          <Typography
            variant="h5"
            component="h1"
            fontWeight={700}
            sx={{ fontSize: { xs: '1.15rem', md: '1.5rem' } }}
          >
            {t('help:faq.title', 'Questions fréquentes (FAQ)')}
          </Typography>
        </Box>

        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mb: 1, display: { xs: 'none', sm: 'block' } }}
        >
          {t(
            'help:faq.subtitle',
            'Trouvez rapidement des réponses aux questions les plus courantes'
          )}
        </Typography>

        {/* Barre de recherche */}
        <TextField
          fullWidth
          size="small"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t('help:faq.searchPlaceholder', 'Rechercher une question...')}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          }}
          sx={{ mb: 1, mt: { xs: 1, sm: 0 } }}
        />

        {/* Filtres par catégorie (défilement horizontal sur mobile) */}
        <Box
          sx={{
            display: 'flex',
            gap: 0.75,
            flexWrap: { xs: 'nowrap', sm: 'wrap' },
            overflowX: { xs: 'auto', sm: 'visible' },
            mx: { xs: -1.5, sm: 0 },
            px: { xs: 1.5, sm: 0 },
            pb: { xs: 0.5, sm: 0 },
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
          }}
        >
          {categories.map((cat) => (
            <Chip
              key={cat.id}
              label={cat.label}
              size="small"
              onClick={() => setSelectedCategory(cat.id)}
              color={selectedCategory === cat.id ? 'primary' : 'default'}
              variant={selectedCategory === cat.id ? 'filled' : 'outlined'}
              sx={{ cursor: 'pointer', flexShrink: 0, height: 28 }}
            />
          ))}
        </Box>
      </Box>

      {/* Liste des questions */}
      {filteredFaq.length > 0 ? (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '1fr 1fr', lg: 'repeat(3, minmax(0, 1fr))' },
            columnGap: 2,
            alignItems: 'start',
          }}
        >
        {filteredFaq.map((categoryData) => (
          <Box key={categoryData.category} sx={{ mb: { xs: 0.75, md: 1.25 } }}>
            <ButtonBase
              onClick={() => toggleGroup(categoryData.category)}
              aria-expanded={isGroupOpen(categoryData.category)}
              sx={{
                width: '100%',
                justifyContent: 'flex-start',
                minHeight: 32,
                mb: 0.25,
                borderRadius: 1,
                fontWeight: 600,
                fontSize: '0.875rem',
                color: theme.palette.primary.main,
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
              }}
            >
              {categoryData.categoryTitle}
              <Chip
                label={categoryData.questions.length}
                size="small"
                sx={{
                  height: 18,
                  fontSize: '0.7rem',
                  backgroundColor: alpha(theme.palette.primary.main, 0.1),
                  color: theme.palette.primary.main,
                }}
              />
              <ExpandMore
                fontSize="small"
                sx={{
                  ml: 'auto',
                  color: 'text.secondary',
                  transition: 'transform 0.2s',
                  transform: isGroupOpen(categoryData.category) ? 'rotate(180deg)' : 'none',
                }}
              />
            </ButtonBase>

            <Collapse in={isGroupOpen(categoryData.category)} timeout="auto">
            <Box
              sx={{
                border: 1,
                borderColor: 'divider',
                borderRadius: 1.5,
                overflow: 'hidden',
              }}
            >
              {categoryData.questions.map((question, idx) => (
                <Accordion
                  key={question.id}
                  expanded={expanded === question.id}
                  onChange={handleChange(question.id)}
                  elevation={0}
                  disableGutters
                  square
                  TransitionProps={{ unmountOnExit: true }}
                  sx={{
                    border: 0,
                    borderTop: idx === 0 ? 0 : 1,
                    borderColor: 'divider',
                    borderRadius: 0,
                    boxShadow: 'none',
                    m: 0,
                    '&.Mui-expanded': { m: 0 },
                    '&:before': {
                      display: 'none',
                    },
                  }}
                >
                  <AccordionSummary
                    expandIcon={<ExpandMore fontSize="small" />}
                    sx={{
                      minHeight: 40,
                      px: { xs: 1.25, md: 1.5 },
                      '& .MuiAccordionSummary-content': { my: 0.5 },
                      '&.Mui-expanded': {
                        backgroundColor: alpha(theme.palette.primary.main, 0.05),
                      },
                    }}
                  >
                    <Typography variant="body2" fontWeight={500}>{question.question}</Typography>
                  </AccordionSummary>
                  <AccordionDetails sx={{ px: { xs: 1.25, md: 1.5 }, py: 1 }}>
                    <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
                      {question.answer}
                    </Typography>
                  </AccordionDetails>
                </Accordion>
              ))}
            </Box>
            </Collapse>
          </Box>
        ))}
        </Box>
      ) : (
        <Box sx={{ textAlign: 'center', py: 4 }}>
          <Typography variant="subtitle1" color="text.secondary" gutterBottom>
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
          mt: { xs: 1, md: 1.5 },
          px: { xs: 1.25, md: 2 },
          py: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          flexWrap: 'wrap',
          background: alpha(theme.palette.primary.main, 0.05),
          borderRadius: 1.5,
          border: 1,
          borderColor: 'divider',
        }}
      >
        <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
          <Typography variant="subtitle2" fontWeight={600}>
            {t('help:faq.stillNeedHelp', 'Vous n\'avez pas trouvé votre réponse ?')}
          </Typography>
          <Typography variant="caption" color="text.secondary" component="div">
            {t('help:faq.contactUs', 'Notre équipe de support est là pour vous aider')}
          </Typography>
        </Box>
        <Button
          variant="contained"
          size="small"
          sx={{ minHeight: 36 }}
          onClick={() => window.open('mailto:support@procuregenius.com', '_blank')}
        >
          {t('help:faq.contactSupport', 'Contacter le support')}
        </Button>
      </Box>
    </Container>
  );
};

export default FAQ;
