// Visionneuse PDF unique de l'app : n'importe quel ecran l'ouvre avec
// openPdfViewer(blob, filename, title) (services/pdfPrint.js), sans popup.
// Le lecteur (pdf.js, lourd) n'est charge qu'a la premiere ouverture.
import React, { Suspense, useEffect, useState } from 'react';

const PdfViewerDialog = React.lazy(() => import('./PdfViewerDialog'));

export default function GlobalPdfViewer() {
  const [doc, setDoc] = useState(null);
  const [used, setUsed] = useState(false);
  useEffect(() => {
    const onOpen = (e) => { setUsed(true); setDoc(e.detail); };
    window.addEventListener('procura-open-pdf', onOpen);
    return () => window.removeEventListener('procura-open-pdf', onOpen);
  }, []);
  if (!used) return null;
  return (
    <Suspense fallback={null}>
      <PdfViewerDialog
        open={Boolean(doc)}
        blob={doc?.blob || null}
        filename={doc?.filename || 'document.pdf'}
        title={doc?.title}
        onClose={() => setDoc(null)}
      />
    </Suspense>
  );
}
