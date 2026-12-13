import React from 'react';
import {
    Dialog,
    DialogContent,
    Button,
    Typography,
    Box,
} from '@mui/material';
import {
    CheckCircle,
    Business,
    ShoppingCart,
    Receipt,
    Inventory,
    People,
    CompareArrows,
    Gavel,
    InfoOutlined,
    Dashboard as DashboardIcon,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import {
    useSheetDialogProps,
    SheetHandle,
    CheckList,
    BRAND_BLUE,
    SOFT_BLUE,
} from './common/UpsellContent';

// Icônes des modules ; nom, description et fonctionnalités dans
// locales/<langue>/subscription.json (modules.items.<id>).
const MODULE_ICONS = {
    dashboard: <DashboardIcon />,
    suppliers: <Business />,
    'purchase-orders': <ShoppingCart />,
    invoices: <Receipt />,
    products: <Inventory />,
    clients: <People />,
    'e-sourcing': <CompareArrows />,
    contracts: <Gavel />,
};

const buttonSx = { minHeight: 44, textTransform: 'none', fontWeight: 600, borderRadius: '8px' };

function ModuleActivationDialog({ open, moduleId, onClose, onActivate }) {
    const { t } = useTranslation(['subscription', 'common']);
    const { isMobile, dialogProps } = useSheetDialogProps('xs');
    const known = Boolean(MODULE_ICONS[moduleId]);
    const base = `subscription:modules.items.${moduleId}`;
    const features = known ? t(`${base}.features`, { returnObjects: true }) : [];
    const moduleInfo = known ? {
        name: t(`${base}.name`),
        icon: MODULE_ICONS[moduleId],
        description: t(`${base}.description`),
        features: Array.isArray(features) ? features : [],
    } : {
        name: t('subscription:modules.fallback.name'),
        icon: <DashboardIcon />,
        description: t('subscription:modules.fallback.description'),
        features: [],
    };

    return (
        <Dialog open={open} onClose={onClose} {...dialogProps}>
            {isMobile && <SheetHandle />}
            <DialogContent sx={{ px: { xs: 2.5, sm: 3 }, pt: { xs: 1.5, sm: 3 }, pb: { xs: 2.5, sm: 3 } }}>
                {/* En-tête : icône du module dans une tuile bleu doux */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
                    <Box sx={{
                        width: 44, height: 44, flexShrink: 0, borderRadius: '8px',
                        bgcolor: SOFT_BLUE, color: BRAND_BLUE,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        '& svg': { fontSize: 24 },
                    }}>
                        {moduleInfo.icon}
                    </Box>
                    <Box sx={{ minWidth: 0 }}>
                        <Typography component="h2" sx={{ fontSize: { xs: 17, sm: 18 }, fontWeight: 700, lineHeight: 1.3 }}>
                            {t('subscription:modules.activate', { module: moduleInfo.name })}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ fontSize: 12 }}>
                            {t('subscription:modules.currentlyDisabled')}
                        </Typography>
                    </Box>
                </Box>

                <Typography variant="body2" color="text.secondary" sx={{ fontSize: 14, lineHeight: 1.55 }}>
                    {moduleInfo.description}
                </Typography>

                {moduleInfo.features.length > 0 && (
                    <Box sx={{
                        mt: 2, p: 2, borderRadius: '8px',
                        border: '1px solid', borderColor: 'divider', bgcolor: 'action.hover',
                    }}>
                        <Typography sx={{ fontSize: 12, fontWeight: 600, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.4, mb: 1.25 }}>
                            {t('subscription:modules.includedFeatures')}
                        </Typography>
                        <CheckList items={moduleInfo.features} dense />
                    </Box>
                )}

                <Box sx={{ mt: 2, display: 'flex', alignItems: 'flex-start', gap: 1, color: 'text.secondary' }}>
                    <InfoOutlined sx={{ fontSize: 16, mt: '2px', color: BRAND_BLUE }} />
                    <Typography variant="body2" sx={{ fontSize: 13, lineHeight: 1.5 }}>
                        {t('subscription:modules.canDisableLater')}
                    </Typography>
                </Box>

                <Box sx={{
                    mt: 2.5, display: 'flex', gap: 1,
                    flexDirection: { xs: 'column', sm: 'row-reverse' },
                }}>
                    <Button
                        fullWidth
                        onClick={() => onActivate(moduleId)}
                        variant="contained"
                        disableElevation
                        startIcon={<CheckCircle />}
                        sx={{ ...buttonSx, bgcolor: BRAND_BLUE, '&:hover': { bgcolor: '#1d4ed8' } }}
                    >
                        {t('subscription:modules.activateNow')}
                    </Button>
                    <Button
                        fullWidth
                        onClick={onClose}
                        color="inherit"
                        sx={{ ...buttonSx, color: 'text.secondary', fontWeight: 500 }}
                    >
                        {t('common:buttons.cancel')}
                    </Button>
                </Box>
            </DialogContent>
        </Dialog>
    );
}

export default ModuleActivationDialog;
