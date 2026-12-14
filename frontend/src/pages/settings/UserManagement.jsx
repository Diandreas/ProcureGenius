import React, { useState, useEffect } from 'react';
import {
    Box,
    Divider,
    Card,
    CardContent,
    Typography,
    Button,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Paper,
    Chip,
    IconButton,
    Menu,
    MenuItem,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    TextField,
    FormControl,
    InputLabel,
    Select,
    FormControlLabel,
    Checkbox,
    FormGroup,
    Grid,
    Alert,
    Avatar,
} from '@mui/material';
import {
    Add,
    MoreVert,
    Edit,
    Delete,
    PersonAdd,
    CheckCircle,
    Cancel,
    VpnKey,
    Dashboard as DashboardIcon,
    Business,
    ShoppingCart,
    Receipt,
    Inventory,
    Group,
    MedicalServices,
    AssignmentInd,
    Science,
    LocalPharmacy,
    HealthAndSafety,
    Category as CategoryIcon,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import ModulePermissionsEditor from '../../components/settings/ModulePermissionsEditor';
import { useTranslation } from 'react-i18next';
import { authAPI } from '../../services/api';
import Mascot from '../../components/Mascot';

function UserManagement() {
    const { enqueueSnackbar } = useSnackbar();
    const { t } = useTranslation(['settings', 'common']);

    // Modules disponibles enrichis
    const AVAILABLE_MODULES = [
        // CORE
        { id: 'dashboard', name: t('settings:userManagement.modules.dashboard'), icon: <DashboardIcon />, category: 'core', description: 'Vue d\'ensemble et statistiques clés' },

        // SUPPLY CHAIN
        { id: 'suppliers', name: t('settings:userManagement.modules.suppliers'), icon: <Business />, category: 'supply', description: 'Gestion des fournisseurs et catalogues' },
        { id: 'purchase-orders', name: t('settings:userManagement.modules.purchase-orders'), icon: <ShoppingCart />, category: 'supply', description: 'Commandes d\'achat et réapprovisionnement' },
        { id: 'invoices', name: t('settings:userManagement.modules.invoices'), icon: <Receipt />, category: 'supply', description: 'Facturation clients et encaissements' },
        { id: 'products', name: t('settings:userManagement.modules.products'), icon: <Inventory />, category: 'supply', description: 'Inventaire, produits et services' },
        { id: 'clients', name: t('settings:userManagement.modules.clients'), icon: <Group />, category: 'supply', description: 'Base de données clients et historique' },

        // HEALTHCARE
        { id: 'patients', name: t('settings:userManagement.modules.patients'), icon: <AssignmentInd />, category: 'healthcare', description: 'Dossiers médicaux et historique patients' },
        { id: 'visits', name: t('settings:userManagement.modules.visits', 'Visites'), icon: <MedicalServices />, category: 'healthcare', description: 'Gestion des visites patients' },
        { id: 'consultations', name: t('settings:userManagement.modules.consultations'), icon: <HealthAndSafety />, category: 'healthcare', description: 'Consultations médicales et prescriptions' },
        { id: 'laboratory', name: t('settings:userManagement.modules.laboratory'), icon: <Science />, category: 'healthcare', description: 'Examens, résultats et plateaux techniques' },
        { id: 'pharmacy', name: t('settings:userManagement.modules.pharmacy'), icon: <LocalPharmacy />, category: 'healthcare', description: 'Dispensation et stocks de médicaments' },
    ];

    const MODULE_CATEGORIES = [
        { id: 'core', name: 'Système', icon: <DashboardIcon fontSize="small" /> },
        { id: 'supply', name: 'Gestion Commerciale', icon: <ShoppingCart fontSize="small" /> },
        { id: 'healthcare', name: 'Santé & Médical', icon: <MedicalServices fontSize="small" /> },
    ];

    // Rôles avec modules suggérés (même liste que apps/core/modules.py → ROLE_DEFAULT_MODULES)
    const ROLES_CONFIG = {
        admin: {
            label: t('settings:userManagement.roles.admin'),
            modules: ['dashboard', 'suppliers', 'purchase-orders', 'invoices', 'products', 'clients'],
            permissions: {
                can_manage_users: true,
                can_manage_settings: true,
                can_view_analytics: true,
                can_approve_purchases: true,
            },
        },
        manager: {
            label: t('settings:userManagement.roles.manager'),
            modules: ['dashboard', 'suppliers', 'purchase-orders', 'invoices', 'products', 'clients'],
            permissions: {
                can_manage_users: false,
                can_manage_settings: true,
                can_view_analytics: true,
                can_approve_purchases: true,
            },
        },
        buyer: {
            label: t('settings:userManagement.roles.buyer'),
            modules: ['dashboard', 'suppliers', 'purchase-orders', 'products'],
            permissions: {
                can_manage_users: false,
                can_manage_settings: false,
                can_view_analytics: true,
                can_approve_purchases: false,
            },
        },
        accountant: {
            label: t('settings:userManagement.roles.accountant'),
            modules: ['dashboard', 'patients', 'invoices', 'clients', 'analytics'],
            permissions: {
                can_manage_users: false,
                can_manage_settings: false,
                can_view_analytics: true,
                can_approve_purchases: false,
            },
        },
        viewer: {
            label: t('settings:userManagement.roles.viewer'),
            modules: ['dashboard'],
            permissions: {
                can_manage_users: false,
                can_manage_settings: false,
                can_view_analytics: false,
                can_approve_purchases: false,
            },
        },
        doctor: {
            label: t('settings:userManagement.roles.doctor'),
            modules: ['dashboard', 'visits', 'patients', 'consultations', 'laboratory', 'imaging', 'maternity', 'vaccination'],
            permissions: {
                can_manage_users: false,
                can_manage_settings: false,
                can_view_analytics: false,
                can_approve_purchases: false,
            },
        },
        nurse: {
            label: t('settings:userManagement.roles.nurse'),
            modules: ['dashboard', 'visits', 'patients', 'consultations', 'maternity', 'vaccination', 'laboratory'],
            permissions: {
                can_manage_users: false,
                can_manage_settings: false,
                can_view_analytics: false,
                can_approve_purchases: false,
            },
        },
        lab_tech: {
            label: t('settings:userManagement.roles.lab_tech'),
            modules: ['dashboard', 'patients', 'laboratory'],
            permissions: {
                can_manage_users: false,
                can_manage_settings: false,
                can_view_analytics: false,
                can_approve_purchases: false,
            },
        },
        pharmacist: {
            label: t('settings:userManagement.roles.pharmacist'),
            modules: ['dashboard', 'patients', 'pharmacy', 'products'],
            permissions: {
                can_manage_users: false,
                can_manage_settings: false,
                can_view_analytics: false,
                can_approve_purchases: false,
            },
        },
        biologist: {
            label: t('settings:userManagement.roles.biologist', 'Biologiste'),
            modules: ['dashboard', 'patients', 'laboratory', 'imaging'],
            permissions: {
                can_manage_users: false,
                can_manage_settings: false,
                can_view_analytics: false,
                can_approve_purchases: false,
            },
        },
        receptionist: {
            label: t('settings:userManagement.roles.receptionist'),
            modules: ['dashboard', 'visits', 'patients', 'invoices', 'clients', 'crm'],
            permissions: {
                can_manage_users: false,
                can_manage_settings: false,
                can_view_analytics: false,
                can_approve_purchases: false,
            },
        },
    };
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [anchorEl, setAnchorEl] = useState(null);
    const [selectedUser, setSelectedUser] = useState(null);
    const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
    const [permissionsDialogOpen, setPermissionsDialogOpen] = useState(false);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
    const [passwordForm, setPasswordForm] = useState({
        password: '',
        confirmPassword: '',
    });

    const [inviteForm, setInviteForm] = useState({
        email: '',
        first_name: '',
        last_name: '',
        role: 'buyer',
        password: '',
        confirmPassword: '',
    });
    // Droits choisis des la creation : plus besoin de rouvrir un second ecran
    // apres coup. Le role n'est qu'un point de depart, ce sont ces valeurs
    // qui font foi.
    const [inviteModulePerms, setInviteModulePerms] = useState({});
    const [inviteFlags, setInviteFlags] = useState({
        can_manage_users: false,
        can_manage_settings: false,
        can_view_analytics: false,
        can_approve_purchases: false,
    });

    const [permissionsForm, setPermissionsForm] = useState({
        can_manage_users: false,
        can_manage_settings: false,
        can_view_analytics: true,
        can_approve_purchases: false,
        module_access: [],
    });

    useEffect(() => {
        fetchUsers();
    }, []);

    const fetchUsers = async () => {
        setLoading(true);
        try {
            const response = await authAPI.getUsers();
            const data = response.data;
            setUsers(data.users || []);
        } catch (error) {
            console.error('Error fetching users:', error);
            if (error.response?.status === 403) {
                enqueueSnackbar(t('settings:userManagement.permissionDenied'), { variant: 'error' });
            } else {
                enqueueSnackbar(t('settings:userManagement.loadingError'), { variant: 'error' });
            }
        } finally {
            setLoading(false);
        }
    };

    const handleMenuOpen = (event, user) => {
        setAnchorEl(event.currentTarget);
        setSelectedUser(user);
    };

    const handleMenuClose = () => {
        setAnchorEl(null);
    };

    const handleInviteUser = async () => {
        if (!inviteForm.email || !inviteForm.first_name || !inviteForm.last_name) {
            enqueueSnackbar('Veuillez remplir tous les champs obligatoires', { variant: 'warning' });
            return;
        }
        if (inviteForm.password && inviteForm.password !== inviteForm.confirmPassword) {
            enqueueSnackbar('Les mots de passe ne correspondent pas', { variant: 'error' });
            return;
        }
        if (inviteForm.password && inviteForm.password.length < 8) {
            enqueueSnackbar('Le mot de passe doit contenir au moins 8 caractères', { variant: 'error' });
            return;
        }

        try {
            const payload = {
                email: inviteForm.email,
                first_name: inviteForm.first_name,
                last_name: inviteForm.last_name,
                role: inviteForm.role,
            };
            if (inviteForm.password) payload.password = inviteForm.password;
            payload.module_permissions = inviteModulePerms;
            Object.assign(payload, inviteFlags);

            await authAPI.createUser(payload);
            enqueueSnackbar('Utilisateur créé avec succès', { variant: 'success' });
            setInviteDialogOpen(false);
            setInviteForm({ email: '', first_name: '', last_name: '', role: 'buyer', password: '', confirmPassword: '' });
            setInviteModulePerms({});
            setInviteFlags({
                can_manage_users: false, can_manage_settings: false,
                can_view_analytics: false, can_approve_purchases: false,
            });
            fetchUsers();
        } catch (error) {
            const msg = error.response?.data?.error || error.message || 'Erreur lors de la création';
            enqueueSnackbar(msg, { variant: 'error' });
            console.error('Error creating user:', error.response?.data || error);
        }
    };

    const handleEditPermissions = () => {
        if (selectedUser) {
            const perms = selectedUser.permissions || {};
            setPermissionsForm({
                can_manage_users: perms.can_manage_users || false,
                can_manage_settings: perms.can_manage_settings || false,
                can_view_analytics: perms.can_view_analytics || false,
                can_approve_purchases: perms.can_approve_purchases || false,
                module_access: perms.module_access || selectedUser.enabled_modules || [],
            });
            setPermissionsDialogOpen(true);
        }
        handleMenuClose();
    };

    const handleSavePermissions = async () => {
        if (!selectedUser) return;
        try {
            await authAPI.updateUserPermissions(selectedUser.id, permissionsForm);
            enqueueSnackbar('Permissions mises à jour avec succès', { variant: 'success' });
            setPermissionsDialogOpen(false);
            fetchUsers();
        } catch (error) {
            const msg = error.response?.data?.error || error.message || 'Erreur lors de la mise à jour';
            enqueueSnackbar(msg, { variant: 'error' });
            console.error('Error updating permissions:', error.response?.data || error);
        }
    };

    const handleDeleteUser = async () => {
        if (!selectedUser) return;
        try {
            await authAPI.deleteUser(selectedUser.id);
            enqueueSnackbar(t('settings:userManagement.deleteDialog.deleteSuccess'), { variant: 'success' });
            setDeleteDialogOpen(false);
            fetchUsers();
        } catch (error) {
            const msg = error.response?.data?.error || error.message || t('settings:userManagement.deleteDialog.deleteError');
            enqueueSnackbar(msg, { variant: 'error' });
        }
        handleMenuClose();
    };

    const handlePasswordChange = async () => {
        if (!passwordForm.password || passwordForm.password !== passwordForm.confirmPassword) {
            enqueueSnackbar(t('settings:userManagement.passwordDialog.errorMatch'), { variant: 'error' });
            return;
        }
        if (passwordForm.password.length < 8) {
            enqueueSnackbar(t('settings:userManagement.passwordDialog.errorLength'), { variant: 'error' });
            return;
        }
        try {
            await authAPI.updateUser(selectedUser.id, { password: passwordForm.password });
            enqueueSnackbar(t('settings:userManagement.passwordDialog.success'), { variant: 'success' });
            setPasswordDialogOpen(false);
            setPasswordForm({ password: '', confirmPassword: '' });
        } catch (error) {
            const msg = error.response?.data?.error || t('settings:userManagement.passwordDialog.error');
            enqueueSnackbar(msg, { variant: 'error' });
        }
    };

    const getRoleChipColor = (role) => {
        const colors = {
            admin: 'error',
            manager: 'warning',
            buyer: 'primary',
            accountant: 'info',
            viewer: 'default',
        };
        return colors[role] || 'default';
    };

    if (loading) {
        return (
            <Box display="flex" justifyContent="center" alignItems="center" height="400px">
                <Mascot pose="thinking" animation="pulse" size={80} />
            </Box>
        );
    }

    return (
        <Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 4 }}>
                <Box>
                    <Typography component="h2" sx={{ fontSize: '1rem', fontWeight: 600, mb: 0.25 }}>
                        {t('settings:userManagement.title')}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                        {t('settings:userManagement.subtitle', 'Comptes du personnel, rôles et accès aux modules')}
                    </Typography>
                </Box>
                <Button
                    variant="contained"
                    startIcon={<PersonAdd />}
                    onClick={() => setInviteDialogOpen(true)}
                >
                    Créer un utilisateur
                </Button>
            </Box>

            {/* Statistiques */}
            <Grid container spacing={2} sx={{ mb: 3 }}>
                <Grid item xs={12} md={3}>
                    <Card>
                        <CardContent>
                            <Typography sx={{ fontSize: '1.375rem', fontWeight: 600, color: 'text.primary' }}>
                                {users.length}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                {t('settings:userManagement.kpi.total', 'Comptes')}
                            </Typography>
                        </CardContent>
                    </Card>
                </Grid>
                <Grid item xs={12} md={3}>
                    <Card>
                        <CardContent>
                            <Typography sx={{ fontSize: '1.375rem', fontWeight: 600, color: 'text.primary' }}>
                                {users.filter(u => u.is_active).length}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                {t('settings:userManagement.kpi.active', 'Actifs')}
                            </Typography>
                        </CardContent>
                    </Card>
                </Grid>
                <Grid item xs={12} md={3}>
                    <Card>
                        <CardContent>
                            <Typography sx={{ fontSize: '1.375rem', fontWeight: 600, color: 'text.primary' }}>
                                {users.filter(u => u.role === 'admin').length}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                {t('settings:userManagement.adminsLabel', 'Administrateurs')}
                            </Typography>
                        </CardContent>
                    </Card>
                </Grid>
                <Grid item xs={12} md={3}>
                    <Card>
                        <CardContent>
                            <Typography sx={{ fontSize: '1.375rem', fontWeight: 600, color: 'text.primary' }}>
                                {users.filter(u => !u.is_active).length}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                {t('settings:userManagement.kpi.inactive', 'Désactivés')}
                            </Typography>
                        </CardContent>
                    </Card>
                </Grid>
            </Grid>

            {/* Table des utilisateurs */}
            <Card>
                <TableContainer>
                    <Table>
                        <TableHead>
                            <TableRow>
                                <TableCell>{t('settings:userManagement.table.user')}</TableCell>
                                <TableCell>{t('settings:userManagement.table.email')}</TableCell>
                                <TableCell>{t('settings:userManagement.table.role')}</TableCell>
                                <TableCell>{t('settings:userManagement.table.modules')}</TableCell>
                                <TableCell>{t('settings:userManagement.table.status')}</TableCell>
                                <TableCell align="right">{t('settings:userManagement.table.actions')}</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {users.map((user) => (
                                <TableRow key={user.id}>
                                    <TableCell>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                                            <Avatar>
                                                {user.first_name?.charAt(0) || user.username?.charAt(0) || '?'}
                                            </Avatar>
                                            <Box>
                                                <Typography variant="subtitle2">
                                                    {user.first_name} {user.last_name}
                                                </Typography>
                                                {user.username && user.username !== user.email && (
                                                    <Typography variant="caption" color="text.secondary">
                                                        @{user.username}
                                                    </Typography>
                                                )}
                                            </Box>
                                        </Box>
                                    </TableCell>
                                    <TableCell>{user.email}</TableCell>
                                    <TableCell>
                                        <Chip
                                            label={ROLES_CONFIG[user.role]?.label || user.role}
                                            size="small"
                                            variant="outlined"
                                        />
                                    </TableCell>
                                    <TableCell>
                                        {(() => {
                                            // Accès réels : module_access s'il est renseigné (vide = tous les modules actifs)
                                            const acces = user.permissions?.module_access?.length ? user.permissions.module_access : user.enabled_modules;
                                            const n = acces?.length || 0;
                                            return (
                                                <Typography variant="body2">
                                                    {t('settings:userManagement.table.modulesCountN', { count: n, defaultValue: n > 1 ? `${n} modules` : `${n} module` })}
                                                </Typography>
                                            );
                                        })()}
                                    </TableCell>
                                    <TableCell>
                                        {user.is_active ? (
                                            <Chip label={t('settings:userManagement.status.active')} size="small" color="success" icon={<CheckCircle />} />
                                        ) : (
                                            <Chip label={t('settings:userManagement.status.inactive')} size="small" color="default" icon={<Cancel />} />
                                        )}
                                    </TableCell>
                                    <TableCell align="right">
                                        <IconButton
                                            size="small"
                                            onClick={(e) => handleMenuOpen(e, user)}
                                        >
                                            <MoreVert />
                                        </IconButton>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </TableContainer>

                {users.length === 0 && (
                    <Box sx={{ textAlign: 'center', py: 6 }}>
                        <Mascot pose="thinking" animation="float" size={80} />
                        <Typography variant="h6" color="text.secondary" sx={{ mt: 2 }}>
                            {t('settings:userManagement.noUsers')}
                        </Typography>
                    </Box>
                )}
            </Card>

            {/* Menu contextuel */}
            <Menu
                anchorEl={anchorEl}
                open={Boolean(anchorEl)}
                onClose={handleMenuClose}
            >
                <MenuItem onClick={handleEditPermissions}>
                    <Edit fontSize="small" sx={{ mr: 1 }} />
                    {t('settings:userManagement.menu.editPermissions')}
                </MenuItem>
                <MenuItem onClick={() => {
                    setPasswordDialogOpen(true);
                    handleMenuClose();
                }}>
                    <VpnKey fontSize="small" sx={{ mr: 1 }} />
                    {t('settings:userManagement.menu.changePassword')}
                </MenuItem>
                <MenuItem
                    onClick={() => {
                        setDeleteDialogOpen(true);
                        handleMenuClose();
                    }}
                    sx={{ color: 'error.main' }}
                >
                    <Delete fontSize="small" sx={{ mr: 1 }} />
                    {t('settings:userManagement.menu.deactivate')}
                </MenuItem>
            </Menu>

            {/* Dialog d'invitation */}
            <Dialog open={inviteDialogOpen} onClose={() => setInviteDialogOpen(false)} maxWidth="md" fullWidth>
                <DialogTitle>Créer un utilisateur</DialogTitle>
                <DialogContent>
                    <Grid container spacing={2} sx={{ mt: 1 }}>
                        <Grid item xs={12}>
                            <TextField
                                fullWidth
                                label={t('settings:userManagement.inviteDialog.email')}
                                type="email"
                                value={inviteForm.email}
                                onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                            />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                fullWidth
                                label={t('settings:userManagement.inviteDialog.firstName')}
                                value={inviteForm.first_name}
                                onChange={(e) => setInviteForm({ ...inviteForm, first_name: e.target.value })}
                            />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                fullWidth
                                label={t('settings:userManagement.inviteDialog.lastName')}
                                value={inviteForm.last_name}
                                onChange={(e) => setInviteForm({ ...inviteForm, last_name: e.target.value })}
                            />
                        </Grid>
                        <Grid item xs={12}>
                            <FormControl fullWidth>
                                <InputLabel>{t('settings:userManagement.inviteDialog.role')}</InputLabel>
                                <Select
                                    value={inviteForm.role}
                                    label={t('settings:userManagement.inviteDialog.role')}
                                    onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}
                                >
                                    {Object.entries(ROLES_CONFIG).map(([key, config]) => (
                                        <MenuItem key={key} value={key}>
                                            {config.label}
                                        </MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                fullWidth
                                label="Mot de passe"
                                type="password"
                                value={inviteForm.password}
                                onChange={(e) => setInviteForm({ ...inviteForm, password: e.target.value })}
                                helperText="Laisser vide pour un mot de passe temporaire"
                            />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                fullWidth
                                label="Confirmer le mot de passe"
                                type="password"
                                value={inviteForm.confirmPassword}
                                onChange={(e) => setInviteForm({ ...inviteForm, confirmPassword: e.target.value })}
                            />
                        </Grid>
                    </Grid>

                    <Divider sx={{ my: 3 }} />

                    {/* Les droits se definissent ici, en meme temps que le compte */}
                    <ModulePermissionsEditor
                        value={inviteModulePerms}
                        onChange={setInviteModulePerms}
                        flags={inviteFlags}
                        onFlagsChange={setInviteFlags}
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setInviteDialogOpen(false)}>{t('common:cancel')}</Button>
                    <Button onClick={handleInviteUser} variant="contained" startIcon={<PersonAdd />}>
                        Créer l'utilisateur
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Dialog de permissions - Redessiné */}
            <Dialog
                open={permissionsDialogOpen}
                onClose={() => setPermissionsDialogOpen(false)}
                maxWidth="md"
                fullWidth
                PaperProps={{
                    sx: { borderRadius: 2 }
                }}
            >
                <DialogTitle sx={{ pb: 1 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                        <Avatar sx={{ bgcolor: 'primary.main' }}>
                            <Edit />
                        </Avatar>
                        <Box>
                            <Typography variant="h6">{t('settings:userManagement.permissionsDialog.title')}</Typography>
                            <Typography variant="caption" color="text.secondary">
                                {selectedUser?.first_name} {selectedUser?.last_name} {selectedUser?.username && selectedUser.username !== selectedUser.email ? `(@${selectedUser.username})` : ''}
                            </Typography>
                        </Box>
                    </Box>
                </DialogTitle>
                <DialogContent dividers>
                    {selectedUser && (
                        <Box sx={{ py: 1 }}>
                            {/* Section Permissions Spéciales */}
                            <Typography variant="subtitle2" color="primary" sx={{ fontWeight: 700, mb: 2, textTransform: 'uppercase', letterSpacing: 1 }}>
                                {t('settings:userManagement.permissionsDialog.specialPermissions')}
                            </Typography>
                            <Grid container spacing={1} sx={{ mb: 4 }}>
                                {[
                                    { id: 'can_manage_users', label: t('settings:userManagement.permissions.manageUsers') },
                                    { id: 'can_manage_settings', label: t('settings:userManagement.permissions.manageSettings') },
                                    { id: 'can_view_analytics', label: t('settings:userManagement.permissions.viewAnalytics') },
                                    { id: 'can_approve_purchases', label: t('settings:userManagement.permissions.approvePurchases') },
                                ].map((perm) => (
                                    <Grid item xs={12} sm={6} key={perm.id}>
                                        <Card variant="outlined" sx={{
                                            transition: '0.2s',
                                            '&:hover': { bgcolor: 'action.hover' },
                                            borderColor: permissionsForm[perm.id] ? 'primary.light' : 'divider',
                                            bgcolor: permissionsForm[perm.id] ? 'primary.50' : 'background.paper'
                                        }}>
                                            <CardContent sx={{ py: '8px !important', px: 2 }}>
                                                <FormControlLabel
                                                    sx={{ width: '100%', m: 0 }}
                                                    control={
                                                        <Checkbox
                                                            size="small"
                                                            checked={permissionsForm[perm.id]}
                                                            onChange={(e) => setPermissionsForm({ ...permissionsForm, [perm.id]: e.target.checked })}
                                                        />
                                                    }
                                                    label={<Typography variant="body2" fontWeight={500}>{perm.label}</Typography>}
                                                />
                                            </CardContent>
                                        </Card>
                                    </Grid>
                                ))}
                            </Grid>

                            {/* Section Accès Modules */}
                            <Typography variant="subtitle2" color="primary" sx={{ fontWeight: 700, mb: 2, textTransform: 'uppercase', letterSpacing: 1 }}>
                                {t('settings:userManagement.permissionsDialog.moduleAccess')}
                            </Typography>

                            {MODULE_CATEGORIES.map((category) => (
                                <Box key={category.id} sx={{ mb: 3 }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5, pl: 0.5 }}>
                                        {category.icon}
                                        <Typography variant="subtitle2" fontWeight={600}>{category.name}</Typography>
                                    </Box>
                                    <Grid container spacing={2}>
                                        {AVAILABLE_MODULES.filter(m => m.category === category.id).map((module) => (
                                            <Grid item xs={12} sm={6} md={4} key={module.id}>
                                                <Card
                                                    variant="outlined"
                                                    sx={{
                                                        height: '100%',
                                                        cursor: 'pointer',
                                                        transition: '0.2s',
                                                        borderColor: permissionsForm.module_access.includes(module.id) ? 'primary.main' : 'divider',
                                                        bgcolor: permissionsForm.module_access.includes(module.id) ? 'primary.50' : 'background.paper',
                                                        '&:hover': {
                                                            borderColor: 'primary.main',
                                                            transform: 'translateY(-2px)',
                                                            boxShadow: '0 4px 12px rgba(0,0,0,0.05)'
                                                        }
                                                    }}
                                                    onClick={() => {
                                                        const isSelected = permissionsForm.module_access.includes(module.id);
                                                        const newModules = isSelected
                                                            ? permissionsForm.module_access.filter(m => m !== module.id)
                                                            : [...permissionsForm.module_access, module.id];
                                                        setPermissionsForm({ ...permissionsForm, module_access: newModules });
                                                    }}
                                                >
                                                    <CardContent sx={{ p: 2 }}>
                                                        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5 }}>
                                                            <Box sx={{
                                                                p: 1,
                                                                borderRadius: 1,
                                                                bgcolor: permissionsForm.module_access.includes(module.id) ? 'primary.main' : 'grey.100',
                                                                color: permissionsForm.module_access.includes(module.id) ? 'white' : 'text.secondary',
                                                                display: 'flex'
                                                            }}>
                                                                {React.cloneElement(module.icon, { fontSize: 'small' })}
                                                            </Box>
                                                            <Box sx={{ flexGrow: 1 }}>
                                                                <Typography variant="body2" fontWeight={700} sx={{ color: permissionsForm.module_access.includes(module.id) ? 'primary.main' : 'text.primary' }}>
                                                                    {module.name}
                                                                </Typography>
                                                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, lineHeight: 1.2 }}>
                                                                    {module.description}
                                                                </Typography>
                                                            </Box>
                                                            <Checkbox
                                                                size="small"
                                                                checked={permissionsForm.module_access.includes(module.id)}
                                                                sx={{ p: 0, mt: 0.5 }}
                                                            />
                                                        </Box>
                                                    </CardContent>
                                                </Card>
                                            </Grid>
                                        ))}
                                    </Grid>
                                </Box>
                            ))}
                        </Box>
                    )}
                </DialogContent>
                <DialogActions sx={{ p: 2, bgcolor: 'grey.50' }}>
                    <Button onClick={() => setPermissionsDialogOpen(false)} color="inherit">
                        {t('common:cancel')}
                    </Button>
                    <Button
                        onClick={handleSavePermissions}
                        variant="contained"
                        size="large"
                        sx={{ px: 4, borderRadius: 2 }}
                    >
                        {t('common:save')}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Dialog de suppression */}
            <Dialog open={deleteDialogOpen} onClose={() => setDeleteDialogOpen(false)}>
                <DialogTitle>{t('settings:userManagement.deleteDialog.title')}</DialogTitle>
                <DialogContent>
                    <Typography>
                        {t('settings:userManagement.deleteDialog.confirmMessage', { name: `${selectedUser?.first_name} ${selectedUser?.last_name}` })}
                    </Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeleteDialogOpen(false)}>{t('common:cancel')}</Button>
                    <Button onClick={handleDeleteUser} color="error" variant="contained">
                        {t('settings:userManagement.deleteDialog.deactivate')}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Dialog de changement de mot de passe */}
            <Dialog open={passwordDialogOpen} onClose={() => setPasswordDialogOpen(false)} maxWidth="xs" fullWidth>
                <DialogTitle>{t('settings:userManagement.passwordDialog.title')}</DialogTitle>
                <DialogContent>
                    <Typography variant="body2" sx={{ mb: 2, color: 'text.secondary' }}>
                        {t('settings:userManagement.passwordDialog.subtitle', { name: `${selectedUser?.first_name} ${selectedUser?.last_name}` })}
                    </Typography>
                    <Box sx={{ mt: 1 }}>
                        <TextField
                            fullWidth
                            label={t('settings:userManagement.passwordDialog.newPassword')}
                            type="password"
                            value={passwordForm.password}
                            onChange={(e) => setPasswordForm({ ...passwordForm, password: e.target.value })}
                            sx={{ mb: 2 }}
                        />
                        <TextField
                            fullWidth
                            label={t('settings:userManagement.passwordDialog.confirmPassword')}
                            type="password"
                            value={passwordForm.confirmPassword}
                            onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                        />
                    </Box>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setPasswordDialogOpen(false)}>{t('common:cancel')}</Button>
                    <Button onClick={handlePasswordChange} variant="contained" color="primary">
                        {t('common:save')}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}

export default UserManagement;

