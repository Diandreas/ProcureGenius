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
