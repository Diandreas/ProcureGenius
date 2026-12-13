"""Envoi d'une facture par WhatsApp (lien « Cliquer pour discuter », sans API ni automatisation).

- GET /api/v1/invoices/<id>/whatsapp-link/  (connecté) : numéro WhatsApp du client, message prêt et
  lien public signé vers le PDF.
- GET /api/v1/public/invoice-pdf/<jeton>/  (sans connexion) : le PDF de la facture. Le jeton est signé
  (impossible à deviner ou à modifier) et expire au bout de PUBLIC_LINK_DAYS jours.
"""
import re

from django.core import signing
from django.http import HttpResponse, Http404
from rest_framework.decorators import api_view, permission_classes, authentication_classes
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response

SALT = 'procura.invoice-pdf-public'
PUBLIC_LINK_DAYS = 90

# Indicatif téléphonique selon le pays de l'organisation (numéros saisis sans indicatif)
INDICATIFS = {
    'CM': '237', 'CI': '225', 'SN': '221', 'GA': '241', 'CG': '242', 'CD': '243', 'BJ': '229', 'TG': '228',
    'BF': '226', 'ML': '223', 'NE': '227', 'TD': '235', 'GN': '224', 'CF': '236', 'GQ': '240', 'MA': '212',
    'TN': '216', 'DZ': '213', 'FR': '33', 'BE': '32', 'CH': '41', 'DE': '49', 'CA': '1', 'US': '1', 'GB': '44',
}


def _org(user):
    return getattr(user, 'organization', None)


def _org_settings(org):
    try:
        from apps.core.models import OrganizationSettings
        return OrganizationSettings.objects.filter(organization=org).first()
    except Exception:
        return None


def whatsapp_number(raw, country=''):
    """« 690 81 05 71 » + CM -> « 237690810571 » ; « +237 6 90… » -> « 237690… » ; vide si inexploitable."""
    if not raw:
        return ''
    num = re.sub(r'\D', '', str(raw))
    if str(raw).strip().startswith('00'):
        num = num[2:]
    elif num.startswith('00'):
        num = num[2:]
    indicatif = INDICATIFS.get((country or '').upper(), '')
    if indicatif and not num.startswith(indicatif):
        if num.startswith('0') and indicatif not in ('237',):
            num = num[1:]  # 06 12… (France) -> 6 12…
        if len(num) <= 10:
            num = indicatif + num
    return num if len(num) >= 8 else ''


def public_pdf_token(invoice):
    return signing.dumps({'i': str(invoice.pk)}, salt=SALT, compress=True)


def _montant(valeur):
    try:
        v = float(valeur)
        txt = f"{v:,.2f}".replace(',', ' ').replace('.', ',')
        return txt[:-3] if txt.endswith(',00') else txt
    except Exception:
        return str(valeur)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def invoice_whatsapp_link(request, pk):
    from apps.invoicing.models import Invoice
    from apps.invoicing.richtext import get_quote_label
    org = _org(request.user)
    invoice = Invoice.objects.filter(pk=pk, organization=org).select_related('client').first()
    if invoice is None:
        raise Http404
    reglages = _org_settings(org)
    pays = getattr(reglages, 'country', '') or ''
    devise = getattr(reglages, 'default_currency', '') or getattr(reglages, 'currency', '') or ''
    client = invoice.client
    telephone = whatsapp_number(getattr(client, 'phone', '') if client else '', pays)

    url = request.build_absolute_uri(f'/api/v1/public/invoice-pdf/{public_pdf_token(invoice)}/')
    if invoice.status == 'quote':
        doc = 'votre facture proforma' if get_quote_label(org) == 'proforma' else 'votre devis'
    else:
        doc = 'votre facture'
    nom = (getattr(client, 'name', '') or '').strip() if client else ''
    societe = getattr(org, 'name', '') or ''
    message = (
        f"Bonjour{(' ' + nom) if nom else ''},\n\n"
        f"Voici {doc} {invoice.invoice_number} d'un montant de {_montant(invoice.total_amount)} {devise}".rstrip()
        + ".\n"
        f"Vous pouvez la consulter et la télécharger ici : {url}\n\n"
        f"Merci pour votre confiance.\n{societe}"
    ).strip()
    return Response({
        'phone': telephone,
        'has_phone': bool(telephone),
        'message': message,
        'pdf_url': url,
        'expires_in_days': PUBLIC_LINK_DAYS,
    })


@api_view(['GET'])
@authentication_classes([])
@permission_classes([AllowAny])
def public_invoice_pdf(request, token):
    from apps.invoicing.models import Invoice
    from apps.api.services.pdf_generator_weasy import generate_invoice_pdf_weasy
    try:
        data = signing.loads(token, salt=SALT, max_age=PUBLIC_LINK_DAYS * 24 * 3600)
    except signing.BadSignature:
        return HttpResponse("Ce lien n'est plus valide. Demandez un nouveau lien à votre fournisseur.",
                            status=404, content_type='text/plain; charset=utf-8')
    invoice = Invoice.objects.filter(pk=data.get('i')).first()
    if invoice is None or invoice.status == 'cancelled':
        return HttpResponse("Document introuvable.", status=404, content_type='text/plain; charset=utf-8')
    pdf = generate_invoice_pdf_weasy(invoice, None, language='fr').getvalue()
    resp = HttpResponse(pdf, content_type='application/pdf')
    resp['Content-Disposition'] = f'inline; filename="{invoice.invoice_number}.pdf"'
    resp['Cache-Control'] = 'private, no-store'
    resp['X-Robots-Tag'] = 'noindex'
    return resp
