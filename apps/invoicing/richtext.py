"""Texte enrichi des factures (description saisie avec l'éditeur) et appellation des devis.

- sanitize_html : ne garde que les balises de mise en forme sûres (gras, listes, titres...).
  Un ancien texte brut est converti (retours à la ligne -> <br>).
- html_to_text : version texte (emails texte, assistant IA...).
- quote_wording : « Devis » ou « Facture proforma » selon le réglage de l'organisation.
"""
import html
import re
from html.parser import HTMLParser

ALLOWED_TAGS = {'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'span', 'a'}
VOID_TAGS = {'br'}
_TAG_RE = re.compile(r'<\s*/?\s*[a-zA-Z][^>]*>')


def looks_like_html(text):
    return bool(text) and bool(_TAG_RE.search(text))


class _Sanitizer(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []
        self.stack = []
        self.skip = 0  # contenu de <script>/<style> ignoré

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style', 'iframe', 'object'):
            self.skip += 1
            return
        if self.skip or tag not in ALLOWED_TAGS:
            return
        extra = ''
        if tag == 'a':
            href = dict(attrs).get('href') or ''
            if re.match(r'^(https?:|mailto:|tel:)', href.strip(), re.I):
                extra = f' href="{html.escape(href.strip(), quote=True)}"'
        if tag == 'li':
            # Quill 2 : <ol><li data-list="bullet"> pour les puces
            pass
        self.out.append(f'<{tag}{extra}>')
        if tag not in VOID_TAGS:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        if tag in VOID_TAGS and not self.skip:
            self.out.append('<br>')

    def handle_endtag(self, tag):
        if tag in ('script', 'style', 'iframe', 'object'):
            self.skip = max(0, self.skip - 1)
            return
        if self.skip or tag not in ALLOWED_TAGS or tag in VOID_TAGS:
            return
        if tag in self.stack:
            while self.stack:
                t = self.stack.pop()
                self.out.append(f'</{t}>')
                if t == tag:
                    break

    def handle_data(self, data):
        if not self.skip:
            self.out.append(html.escape(data, quote=False))

    def result(self):
        while self.stack:
            self.out.append(f'</{self.stack.pop()}>')
        return ''.join(self.out)


def sanitize_html(text):
    """HTML sûr pour l'affichage (PDF, emails, application)."""
    if not text:
        return ''
    if not looks_like_html(text):
        return html.escape(text).replace('\r\n', '\n').replace('\n', '<br>')
    p = _Sanitizer()
    p.feed(text)
    p.close()
    cleaned = p.result()
    # Paragraphe vide de l'éditeur (<p><br></p>) seul = description vide
    if re.fullmatch(r'(\s|<p>|</p>|<br>)*', cleaned):
        return ''
    return cleaned


def html_to_text(text):
    """Version texte brut (emails texte, recherche, IA)."""
    if not text:
        return ''
    if not looks_like_html(text):
        return text
    t = re.sub(r'(?i)<br\s*/?>', '\n', text)
    t = re.sub(r'(?i)<li[^>]*>', '• ', t)
    t = re.sub(r'(?i)</(p|li|h[1-6]|blockquote)>', '\n', t)
    t = _TAG_RE.sub('', t)
    t = html.unescape(t)
    return re.sub(r'\n{3,}', '\n\n', t).strip()


QUOTE_LABELS = {
    'devis': {'fr': ('DEVIS', 'Devis', 'Ce devis est valable jusqu\'à la date indiquée ci-dessus.', 'Devis pour'),
              'en': ('QUOTE', 'Quote', 'This quote is valid until the date indicated above.', 'Quote for')},
    'proforma': {'fr': ('FACTURE PROFORMA', 'Facture proforma', 'Cette facture proforma est valable jusqu\'à la date indiquée ci-dessus.', 'Proforma pour'),
                 'en': ('PRO FORMA INVOICE', 'Pro forma invoice', 'This pro forma invoice is valid until the date indicated above.', 'Pro forma for')},
}


def get_quote_label(organization):
    try:
        from apps.core.models import OrganizationSettings
        v = OrganizationSettings.objects.filter(organization=organization).values_list('quote_label', flat=True).first()
        return v if v in QUOTE_LABELS else 'devis'
    except Exception:
        return 'devis'


def quote_wording(organization, language='fr'):
    """Contexte des modèles PDF pour un devis."""
    key = get_quote_label(organization)
    lang = 'en' if (language or '').startswith('en') else 'fr'
    title, word, validity, quote_for = QUOTE_LABELS[key][lang]
    return {'quote_label': key, 'quote_title': title, 'quote_word': word,
            'quote_validity': validity, 'quote_for': quote_for}
