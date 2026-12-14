import React from 'react';

/**
 * Écran de démarrage : silhouette de l'application (barre latérale, en-tête, cartes)
 * affichée pendant le chargement initial (paramètres, profil), au lieu d'un écran blanc.
 * Même dessin que le squelette statique de index.html. Styles en ligne : aucun thème
 * n'est encore disponible à ce stade.
 */
const bar = (w, h = 10, extra = {}) => ({ width: w, height: h, borderRadius: 4, background: '#e2e8f0', ...extra });

export default function BootShell() {
  const isPublic = typeof window !== 'undefined' && /^\/(login|register|pricing)/.test(window.location.pathname);
  if (isPublic) return <div style={{ minHeight: '100vh', background: '#f8fafc' }} />;
  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#f8fafc', fontFamily: 'Inter, system-ui, sans-serif' }} aria-busy="true" aria-label="Chargement de Procura Santé">
      <div className="boot-sidebar" style={{ width: 260, flexShrink: 0, background: '#fff', borderRight: '1px solid #e2e8f0', padding: '14px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
          <div style={{ width: 32, height: 32, borderRadius: 6, background: '#d2e8fe', border: '1px solid rgba(6,52,114,.18)', overflow: 'hidden' }}>
            <img src="/mascote/procura_avatar.png" alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <div style={{ fontWeight: 600, fontSize: 15, color: '#0f172a' }}>Procura <span style={{ color: '#2563eb' }}>Santé</span></div>
        </div>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '0 0 18px 4px' }}>
            <div style={bar(20, 20, { borderRadius: 6 })} />
            <div style={bar(90 + ((i * 37) % 60))} />
          </div>
        ))}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ height: 64, background: '#fff', borderBottom: '1px solid #e2e8f0' }} />
        <div style={{ padding: 24 }}>
          <div style={bar(220, 16, { marginBottom: 20 })} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 16 }}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} style={{ height: 96, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 6 }} />
            ))}
          </div>
        </div>
      </div>
      <style>{'@media (max-width: 899px) { .boot-sidebar { display: none; } }'}</style>
    </div>
  );
}
