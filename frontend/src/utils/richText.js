// Texte enrichi (description des factures) : détection, conversion et nettoyage.
// Même liste de balises autorisées que le serveur (apps/invoicing/richtext.py).

const ALLOWED = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'SPAN', 'A']);
const DROP_WITH_CONTENT = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED']);

export const isHtml = (text) => typeof text === 'string' && /<\s*\/?\s*[a-zA-Z][^>]*>/.test(text);

const escapeHtml = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Ancien texte brut -> HTML de l'éditeur (un paragraphe par ligne). */
export const textToHtml = (text) => {
  if (!text) return '';
  if (isHtml(text)) return text;
  return String(text).split(/\r?\n/).map((l) => `<p>${l.trim() ? escapeHtml(l) : '<br>'}</p>`).join('');
};

/** HTML -> texte brut (aperçus, listes). */
export const toPlainText = (text) => {
  if (!text) return '';
  if (!isHtml(text)) return String(text);
  const doc = new DOMParser().parseFromString(String(text).replace(/<\/(p|li|h[1-6])>/gi, '</$1>\n').replace(/<br\s*\/?>/gi, '\n'), 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
};

/** Vrai si le contenu de l'éditeur est vide (ex. « <p><br></p> »). */
export const isRichTextEmpty = (text) => toPlainText(text).trim() === '';

/** Nettoie un HTML avant affichage (dangerouslySetInnerHTML). */
export const sanitizeHtml = (text) => {
  if (!text) return '';
  if (!isHtml(text)) return escapeHtml(text).replace(/\r?\n/g, '<br>');
  const doc = new DOMParser().parseFromString(`<div>${text}</div>`, 'text/html');
  const clean = (node) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === 1) {
        if (DROP_WITH_CONTENT.has(child.tagName)) { child.remove(); return; }
        clean(child);
        if (!ALLOWED.has(child.tagName)) {
          child.replaceWith(...child.childNodes);
          return;
        }
        const href = child.tagName === 'A' ? child.getAttribute('href') : null;
        [...child.attributes].forEach((a) => child.removeAttribute(a.name));
        if (href && /^(https?:|mailto:|tel:)/i.test(href.trim())) {
          child.setAttribute('href', href.trim());
          child.setAttribute('target', '_blank');
          child.setAttribute('rel', 'noopener noreferrer');
        }
      } else if (child.nodeType !== 3) {
        child.remove();
      }
    });
  };
  const root = doc.body.firstChild;
  clean(root);
  return root.innerHTML;
};
