import React, { useState, useEffect } from 'react';
import {
  Box,
  Container,
  Typography,
  ButtonBase,
  Collapse,
  alpha,
  Button,
  Chip,
  useTheme,
} from '@mui/material';
import {
  Rocket,
  Business,
  ShoppingCart,
  Receipt,
  People,
  Inventory,
  Settings,
  Lightbulb,
  School,
  LiveHelp,
  Keyboard,
  Support,
  ExpandMore,
  ChevronRight,
} from '@mui/icons-material';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import SearchBar from '../components/help/SearchBar';
import ArticleView from '../components/help/ArticleView';
import {
  documentationCategories,
  getArticlesByCategory,
} from '../data/documentationLoader';
import { useTranslation } from 'react-i18next';

// Map des icônes
const iconMap = {
  Rocket: Rocket,
  Business: Business,
  ShoppingCart: ShoppingCart,
  Receipt: Receipt,
  People: People,
  Inventory: Inventory,
  Settings: Settings,
  Lightbulb: Lightbulb,
};

const Help = () => {
  const { t } = useTranslation(['help', 'common']);
  const navigate = useNavigate();
  const { articleId } = useParams();
  const [searchParams] = useSearchParams();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [expanded, setExpanded] = useState({});

  // Gérer le filtre par catégorie depuis l'URL
  useEffect(() => {
    const categoryParam = searchParams.get('category');
    if (categoryParam) {
      setSelectedCategory(categoryParam);
    }
  }, [searchParams]);

  // Si un article est sélectionné, afficher l'ArticleView
  if (articleId) {
    return (
      <Container maxWidth="lg" sx={{ py: { xs: 1.5, md: 3 }, px: { xs: 1.5, sm: 3 } }}>
        <ArticleView articleId={articleId} />
      </Container>
    );
  }

  const handleArticleClick = (articleId) => {
    navigate(`/help/${articleId}`);
  };

  const handleQuickAction = (action) => {
    switch (action) {
      case 'tutorial':
        window.dispatchEvent(new CustomEvent('start-tutorial'));
        break;
      case 'faq':
        navigate('/help/faq');
        break;
      case 'shortcuts':
        navigate('/help/shortcuts');
        break;
      case 'support':
        window.open('mailto:report.makeitreal@gmail.com', '_blank');
        break;
      default:
        break;
    }
  };

  // Filtrer les articles par catégorie sélectionnée
  const displayedCategories = selectedCategory
    ? documentationCategories().filter((cat) => cat.id === selectedCategory)
    : documentationCategories();

  const quickActions = [
    { key: 'tutorial', icon: <School fontSize="small" />, label: t('help:quickActions.tutorial', 'Tutoriel interactif') },
    { key: 'faq', icon: <LiveHelp fontSize="small" />, label: t('help:quickActions.faq', 'FAQ') },
    { key: 'shortcuts', icon: <Keyboard fontSize="small" />, label: t('help:quickActions.shortcuts', 'Raccourcis clavier') },
    { key: 'support', icon: <Support fontSize="small" />, label: t('help:quickActions.support', 'Contacter le support') },
  ];

  const isExpanded = (categoryId) =>
    expanded[categoryId] ?? (selectedCategory === categoryId);

  const toggleCategory = (categoryId) => {
    setExpanded((prev) => ({ ...prev, [categoryId]: !isExpanded(categoryId) }));
  };

  const borderColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 1, md: 2 }, px: { xs: 1.5, sm: 3 } }}>
      {/* En-tête */}
      <Box sx={{ mb: { xs: 1, md: 2 }, textAlign: 'center' }}>
        <Typography
          variant="h5"
          component="h1"
          fontWeight={700}
          sx={{
            color: theme.palette.primary.main,
            fontSize: { xs: '1.15rem', md: '1.6rem' },
            mb: 0.5,
          }}
        >
          {t('help:title', 'Centre d\'aide ProcureGenius')}
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mb: { xs: 1.25, md: 2 }, display: { xs: 'none', sm: 'block' } }}
        >
          {t('help:subtitle', 'Trouvez rapidement les réponses à vos questions')}
        </Typography>

        {/* Barre de recherche */}
        <Box sx={{ maxWidth: 600, mx: 'auto', mb: { xs: 1, md: 1.5 } }}>
          <SearchBar autoFocus={false} />
        </Box>

        {/* Actions rapides */}
        <Box
          sx={{
            display: { xs: 'grid', sm: 'flex' },
            gridTemplateColumns: '1fr 1fr',
            gap: 1,
            justifyContent: 'center',
            flexWrap: 'wrap',
            maxWidth: { xs: 'none', sm: 'none' },
          }}
        >
          {quickActions.map((action) => (
            <Button
              key={action.key}
              variant="outlined"
              startIcon={action.icon}
              onClick={() => handleQuickAction(action.key)}
              size="small"
              sx={{
                minHeight: 36,
                justifyContent: { xs: 'flex-start', sm: 'center' },
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                fontSize: { xs: '0.78rem', sm: '0.8125rem' },
              }}
            >
              <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {action.label}
              </Box>
            </Button>
          ))}
        </Box>
      </Box>

      {/* Filtre de catégorie */}
      {selectedCategory && (
        <Box sx={{ mb: 1.5 }}>
          <Chip
            size="small"
            label={
              documentationCategories().find((c) => c.id === selectedCategory)?.title ||
              selectedCategory
            }
            onDelete={() => setSelectedCategory(null)}
            color="primary"
          />
        </Box>
      )}

      {/* Catégories et articles (groupes repliables) */}
      <Box
        sx={{
          border: 1,
          borderColor,
          borderRadius: 1.5,
          overflow: 'hidden',
          bgcolor: isDark ? 'rgba(255,255,255,0.02)' : '#fff',
        }}
      >
        {displayedCategories.map((category, idx) => {
          const IconComponent = iconMap[category.icon] || Lightbulb;
          const articles = getArticlesByCategory(category.id);
          const open = isExpanded(category.id);

          return (
            <Box
              key={category.id}
              sx={{ borderTop: idx === 0 ? 0 : 1, borderColor }}
            >
              {/* En-tête de catégorie */}
              <ButtonBase
                onClick={() => toggleCategory(category.id)}
                aria-expanded={open}
                sx={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.25,
                  px: { xs: 1.25, md: 2 },
                  py: { xs: 0.5, md: 0.75 },
                  minHeight: { xs: 40, md: 44 },
                  textAlign: 'left',
                  bgcolor: open ? alpha(category.color, 0.05) : 'transparent',
                  '&:hover': { bgcolor: alpha(category.color, 0.06) },
                }}
              >
                <Box
                  sx={{
                    width: { xs: 26, md: 30 },
                    height: { xs: 26, md: 30 },
                    flexShrink: 0,
                    borderRadius: 1,
                    backgroundColor: alpha(category.color, 0.1),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <IconComponent sx={{ fontSize: { xs: 16, md: 18 }, color: category.color }} />
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle2" fontWeight={600} color={category.color} noWrap>
                    {category.title}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap component="div" sx={{ display: { xs: 'none', sm: 'block' } }}>
                    {category.description}
                  </Typography>
                </Box>
                <Chip
                  label={`${articles.length} ${articles.length > 1 ? 'articles' : 'article'}`}
                  size="small"
                  sx={{
                    height: 20,
                    fontSize: '0.7rem',
                    backgroundColor: alpha(category.color, 0.12),
                    color: category.color,
                    fontWeight: 500,
                    flexShrink: 0,
                  }}
                />
                <ExpandMore
                  fontSize="small"
                  sx={{
                    color: 'text.secondary',
                    transition: 'transform 0.2s',
                    transform: open ? 'rotate(180deg)' : 'none',
                    flexShrink: 0,
                  }}
                />
              </ButtonBase>

              {/* Liste des articles */}
              <Collapse in={open} timeout="auto" unmountOnExit>
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
                    borderTop: 1,
                    borderColor,
                  }}
                >
                  {articles.map((article) => (
                    <ButtonBase
                      key={article.id}
                      onClick={() => handleArticleClick(article.id)}
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        textAlign: 'left',
                        px: { xs: 1.25, md: 2 },
                        py: 0.5,
                        minHeight: 40,
                        borderBottom: 1,
                        borderColor,
                        '&:hover': { bgcolor: alpha(category.color, 0.05) },
                      }}
                    >
                      <Box sx={{ flex: 1, minWidth: 0, pl: { xs: 0, md: 5.5 } }}>
                        <Typography variant="body2" fontWeight={600} noWrap>
                          {article.title}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" noWrap component="div">
                          {article.content
                            .substring(0, 120)
                            .replace(/[#*\n]/g, ' ')
                            .replace(/\s+/g, ' ')
                            .trim()}
                          ...
                        </Typography>
                      </Box>
                      <ChevronRight fontSize="small" sx={{ color: 'text.disabled', flexShrink: 0 }} />
                    </ButtonBase>
                  ))}
                </Box>
              </Collapse>
            </Box>
          );
        })}
      </Box>

      {/* Besoin d'aide supplémentaire */}
      <Box
        sx={{
          mt: { xs: 1, md: 2 },
          px: { xs: 1.25, md: 2 },
          py: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          flexWrap: 'wrap',
          background: isDark ? 'rgba(255,255,255,0.02)' : 'rgba(37,99,235,0.02)',
          border: 1,
          borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(37,99,235,0.1)',
          borderRadius: 1.5,
        }}
      >
        <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
          <Typography variant="subtitle2" fontWeight={600}>
            {t('help:needMoreHelp.title', 'Besoin d\'aide supplémentaire ?')}
          </Typography>
          <Typography variant="caption" color="text.secondary" component="div">
            {t(
              'help:needMoreHelp.description',
              'Notre équipe de support est là pour vous aider'
            )}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button
            variant="contained"
            size="small"
            startIcon={<Support />}
            sx={{ minHeight: 36 }}
            onClick={() => window.open('mailto:report.makeitreal@gmail.com', '_blank')}
          >
            {t('help:needMoreHelp.contact', 'Contacter le support')}
          </Button>
          <Button
            variant="outlined"
            size="small"
            startIcon={<School />}
            sx={{ minHeight: 36 }}
            onClick={() => window.dispatchEvent(new CustomEvent('start-tutorial'))}
          >
            {t('help:needMoreHelp.startTutorial', 'Lancer le tutoriel')}
          </Button>
        </Box>
      </Box>
    </Container>
  );
};

export default Help;
