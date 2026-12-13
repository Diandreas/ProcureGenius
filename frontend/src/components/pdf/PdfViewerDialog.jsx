// Visionneuse PDF integree (s'affiche DANS l'app, sans sortir).
// Rendu via react-pdf (pdf.js). Boutons Telecharger + Partager :
//  - natif (Capacitor) : Filesystem + FileOpener / Share
//  - web : <a download> / nouvel onglet
//
// Usage : <PdfViewerDialog open={bool} blob={Blob} filename="x.pdf" onClose={fn} />

import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/TextLayer.css';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import {
  Dialog, Box, IconButton, Typography, CircularProgress, Button, useMediaQuery,
} from '@mui/material';
import {
  Close, Download, Share as ShareIcon, NavigateBefore, NavigateNext, Print as PrintIcon,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { isNativePlatform, savePdfToDevice, sharePdf } from '../../services/pdfNative';
// eslint-disable-next-line import/no-unresolved
import { printPdfBlob } from '../../services/pdfPrint';
import PdfJsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker';


// Worker pdf.js, embarque dans le build (Vite le livre en fichier .js : bon
// type MIME quel que soit le serveur, et precharge par le service worker).
// L'aperçu fonctionne donc aussi hors ligne, dans le navigateur comme dans
// l'app native. Avant : CDN unpkg -> aperçu impossible sans reseau.

if (typeof window !== 'undefined' && !pdfjs.GlobalWorkerOptions.workerPort) {
  try {
    pdfjs.GlobalWorkerOptions.workerPort = new PdfJsWorker();
  } catch {
    // Navigateur sans worker module : repli sur l'ancien chargement
    pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
  }
}

const BG = '#1e222d';

// Bouton Imprimer : ordinateur uniquement (cadre cache). Sur telephone, on
// imprime depuis Partager (feuille du systeme) ; dans l'app, depuis Telecharger.
const canFramePrint = typeof window !== 'undefined' && !isNativePlatform()
  && !(window.matchMedia?.('(pointer: coarse)').matches || /iPhone|iPad|Android/i.test(navigator.userAgent || ''));

export default function PdfViewerDialog({ open, blob, filename = 'document.pdf', title, onClose }) {
  const { t } = useTranslation(['invoices', 'common']);
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const isSmall = useMediaQuery('(max-width:768px)');

  // URL objet pour le rendu (revoquee a la fermeture).
  const fileUrl = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }, [fileUrl]);
  useEffect(() => { if (open) setPage(1); }, [open]);

  const onLoad = useCallback(({ numPages }) => setNumPages(numPages), []);

  const handleDownload = async () => {
    if (!blob) return;
    setBusy(true);
    try {
      if (isNativePlatform()) {
        await savePdfToDevice(blob, filename);
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } finally { setBusy(false); }
  };

  const handleShare = async () => {
    if (!blob) return;
    setBusy(true);
    try {
      if (isNativePlatform()) {
        await sharePdf(blob, filename, title || 'Document');
      } else if (navigator.share) {
        await navigator.share({ files: [new File([blob], filename, { type: 'application/pdf' })], title });
      } else {
        await handleDownload(); // pas de partage (ordinateur) : on telecharge
        return;
      }
    } catch { /* annulation utilisateur : silencieux */ }
    finally { setBusy(false); }
  };

  // Largeur de page adaptee a l'ecran (max 800 sur grand ecran).
  const pageWidth = isSmall ? Math.min(window.innerWidth - 16, 720) : 800;

  return (
    <Dialog fullScreen open={open} onClose={onClose}
      PaperProps={{ sx: { bgcolor: BG } }}>
      {/* Barre du haut */}
      <Box sx={{
        display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 1,
        bgcolor: 'rgba(0,0,0,0.35)', color: '#fff',
        position: 'sticky', top: 0, zIndex: 2,
      }}>
        <IconButton onClick={onClose} sx={{ color: '#fff' }} aria-label={t('invoices:pdfViewer.close')}>
          <Close />
        </IconButton>
        <Typography sx={{ flex: 1, fontWeight: 600, fontSize: '0.95rem', noWrap: true,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {title || filename}
        </Typography>
        {canFramePrint && (
          <IconButton onClick={() => printPdfBlob(blob, filename, title)} disabled={busy || !blob} sx={{ color: '#fff' }} aria-label={t('invoices:buttons.print')}>
            <PrintIcon />
          </IconButton>
        )}
        <IconButton onClick={handleShare} disabled={busy} sx={{ color: '#fff' }} aria-label={t('invoices:pdfViewer.share')}>
          <ShareIcon />
        </IconButton>
        <IconButton onClick={handleDownload} disabled={busy} sx={{ color: '#fff' }} aria-label={t('invoices:pdfViewer.download')}>
          {busy ? <CircularProgress size={20} sx={{ color: '#fff' }} /> : <Download />}
        </IconButton>
      </Box>

      {/* Zone de rendu, defilable */}
      <Box sx={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column',
        alignItems: 'center', py: 2, gap: 2 }}>
        {fileUrl && (
          <Document
            file={fileUrl}
            onLoadSuccess={onLoad}
            loading={<CircularProgress sx={{ color: '#fff', mt: 6 }} />}
            error={<Typography sx={{ color: '#fff', mt: 6 }}>{t('invoices:pdfViewer.loadError')}</Typography>}
          >
            <Page
              pageNumber={page}
              width={pageWidth}
              renderTextLayer={false}
              renderAnnotationLayer={false}
              loading={<CircularProgress sx={{ color: '#fff', mt: 6 }} />}
            />
          </Document>
        )}
      </Box>

      {/* Navigation pages (si plusieurs) */}
      {numPages > 1 && (
        <Box sx={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2,
          py: 1, bgcolor: 'rgba(0,0,0,0.35)', color: '#fff',
          position: 'sticky', bottom: 0,
        }}>
          <IconButton disabled={page <= 1} onClick={() => setPage((p) => p - 1)}
            sx={{ color: '#fff' }}><NavigateBefore /></IconButton>
          <Typography sx={{ fontSize: '0.9rem' }}>{page} / {numPages}</Typography>
          <IconButton disabled={page >= numPages} onClick={() => setPage((p) => p + 1)}
            sx={{ color: '#fff' }}><NavigateNext /></IconButton>
        </Box>
      )}

      {/* Boutons bas (mobile-friendly) */}
      <Box sx={{ display: 'flex', gap: 1.5, p: 1.5, bgcolor: 'rgba(0,0,0,0.25)' }}>
        <Button fullWidth startIcon={<Download />} onClick={handleDownload} disabled={busy}
          variant="contained" sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 700 }}>
          {t('invoices:pdfViewer.download')}
        </Button>
        <Button fullWidth startIcon={<ShareIcon />} onClick={handleShare} disabled={busy}
          variant="outlined" sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 700,
          color: '#fff', borderColor: 'rgba(255,255,255,0.4)' }}>
          {t('invoices:pdfViewer.share')}
        </Button>
      </Box>
    </Dialog>
  );
}
