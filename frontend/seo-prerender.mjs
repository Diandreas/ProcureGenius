// Pages publiques pré-générées pour le référencement (une par page et par langue).
//
// L'app est une SPA : sans ça, Google et les aperçus de partage (WhatsApp,
// Facebook, LinkedIn…) ne voient que le index.html générique, en français.
// Après le build, on écrit build/<chemin>/index.html avec le bon <html lang>,
// titre, description, Open Graph, canonical, hreflang et données structurées.
// nginx (try_files $uri $uri/ /index.html) sert ces fichiers tels quels ;
// l'app React prend ensuite le relais normalement.
import fs from 'node:fs';
import path from 'node:path';

// Charge un module ESM sans import (site.js, blogPosts.js) quel que soit Node :
// Node 18 traiterait ces .js comme CommonJS (pas de "type": "module" dans package.json).
const importerModule = (fichier) => import(`data:text/javascript;charset=utf-8,${encodeURIComponent(fs.readFileSync(fichier, 'utf-8'))}`);

const ici = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

const echapper = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function lireSeo(langue) {
  return JSON.parse(fs.readFileSync(path.join(ici, 'src', 'locales', langue, 'seo.json'), 'utf-8'));
}

// Retire du <head> tout ce que l'on régénère
function nettoyerHead(html) {
  return html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\s+name="description"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="og:[^"]*"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="twitter:[^"]*"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="(canonical|alternate)"[^>]*>\s*/gi, '')
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/gi, '')
    .replace(/<!-- Open Graph[^>]*-->\s*/gi, '')
    .replace(/<!-- Twitter -->\s*/gi, '');
}

function blocHead({ langue, titre, description, url, image, imageAlt, alternates, ogLocale, autresLocales, type, jsonLd, siteName }) {
  const l = [];
  l.push(`<title>${echapper(titre)}</title>`);
  l.push(`<meta name="description" content="${echapper(description)}" />`);
  l.push(`<link rel="canonical" href="${url}" />`);
  for (const a of alternates) l.push(`<link rel="alternate" hreflang="${a.hreflang}" href="${a.href}" />`);
  l.push(`<meta property="og:type" content="${type}" />`);
  l.push(`<meta property="og:site_name" content="${echapper(siteName)}" />`);
  l.push(`<meta property="og:url" content="${url}" />`);
  l.push(`<meta property="og:title" content="${echapper(titre)}" />`);
  l.push(`<meta property="og:description" content="${echapper(description)}" />`);
  l.push(`<meta property="og:image" content="${image}" />`);
  l.push(`<meta property="og:image:secure_url" content="${image}" />`);
  if (image.endsWith('.png')) l.push('<meta property="og:image:type" content="image/png" />');
  l.push('<meta property="og:image:width" content="1200" />');
  l.push('<meta property="og:image:height" content="630" />');
  l.push(`<meta property="og:image:alt" content="${echapper(imageAlt)}" />`);
  l.push(`<meta property="og:locale" content="${ogLocale}" />`);
  for (const o of autresLocales) l.push(`<meta property="og:locale:alternate" content="${o}" />`);
  l.push('<meta name="twitter:card" content="summary_large_image" />');
  l.push(`<meta name="twitter:title" content="${echapper(titre)}" />`);
  l.push(`<meta name="twitter:description" content="${echapper(description)}" />`);
  l.push(`<meta name="twitter:image" content="${image}" />`);
  l.push(`<meta name="twitter:image:alt" content="${echapper(imageAlt)}" />`);
  for (const j of jsonLd) l.push(`<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`);
  return `  ${l.join('\n  ')}\n`;
}

function construirePage(gabarit, meta) {
  const propre = nettoyerHead(gabarit).replace(/<html lang="[^"]*"/i, `<html lang="${meta.langue}"`);
  let page = propre.replace('</head>', `${blocHead(meta)}</head>`);
  // Contenu lisible sans JavaScript (moteurs de recherche, connexions lentes).
  // React (createRoot) le remplace par l'application dès qu'elle démarre.
  if (meta.corpsHtml) page = page.replace('<div id="root"></div>', `<div id="root">${meta.corpsHtml}</div>`);
  return page;
}

const LIBELLES = {
  fr: { sources: 'Sources', blog: 'Blog Procura', faq: 'Questions fréquentes', lire: 'À lire aussi', titreListe: 'Blog Procura : facturation, comptabilité et gestion', prefixe: '' },
  en: { sources: 'Sources', blog: 'Procura blog', faq: 'Frequently asked questions', lire: 'Read next', titreListe: 'Procura blog: invoicing, bookkeeping and small business tips', prefixe: '/en' },
  de: { sources: 'Quellen', blog: 'Procura-Blog', faq: 'Häufig gestellte Fragen', lire: 'Weiterlesen', titreListe: 'Procura-Blog: Rechnungen, Buchhaltung und Tipps für kleine Unternehmen', prefixe: '/de' },
};
const CLES_CATEGORIES = {
  'Gestion': 'management', 'Image de marque': 'branding', 'Intelligence artificielle': 'ai', 'Trésorerie': 'cashFlow',
  'Stock': 'stock', 'Comptabilité': 'accounting', 'Productivité': 'productivity', 'Facturation': 'invoicing',
};
const langueDe = (a) => a.lang || 'fr';
const cheminDe = (a) => `${LIBELLES[langueDe(a)].prefixe}/blog/${a.slug}`;
function libelleCategorie(cat, langue) {
  try {
    const pub = JSON.parse(fs.readFileSync(path.join(ici, 'src', 'locales', langue, 'public.json'), 'utf-8'));
    return pub.blog.categories[CLES_CATEGORIES[cat]] || cat;
  } catch { return cat; }
}

let SOURCES_ARTICLES = {};
const STYLE_STATIQUE = "max-width:760px;margin:0 auto;padding:32px 20px;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;line-height:1.7;color:#0f172a";

// Article du blog en HTML simple (même contenu que BlogPost.jsx)
function htmlArticle(article, autres) {
  const L = LIBELLES[langueDe(article)];
  const blocs = (article.body || []).map((b) => {
    switch (b.type) {
      case 'h2': return `<h2>${echapper(b.text)}</h2>`;
      case 'p': return `<p>${echapper(b.text)}</p>`;
      case 'list': return `<ul>${(b.items || []).map((it) => `<li>${echapper(it)}</li>`).join('')}</ul>`;
      case 'quote': return `<blockquote><p>${echapper(b.text)}</p></blockquote>`;
      case 'image': return `<figure><img src="${echapper(b.src)}" alt="${echapper(b.alt)}" loading="lazy" style="max-width:100%;height:auto">${b.caption ? `<figcaption>${echapper(b.caption)}</figcaption>` : ''}</figure>`;
      case 'cta': return `<p><a href="${echapper(b.href)}">${echapper(b.text)}</a></p>`;
      default: return '';
    }
  }).join('');
  const faq = (article.faq || []).length
    ? `<section><h2>${L.faq}</h2>${article.faq.map((f) => `<h3>${echapper(f.q)}</h3><p>${echapper(f.a)}</p>`).join('')}</section>`
    : '';
  const srcs = (article.sources || (SOURCES_ARTICLES || {})[article.slug] || []);
  const sources = srcs.length
    ? `<section><h2>${L.sources}</h2><ul>${srcs.map((x) => `<li><a href="${echapper(x.url)}" rel="noopener noreferrer">${echapper(x.label)}</a></li>`).join('')}</ul></section>`
    : '';
  const liens = autres.length
    ? `<nav><h2>${L.lire}</h2><ul>${autres.map((a) => `<li><a href="${cheminDe(a)}">${echapper(a.title)}</a></li>`).join('')}</ul></nav>`
    : '';
  return `<main style="${STYLE_STATIQUE}"><article><p><a href="${L.prefixe}/blog">${L.blog}</a> · ${echapper(libelleCategorie(article.category, langueDe(article)))}</p>`
    + `<h1>${echapper(article.title)}</h1><p><strong>${echapper(article.excerpt)}</strong></p>`
    + `<p><time datetime="${echapper(article.date)}">${echapper(article.date)}</time> · ${echapper(article.readingTime || '')}</p>`
    + `${blocs}${sources}${faq}</article>${liens}</main>`;
}

// Page Blog : la liste des articles en HTML simple
function htmlListeBlog(articles, langue = 'fr') {
  return `<main style="${STYLE_STATIQUE}"><h1>${LIBELLES[langue].titreListe}</h1><ul>`
    + articles.map((a) => `<li><h2><a href="${cheminDe(a)}">${echapper(a.title)}</a></h2><p>${echapper(a.excerpt)}</p></li>`).join('')
    + '</ul></main>';
}

function ecrire(dossierBuild, chemin, html) {
  const dossier = path.join(dossierBuild, ...chemin.split('/').filter(Boolean));
  fs.mkdirSync(dossier, { recursive: true });
  fs.writeFileSync(path.join(dossier, 'index.html'), html);
}

/** Plugin Vite : pages pré-générées + sitemap.xml multilingue. */
export default function seoPrerender() {
  let dossierBuild = 'build';
  return {
    name: 'procura-seo-prerender',
    apply: 'build',
    configResolved(config) { dossierBuild = path.resolve(config.root, config.build.outDir); },
    async closeBundle() {
      const site = await importerModule(path.join(ici, 'src', 'seo', 'site.js'));
      const { BLOG_POSTS, SOURCES_ARTICLES: SRC } = await importerModule(path.join(ici, 'src', 'data', 'blogPosts.js'));
      SOURCES_ARTICLES = SRC || {};
      const { SITE, LANGUES_SEO, OG_LOCALE, PAGES_MULTILINGUES, PAGES_FR, cheminLangue, imagePartage } = site;
      const gabaritPath = path.join(dossierBuild, 'index.html');
      const gabarit = fs.readFileSync(gabaritPath, 'utf-8');
      const seo = Object.fromEntries(LANGUES_SEO.map((l) => [l, lireSeo(l)]));
      const aujourdhui = new Date().toISOString().slice(0, 10);
      const urlsSitemap = [];

      const donneesStructurees = (langue) => {
        const s = seo[langue];
        return [
          {
            '@context': 'https://schema.org',
            '@type': 'SoftwareApplication',
            name: 'Procura',
            url: `${SITE}${cheminLangue('/landing', langue)}`,
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'Web, Android',
            inLanguage: langue,
            description: s.pages.home.description,
            image: imagePartage(langue),
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'XAF', description: s.pages.pricing.title },
          },
          {
            '@context': 'https://schema.org',
            '@type': 'Organization',
            name: 'Procura',
            url: SITE,
            logo: `${SITE}/main.png`,
          },
        ];
      };

      // 1. Pages disponibles dans toutes les langues
      for (const page of PAGES_MULTILINGUES) {
        const alternates = LANGUES_SEO.map((l) => ({ hreflang: l, href: `${SITE}${cheminLangue(page.chemin, l)}` }));
        alternates.push({ hreflang: 'x-default', href: `${SITE}${page.chemin}` });
        for (const langue of LANGUES_SEO) {
          const s = seo[langue];
          const chemin = cheminLangue(page.chemin, langue);
          const meta = {
            langue,
            siteName: s.siteName,
            titre: s.pages[page.cle].title,
            description: s.pages[page.cle].description,
            url: `${SITE}${chemin}`,
            image: imagePartage(langue),
            imageAlt: s.imageAlt,
            alternates,
            ogLocale: OG_LOCALE[langue],
            autresLocales: LANGUES_SEO.filter((l) => l !== langue).map((l) => OG_LOCALE[l]),
            type: 'website',
            jsonLd: ['home', 'pricing'].includes(page.cle) ? donneesStructurees(langue) : [],
            corpsHtml: page.cle === 'blog' ? htmlListeBlog(BLOG_POSTS.filter((a) => langueDe(a) === langue), langue) : '',
          };
          ecrire(dossierBuild, chemin, construirePage(gabarit, meta));
          urlsSitemap.push({ loc: `${SITE}${chemin}`, alternates, priorite: page.cle === 'home' ? '1.0' : '0.8', freq: 'weekly' });
        }
      }

      // 2. Blog (en français) : liste et articles, chacun avec son image
      const fr = seo.fr;
      for (const page of PAGES_FR) {
        const url = `${SITE}${page.chemin}`;
        ecrire(dossierBuild, page.chemin, construirePage(gabarit, {
          langue: 'fr', siteName: fr.siteName, titre: fr.pages[page.cle].title, description: fr.pages[page.cle].description,
          url, image: imagePartage('fr'), imageAlt: fr.imageAlt, alternates: [], ogLocale: OG_LOCALE.fr,
          autresLocales: [], type: 'website', jsonLd: [],
          corpsHtml: page.chemin === '/blog' ? htmlListeBlog(BLOG_POSTS) : '',
        }));
        urlsSitemap.push({ loc: url, alternates: [], priorite: '0.8', freq: 'weekly' });
      }
      for (const article of BLOG_POSTS) {
        const langueA = langueDe(article);
        const chemin = cheminDe(article);
        const url = `${SITE}${chemin}`;
        const image = article.cover ? `${SITE}${article.cover}` : imagePartage(langueA);
        const groupe = article.group || article.slug;
        const versions = BLOG_POSTS.filter((a) => (a.group || a.slug) === groupe);
        const alternatesA = versions.length > 1 ? [
          ...versions.map((v) => ({ hreflang: langueDe(v), href: `${SITE}${cheminDe(v)}` })),
          { hreflang: 'x-default', href: `${SITE}${cheminDe(versions.find((v) => langueDe(v) === 'fr') || article)}` },
        ] : [];
        ecrire(dossierBuild, chemin, construirePage(gabarit, {
          langue: langueA, siteName: (seo[langueA] || fr).siteName, titre: `${article.title} | Procura`, description: article.excerpt,
          url, image, imageAlt: article.title, alternates: alternatesA, ogLocale: OG_LOCALE[langueA] || OG_LOCALE.fr,
          autresLocales: versions.filter((v) => v !== article).map((v) => OG_LOCALE[langueDe(v)]),
          type: 'article',
          jsonLd: [{
            '@context': 'https://schema.org', '@type': 'BlogPosting', headline: article.title,
            description: article.excerpt, image, datePublished: article.date, dateModified: article.date, inLanguage: langueA,
            mainEntityOfPage: url, author: { '@type': 'Organization', name: 'Procura' },
            citation: (article.sources || SOURCES_ARTICLES[article.slug] || []).map((x) => x.url),
            publisher: { '@type': 'Organization', name: 'Procura', logo: { '@type': 'ImageObject', url: `${SITE}/main.png` } },
          }, ...((article.faq || []).length ? [{
            '@context': 'https://schema.org', '@type': 'FAQPage',
            mainEntity: article.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
          }] : [])],
          corpsHtml: htmlArticle(article, BLOG_POSTS.filter((a) => a.slug !== article.slug && langueDe(a) === langueA).slice(0, 6)),
        }));
        urlsSitemap.push({ loc: url, alternates: alternatesA, priorite: '0.7', freq: 'monthly', modif: article.date });
      }

      // 3. Gabarit général (app, routes non listées) : balises de l'accueil français
      const accueil = PAGES_MULTILINGUES.find((p) => p.cle === 'home');
      fs.writeFileSync(gabaritPath, construirePage(gabarit, {
        langue: 'fr', siteName: fr.siteName, titre: fr.pages.home.title, description: fr.pages.home.description,
        url: `${SITE}${accueil.chemin}`, image: imagePartage('fr'), imageAlt: fr.imageAlt,
        alternates: [], ogLocale: OG_LOCALE.fr, autresLocales: [], type: 'website', jsonLd: [],
      }));

      // 4. Sitemap multilingue
      const xml = ['<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'];
      for (const u of urlsSitemap) {
        xml.push('  <url>', `    <loc>${u.loc}</loc>`, `    <lastmod>${u.modif || aujourdhui}</lastmod>`,
          `    <changefreq>${u.freq}</changefreq>`, `    <priority>${u.priorite}</priority>`);
        for (const a of u.alternates) xml.push(`    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${a.href}" />`);
        xml.push('  </url>');
      }
      xml.push('</urlset>', '');
      fs.writeFileSync(path.join(dossierBuild, 'sitemap.xml'), xml.join('\n'));
      console.log(`[seo] ${urlsSitemap.length} pages pré-générées (${LANGUES_SEO.join(', ')}) + sitemap.xml`);
    },
  };
}
