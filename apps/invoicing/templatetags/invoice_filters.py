from django import template

register = template.Library()


@register.filter
def mul(value, arg):
    """Multiplie deux valeurs"""
    try:
        return float(value) * float(arg)
    except (ValueError, TypeError):
        return 0


@register.filter
def div(value, arg):
    """Divise deux valeurs"""
    try:
        return float(value) / float(arg) if float(arg) != 0 else 0
    except (ValueError, TypeError, ZeroDivisionError):
        return 0


# ── Montants dans les PDF : symbole, separateurs et decimales selon la devise
#    et la langue active (« 1 234,56 € », « €1,234.56 », « 15 000 FCFA »).

CURRENCY_SYMBOLS = {
    'EUR': '€', 'USD': '$', 'CAD': '$', 'GBP': '£', 'CHF': 'CHF',
    'XAF': 'FCFA', 'XOF': 'FCFA', 'MAD': 'DH', 'TND': 'DT', 'NGN': '₦',
    'GHS': 'GH₵', 'KES': 'KSh', 'ZAR': 'R', 'CDF': 'FC', 'GNF': 'FG',
}
# Devises sans centimes en usage courant
ZERO_DECIMALS = {'XAF', 'XOF', 'GNF', 'JPY', 'KRW', 'CDF'}
# Symbole avant le montant (convention de la devise)
SYMBOL_BEFORE = {'USD', 'GBP', 'NGN', 'GHS', 'KES', 'ZAR'}


def _lang():
    from django.utils import translation
    return (translation.get_language() or 'fr')[:2].lower()


@register.filter
def currency_symbol(code):
    code = (str(code or '') or 'EUR').upper()
    return CURRENCY_SYMBOLS.get(code, code)


@register.filter
def money(value, code=None):
    """Formate un montant pour un document imprime."""
    from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
    code = (str(code or '') or 'EUR').upper()
    try:
        amount = Decimal(str(value if value not in (None, '') else 0))
    except (InvalidOperation, ValueError, TypeError):
        return value
    decimals = 0 if code in ZERO_DECIMALS else 2
    q = Decimal(1) if decimals == 0 else Decimal('0.01')
    amount = amount.quantize(q, rounding=ROUND_HALF_UP)
    negative = amount < 0
    raw = f'{abs(amount):,.{decimals}f}'  # 1,234.56
    lang = _lang()
    if lang == 'en':
        number = raw
    elif lang == 'de':
        number = raw.replace(',', '§').replace('.', ',').replace('§', '.')
    else:  # fr et autres : espace fine insecable + virgule
        number = raw.replace(',', ' ').replace('.', ',')
    symbol = currency_symbol(code)
    if lang == 'en' and code in ('EUR', 'CAD') or code in SYMBOL_BEFORE:
        text = f'{symbol}{number}' if len(symbol) == 1 else f'{symbol} {number}'
    else:
        text = f'{number} {symbol}'
    return f'−{text}' if negative else text


# ── Nombres et pourcentages dans les rapports PDF (separateurs selon la langue)

def _format_number(value, decimals=0):
    from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
    try:
        decimals = max(int(decimals), 0)
    except (ValueError, TypeError):
        decimals = 0
    try:
        amount = Decimal(str(value if value not in (None, '') else 0))
    except (InvalidOperation, ValueError, TypeError):
        return None
    q = Decimal(1) if decimals == 0 else Decimal(1).scaleb(-decimals)
    amount = amount.quantize(q, rounding=ROUND_HALF_UP)
    negative = amount < 0
    raw = f'{abs(amount):,.{decimals}f}'
    lang = _lang()
    if lang == 'en':
        number = raw
    elif lang == 'de':
        number = raw.replace(',', '§').replace('.', ',').replace('§', '.')
    else:
        number = raw.replace(',', ' ').replace('.', ',')
    return f'−{number}' if negative else number


@register.filter
def num(value, decimals=0):
    """Nombre avec separateur de milliers : « 1 234 », « 1 234,5 »."""
    text = _format_number(value, decimals)
    return value if text is None else text


@register.filter
def pct(value, decimals=1):
    """Pourcentage : « 20,0 % » (fr), « 20.0% » (en)."""
    text = _format_number(value, decimals)
    if text is None:
        return value
    return f'{text}%' if _lang() == 'en' else f'{text} %'


@register.filter
def logo_layout(data_uri):
    """'stack' (logo au-dessus du nom) pour un logo large, 'side' (à côté) sinon.

    Lit les dimensions de l'image encodée en data URI ; en cas de doute -> 'side'.
    """
    try:
        import base64
        import io
        from PIL import Image
        if not data_uri or ';base64,' not in str(data_uri):
            return 'side'
        raw = base64.b64decode(str(data_uri).split(';base64,', 1)[1])
        with Image.open(io.BytesIO(raw)) as img:
            w, h = img.size
        return 'stack' if h and w / h > 1.8 else 'side'
    except Exception:
        return 'side'


# ── Montant en toutes lettres (mention « Arrêtée la présente facture à la somme de … »)

_FR_UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix',
             'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize']
_FR_TENS = {20: 'vingt', 30: 'trente', 40: 'quarante', 50: 'cinquante', 60: 'soixante'}
_EN_UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
             'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
_EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
_CURRENCY_WORDS = {
    'fr': {'XAF': ('franc CFA', 'francs CFA'), 'XOF': ('franc CFA', 'francs CFA'), 'EUR': ('euro', 'euros'),
           'USD': ('dollar', 'dollars'), 'CAD': ('dollar canadien', 'dollars canadiens'), 'GBP': ('livre sterling', 'livres sterling'),
           'GNF': ('franc guinéen', 'francs guinéens'), 'CDF': ('franc congolais', 'francs congolais'), 'NGN': ('naira', 'nairas')},
    'en': {'XAF': ('CFA franc', 'CFA francs'), 'XOF': ('CFA franc', 'CFA francs'), 'EUR': ('euro', 'euros'),
           'USD': ('dollar', 'dollars'), 'CAD': ('Canadian dollar', 'Canadian dollars'), 'GBP': ('pound sterling', 'pounds sterling'),
           'GNF': ('Guinean franc', 'Guinean francs'), 'CDF': ('Congolese franc', 'Congolese francs'), 'NGN': ('naira', 'naira')},
}


def _fr_below_100(n, final=True):
    if n <= 16:
        return _FR_UNITS[n]
    if n < 20:
        return 'dix-' + _FR_UNITS[n - 10]
    if n < 70:
        t, u = divmod(n, 10)
        base = _FR_TENS[t * 10]
        if u == 0:
            return base
        return base + (' et un' if u == 1 else '-' + _FR_UNITS[u])
    if n < 80:
        u = n - 60
        return 'soixante' + (' et ' if u == 11 else '-') + _fr_below_100(u)
    u = n - 80
    if u == 0:
        return 'quatre-vingts' if final else 'quatre-vingt'
    return 'quatre-vingt-' + _fr_below_100(u)


def _fr_below_1000(n, final=True):
    h, r = divmod(n, 100)
    if h == 0:
        return _fr_below_100(r, final)
    head = 'cent' if h == 1 else _FR_UNITS[h] + ' cent'
    if r == 0:
        return head + ('s' if h > 1 and final else '')
    return head + ' ' + _fr_below_100(r, final)


def _fr_words(n):
    if n == 0:
        return 'zéro'
    parts = []
    for value, sing, plur in ((10 ** 9, 'milliard', 'milliards'), (10 ** 6, 'million', 'millions')):
        q, n = divmod(n, value)
        if q:
            parts.append(_fr_words(q) + ' ' + (sing if q == 1 else plur))
    q, n = divmod(n, 1000)
    if q:
        parts.append('mille' if q == 1 else _fr_below_1000(q, final=False) + ' mille')
    if n:
        parts.append(_fr_below_1000(n))
    return ' '.join(parts)


def _en_below_1000(n):
    h, r = divmod(n, 100)
    words = []
    if h:
        words.append(_EN_UNITS[h] + ' hundred')
    if r:
        if r < 20:
            words.append(_EN_UNITS[r])
        else:
            t, u = divmod(r, 10)
            words.append(_EN_TENS[t] + ('-' + _EN_UNITS[u] if u else ''))
    return ' '.join(words)


def _en_words(n):
    if n == 0:
        return 'zero'
    parts = []
    for value, name in ((10 ** 9, 'billion'), (10 ** 6, 'million'), (1000, 'thousand')):
        q, n = divmod(n, value)
        if q:
            parts.append(_en_below_1000(q) + ' ' + name)
    if n:
        parts.append(_en_below_1000(n))
    return ' '.join(parts)


@register.filter
def amount_in_words(value, code=None):
    """Montant en toutes lettres selon la langue active : « cent sept mille trois cent vingt-cinq francs CFA »."""
    from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
    code = (str(code or '') or 'EUR').upper()
    try:
        amount = abs(Decimal(str(value if value not in (None, '') else 0)))
    except (InvalidOperation, ValueError, TypeError):
        return ''
    lang = 'en' if _lang() == 'en' else 'fr'
    decimals = 0 if code in ZERO_DECIMALS else 2
    amount = amount.quantize(Decimal(1) if decimals == 0 else Decimal('0.01'), rounding=ROUND_HALF_UP)
    whole = int(amount)
    cents = int((amount - whole) * 100) if decimals else 0
    words = _en_words if lang == 'en' else _fr_words
    sing, plur = _CURRENCY_WORDS[lang].get(code, (code, code))
    unit = sing if whole <= 1 else plur
    if lang == 'fr' and whole >= 10 ** 6 and whole % 10 ** 6 == 0:
        unit = 'de ' + unit  # « un million de francs CFA »
    text = f'{words(whole)} {unit}'
    if cents:
        sub = ('cent', 'cents') if lang == 'en' else ('centime', 'centimes')
        text += f' {"and" if lang == "en" else "et"} {words(cents)} {sub[0] if cents == 1 else sub[1]}'
    return text[0].upper() + text[1:]
