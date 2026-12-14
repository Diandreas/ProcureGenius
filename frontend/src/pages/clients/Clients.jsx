import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Card, CardContent, Typography, Table, TableHead, TableRow, TableCell, TableBody,
  TextField, InputAdornment, Stack, Button, useMediaQuery, useTheme, Skeleton,
} from '@mui/material';
import { Search, ReceiptLongOutlined } from '@mui/icons-material';
import { clientsAPI } from '../../services/api';
import PageHeader from '../../components/common/PageHeader';
import EmptyState from '../../components/EmptyState';
import ErrorState from '../../components/ErrorState';
import { formatCurrency } from '../../utils/currency';
import { formatDate, formatPersonName } from '../../utils/formatters';

const joursDepuis = (iso) => {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00`);
  const auj = new Date(); auj.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((auj - d) / 86400000));
};

/**
 * Soldes patients : les patients qui doivent encore de l'argent au centre, du plus gros
 * solde au plus petit. Les patients se créent et se consultent dans « Patients » ; ici,
 * seulement ce qu'il reste à encaisser, avec un lien vers leurs factures.
 */
export default function Clients() {
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState(false);
  const [recherche, setRecherche] = useState('');

  useEffect(() => {
    clientsAPI.balances()
      .then((r) => setData(r.data))
      .catch(() => setErreur(true));
  }, []);

  const lignes = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return (data?.results || []).filter((l) => !q || l.name.toLowerCase().includes(q) || (l.phone || '').includes(q));
  }, [data, recherche]);

  if (erreur) {
    return <ErrorState title="Impossible de charger les soldes" message="Vérifiez la connexion puis réessayez." onRetry={() => window.location.reload()} showHome={false} />;
  }

  const ouvrirFactures = (l) => navigate(`/invoices?vue=a-encaisser&search=${encodeURIComponent(l.name)}`);

  return (
    <Box>
      <PageHeader
        title="Soldes patients"
        subtitle="Patients qui doivent encore un montant au centre, du plus gros solde au plus petit."
        actions={(
          <Button variant="outlined" startIcon={<ReceiptLongOutlined />} onClick={() => navigate('/invoices?vue=a-encaisser')}>
            Factures à encaisser
          </Button>
        )}
      />

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <Card sx={{ flex: 1 }}>
          <CardContent>
            <Typography variant="body2" color="text.secondary">Total restant dû</Typography>
            {data ? <Typography sx={{ fontSize: '1.375rem', fontWeight: 600 }}>{formatCurrency(data.total_due)}</Typography> : <Skeleton width={140} />}
          </CardContent>
        </Card>
        <Card sx={{ flex: 1 }}>
          <CardContent>
            <Typography variant="body2" color="text.secondary">Patients avec un solde</Typography>
            {data ? <Typography sx={{ fontSize: '1.375rem', fontWeight: 600 }}>{data.count}</Typography> : <Skeleton width={60} />}
          </CardContent>
        </Card>
      </Stack>

      <TextField
        size="small" fullWidth placeholder="Rechercher un patient (nom, téléphone)" value={recherche}
        onChange={(e) => setRecherche(e.target.value)} sx={{ mb: 2, bgcolor: 'background.paper' }}
        InputProps={{ startAdornment: <InputAdornment position="start"><Search fontSize="small" /></InputAdornment> }}
      />

      {!data ? (
        <Card><CardContent>{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={36} />)}</CardContent></Card>
      ) : lignes.length === 0 ? (
        <EmptyState
          mascotPose={recherche ? 'thinking' : 'thumbup'}
          title={recherche ? 'Aucun patient trouvé' : 'Aucun solde en attente'}
          description={recherche ? 'Essayez un autre nom ou numéro.' : 'Tous les patients ont réglé leurs factures.'}
        />
      ) : isMobile ? (
        <Stack spacing={1}>
          {lignes.map((l) => (
            <Card key={l.id} onClick={() => ouvrirFactures(l)} sx={{ cursor: 'pointer' }}>
              <CardContent sx={{ py: 1.25, '&:last-child': { pb: 1.25 } }}>
                <Box display="flex" justifyContent="space-between" gap={1}>
                  <Typography variant="body2" fontWeight={600}>{formatPersonName(l.name)}</Typography>
                  <Typography variant="body2" fontWeight={600} sx={{ whiteSpace: 'nowrap' }}>{formatCurrency(l.balance_due)}</Typography>
                </Box>
                <Typography variant="caption" color="text.secondary">
                  {l.unpaid_invoices} facture{l.unpaid_invoices > 1 ? 's' : ''} · impayée depuis {joursDepuis(l.oldest_unpaid_date)} j
                </Typography>
              </CardContent>
            </Card>
          ))}
        </Stack>
      ) : (
        <Card>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Patient</TableCell>
                <TableCell>Téléphone</TableCell>
                <TableCell align="right">Factures</TableCell>
                <TableCell>Plus ancienne impayée</TableCell>
                <TableCell align="right">Reste dû</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {lignes.map((l) => (
                <TableRow key={l.id} hover>
                  <TableCell>
                    <Typography variant="body2" fontWeight={600} sx={{ cursor: 'pointer' }} onClick={() => navigate(`/healthcare/patients/${l.id}`)}>
                      {formatPersonName(l.name)}
                    </Typography>
                  </TableCell>
                  <TableCell>{l.phone || '—'}</TableCell>
                  <TableCell align="right">{l.unpaid_invoices}</TableCell>
                  <TableCell>
                    {l.oldest_unpaid_date ? `${formatDate(l.oldest_unpaid_date)} (depuis ${joursDepuis(l.oldest_unpaid_date)} j)` : '—'}
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{formatCurrency(l.balance_due)}</TableCell>
                  <TableCell align="right">
                    <Button size="small" onClick={() => ouvrirFactures(l)}>Voir les factures</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </Box>
  );
}
