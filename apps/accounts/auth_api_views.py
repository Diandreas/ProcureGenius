"""
Authentication API Views
Handles user registration, login, and OAuth integration
"""
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.authtoken.models import Token
from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils.translation import gettext as _
from django.db import transaction

from rest_framework.authtoken.views import ObtainAuthToken

from .models import CustomUser, Organization, UserPreferences
from .throttles import (
    LoginRateThrottle, RegisterRateThrottle,
    PasswordResetRateThrottle, ContactRateThrottle,
)


class ThrottledObtainAuthToken(ObtainAuthToken):
    """`/auth/token/` throttlé (endpoint de login réellement utilisé par le
    front React). Sans cela, le brute-force restait possible via ce chemin même
    si `api_login` était protégé."""
    throttle_classes = [LoginRateThrottle]
from apps.subscriptions.models import Subscription
import requests
import secrets
from django.utils import timezone
from datetime import timedelta


LANGUES_APP = ('fr', 'en', 'de')


def langue_demandee(request):
    """Langue de l'app au moment de l'inscription : champ `language`, sinon en-tête Accept-Language."""
    langue = str(request.data.get('language') or '').lower()[:2] if hasattr(request, 'data') else ''
    if langue not in LANGUES_APP:
        entete = request.META.get('HTTP_ACCEPT_LANGUAGE', '')
        langue = entete.split(',')[0].strip().lower()[:2]
    return langue if langue in LANGUES_APP else 'fr'


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([RegisterRateThrottle])
def api_register(request):
    """
    Register a new user with email/password

    POST /api/accounts/register/

    Body:
        {
            "email": "user@example.com",
            "password": "securepassword",
            "first_name": "John",
            "last_name": "Doe",
            "organization_name": "ACME Corp"
        }
    """
    email = request.data.get('email', '').lower().strip()
    password = request.data.get('password', '')
    first_name = request.data.get('first_name', '').strip()
    last_name = request.data.get('last_name', '').strip()
    organization_name = request.data.get('organization_name', '').strip()

    # Validation
    errors = {}

    if not email:
        errors['email'] = ['Email est requis']
    elif CustomUser.objects.filter(email=email).exists():
        errors['email'] = ['Cet email est déjà utilisé']

    if not password:
        errors['password'] = ['Mot de passe est requis']
    else:
        # Politique de mot de passe Django (longueur, trop courant, trop
        # numérique, similaire aux infos perso) — plus robuste que len>=8.
        try:
            validate_password(password, user=CustomUser(
                email=email, first_name=first_name, last_name=last_name,
            ))
        except DjangoValidationError as exc:
            errors['password'] = list(exc.messages)

    if not first_name:
        errors['first_name'] = ['Prénom est requis']

    if not last_name:
        errors['last_name'] = ['Nom est requis']

    if not organization_name:
        errors['organization_name'] = ['Nom de l\'organisation est requis']

    if errors:
        return Response(errors, status=status.HTTP_400_BAD_REQUEST)

    try:
        with transaction.atomic():
            # Create organization
            organization = Organization.objects.create(
                name=organization_name,
                subscription_type='free',  # Start with free plan
            )

            # Create OrganizationSettings automatically
            try:
                from apps.core.models import OrganizationSettings
                OrganizationSettings.objects.get_or_create(
                    organization=organization,
                    defaults={
                        'company_name': organization_name,  # Utiliser le nom de l'organisation comme fallback
                    }
                )
            except Exception as e:
                # Log error but don't fail user creation
                import logging
                logger = logging.getLogger(__name__)
                logger.error(f"Error creating OrganizationSettings: {e}")

            # Create user
            user = CustomUser.objects.create_user(
                username=email,  # Use email as username
                email=email,
                password=password,
                first_name=first_name,
                last_name=last_name,
                organization=organization,
                role='admin',  # First user is admin
                email_verified=False,  # Will be verified via email
            )

            # Démarrer l'essai gratuit (sans carte) ou retomber sur le plan gratuit
            try:
                Subscription.start_for_new_organization(organization)
            except Exception:
                import logging
                logging.getLogger(__name__).warning(
                    "Could not create initial subscription; organization will still work."
                )

            # UserPreferences and UserPermissions are created automatically by signals
            # DO NOT mark onboarding as completed - user will go through setup wizard
            # Langue de l'app : celle dans laquelle la personne utilisait le site
            UserPreferences.objects.update_or_create(user=user, defaults={'preferred_language': langue_demandee(request)})

            # Tracking conversion : relier les visites anonymes de ce visiteur au compte créé
            try:
                from apps.analytics.tracking import mark_conversion
                mark_conversion(
                    user,
                    anon_id=request.data.get('anon_id'),
                    request=request,
                )
            except Exception:
                pass  # Le tracking ne doit jamais bloquer l'inscription

            # Generate auth token
            token, created = Token.objects.get_or_create(user=user)

            # Envoyer email de bienvenue
            try:
                from apps.core.email_utils import send_welcome_registration_email
                send_welcome_registration_email(user, organization)
                
                # Envoyer aussi l'email de vérification si nécessaire
                from django.contrib.auth.tokens import default_token_generator
                v_token = default_token_generator.make_token(user)
                from apps.core.email_utils import send_verification_email
                send_verification_email(user, v_token)
            except Exception as e:
                import logging
                logging.getLogger(__name__).warning(f"Could not send registration emails: {e}")

            # Créer une notification in-app de bienvenue
            try:
                from apps.ai_assistant.models import AINotification
                AINotification.objects.create(
                    user=user,
                    organization=organization,
                    notification_type='achievement',
                    title=_("Bienvenue sur Procura !"),
                    message=_("Votre espace de travail est prêt. Explorez vos tableaux de bord et commencez à gérer vos achats."),
                    action_label=_("Commencer"),
                    action_url="/dashboard",
                    priority=10
                )
            except Exception as e:
                import logging
                logging.getLogger(__name__).warning(f"Could not create welcome notification: {e}")

            return Response({
                'message': _('Inscription réussie! Bienvenue sur Procura.'),
                'token': token.key,
                'user': {
                    'id': str(user.id),
                    'email': user.email,
                    'first_name': user.first_name,
                    'last_name': user.last_name,
                    'organization': {
                        'id': str(organization.id),
                        'name': organization.name,
                    },
                },
                'token': token.key,
                'email_verification_required': False,
                'requires_onboarding': True,  # Frontend will redirect to /onboarding
            }, status=status.HTTP_201_CREATED)

    except Exception as e:
        return Response(
            {'error': f'Erreur lors de l\'inscription: {str(e)}'},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([LoginRateThrottle])
def api_login(request):
    """
    Login with email/password

    POST /api/accounts/login/

    Body:
        {
            "email": "user@example.com",
            "password": "password"
        }
    """
    email = request.data.get('email', '').lower().strip()
    password = request.data.get('password', '')

    if not email or not password:
        return Response(
            {'error': 'Email et mot de passe requis'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Authenticate (username field is used for email)
    user = authenticate(username=email, password=password)

    if user is None:
        return Response(
            {'error': 'Email ou mot de passe incorrect'},
            status=status.HTTP_401_UNAUTHORIZED
        )

    if not user.is_active:
        return Response(
            {'error': 'Ce compte est désactivé'},
            status=status.HTTP_403_FORBIDDEN
        )

    # Generate or get auth token
    token, _ = Token.objects.get_or_create(user=user)

    # Get user preferences
    preferences = UserPreferences.objects.filter(user=user).first()

    return Response({
        'token': token.key,
        'user': {
            'id': str(user.id),
            'email': user.email,
            'first_name': user.first_name,
            'last_name': user.last_name,
            'role': user.role,
            'email_verified': user.email_verified,
            'has_usable_password': user.has_usable_password(),
            'organization': {
                'id': str(user.organization.id) if user.organization else None,
                'name': user.organization.name if user.organization else None,
            },
            'preferences': {
                'currency': preferences.preferred_currency if preferences else 'EUR',
                'language': preferences.preferred_language if preferences else 'fr',
                'onboarding_completed': preferences.onboarding_completed if preferences else False,
            }
        },
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_logout(request):
    """
    Logout (delete auth token)

    POST /api/accounts/logout/
    """
    try:
        request.user.auth_token.delete()
        return Response({'message': 'Déconnexion réussie'})
    except:
        return Response({'message': 'Déconnexion réussie'})


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([PasswordResetRateThrottle])
def api_verify_email(request):
    """
    Verify email with verification token

    POST /api/accounts/verify-email/

    Body:
        {
            "email": "user@example.com",
            "token": "verification-token-here"
        }
    """
    email = request.data.get('email', '').lower().strip()
    token = request.data.get('token', '')

    if not email or not token:
        return Response({'error': 'Email et token sont requis'}, status=status.HTTP_400_BAD_REQUEST)

    user = CustomUser.objects.filter(email=email).first()
    if not user:
        return Response({'error': 'Utilisateur non trouvé'}, status=status.HTTP_400_BAD_REQUEST)

    if user.email_verified:
        return Response({'message': 'Email déjà vérifié'})

    # Vérifier le token
    from django.contrib.auth.tokens import default_token_generator
    if not default_token_generator.check_token(user, token):
        return Response({'error': 'Token invalide ou expiré'}, status=status.HTTP_400_BAD_REQUEST)

    # Marquer comme vérifié
    user.email_verified = True
    user.save(update_fields=['email_verified'])

    # Créer une notification de succès
    try:
        from apps.ai_assistant.models import AINotification
        AINotification.objects.create(
            user=user,
            notification_type='achievement',
            title=_("Email vérifié !"),
            message=_("Votre adresse email a été vérifiée avec succès. Vous avez maintenant accès à toutes les fonctionnalités."),
            priority=5
        )
    except:
        pass

    return Response({'message': 'Votre adresse email a été vérifiée avec succès.'})



@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([PasswordResetRateThrottle])
def api_forgot_password(request):
    """
    Request password reset

    POST /api/accounts/forgot-password/

    Body:
        {
            "email": "user@example.com"
        }
    """
    email = request.data.get('email', '').lower().strip()
    if not email:
        return Response({'error': 'Email est requis'}, status=status.HTTP_400_BAD_REQUEST)

    user = CustomUser.objects.filter(email=email).first()
    if not user:
        # On ne révèle pas si l'utilisateur existe ou non pour des raisons de sécurité
        return Response({'message': 'Si un compte existe avec cet email, un lien de réinitialisation a été envoyé.'})

    # Générer le token de réinitialisation (Django standard)
    from django.contrib.auth.tokens import default_token_generator
    token = default_token_generator.make_token(user)

    # Envoyer l'email
    try:
        from apps.core.email_utils import send_password_reset_email
        send_password_reset_email(user, token)
    except Exception as e:
        import logging
        logging.getLogger(__name__).error(f"Could not send password reset email: {e}")
        return Response({'error': 'Erreur lors de l\'envoi de l\'email. Veuillez réessayer.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    return Response({'message': 'Un lien de réinitialisation a été envoyé à votre adresse email.'})


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([PasswordResetRateThrottle])
def api_reset_password(request):
    """
    Reset password with token

    POST /api/accounts/reset-password/

    Body:
        {
            "email": "user@example.com",
            "token": "reset-token",
            "new_password": "newpassword"
        }
    """
    email = request.data.get('email', '').lower().strip()
    token = request.data.get('token', '')
    new_password = request.data.get('new_password', '')

    if not all([email, token, new_password]):
        return Response({'error': 'Tous les champs sont requis'}, status=status.HTTP_400_BAD_REQUEST)

    user = CustomUser.objects.filter(email=email).first()
    if not user:
        return Response({'error': 'Lien invalide ou expiré'}, status=status.HTTP_400_BAD_REQUEST)

    # Vérifier le token
    from django.contrib.auth.tokens import default_token_generator
    if not default_token_generator.check_token(user, token):
        return Response({'error': 'Lien invalide ou expiré'}, status=status.HTTP_400_BAD_REQUEST)

    # Politique de mot de passe Django (robustesse)
    try:
        validate_password(new_password, user=user)
    except DjangoValidationError as exc:
        return Response({'error': ' '.join(exc.messages)}, status=status.HTTP_400_BAD_REQUEST)

    user.set_password(new_password)
    user.save()

    # Supprimer les tokens existants pour forcer la reconnexion partout
    Token.objects.filter(user=user).delete()

    # Créer une notification in-app pour confirmer le changement
    try:
        from apps.ai_assistant.models import AINotification
        AINotification.objects.create(
            user=user,
            notification_type='alert',
            title=_("Mot de passe modifié"),
            message=_("Votre mot de passe a été modifié avec succès."),
            priority=5
        )
    except:
        pass

    return Response({'message': 'Votre mot de passe a été modifié avec succès. Vous pouvez maintenant vous connecter.'})



@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([LoginRateThrottle])
def api_google_login(request):
    """
    Login with Google Access Token
    
    POST /api/accounts/google/

    Body (web) :     { "token": "google_access_token" }
    Body (mobile) :  { "id_token": "google_id_token" }   # app native (Capacitor)

    Le client mobile (plugin natif) renvoie un id_token (JWT) : on le verifie
    via l'endpoint tokeninfo de Google. Le client web renvoie un access_token :
    on recupere le profil via userinfo. Les deux restent supportes.
    """
    access_token = request.data.get('token')
    id_token_value = request.data.get('id_token')

    if not access_token and not id_token_value:
        return Response({'error': 'Token is required'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        google_data = None

        # 1) Mobile natif : verification de l'id_token (JWT) via tokeninfo.
        if id_token_value:
            verify = requests.get(
                'https://oauth2.googleapis.com/tokeninfo',
                params={'id_token': id_token_value},
                timeout=10,
            )
            if verify.status_code != 200:
                return Response({'error': 'Invalid Google id_token'}, status=status.HTTP_400_BAD_REQUEST)
            payload = verify.json()
            # Google a deja verifie la signature ; on s'assure que l'email est validé.
            if payload.get('email_verified') in (False, 'false'):
                return Response({'error': 'Email Google non verifie'}, status=status.HTTP_400_BAD_REQUEST)
            google_data = payload

        # 2) Web : access_token -> userinfo.
        else:
            google_response = requests.get(
                'https://www.googleapis.com/oauth2/v3/userinfo',
                headers={'Authorization': f'Bearer {access_token}'},
                timeout=10,
            )
            if google_response.status_code != 200:
                return Response({'error': 'Invalid Google token'}, status=status.HTTP_400_BAD_REQUEST)
            google_data = google_response.json()

        email = google_data.get('email')

        if not email:
             return Response({'error': 'Email not found in Google data'}, status=status.HTTP_400_BAD_REQUEST)

        # Check if user exists
        user = CustomUser.objects.filter(email=email).first()
        
        if not user:
            # Create new user
            with transaction.atomic():
                # Create organization (using email domain or default)
                org_name = f"Organization {google_data.get('given_name', 'User')}"
                organization = Organization.objects.create(
                    name=org_name,
                    subscription_type='free'
                )
                
                user = CustomUser.objects.create_user(
                    username=email,
                    email=email,
                    first_name=google_data.get('given_name', ''),
                    last_name=google_data.get('family_name', ''),
                    organization=organization,
                    role='admin',
                    email_verified=True,
                    password=secrets.token_urlsafe(16)
                )
                
                # Create OrganizationSettings automatically
                try:
                    from apps.core.models import OrganizationSettings
                    OrganizationSettings.objects.get_or_create(
                        organization=organization,
                        defaults={
                            'company_name': org_name,  # Utiliser le nom de l'organisation comme fallback
                        }
                    )
                except Exception as e:
                    # Log error but don't fail user creation
                    import logging
                    logger = logging.getLogger(__name__)
                    logger.error(f"Error creating OrganizationSettings: {e}")
                
                # Démarrer l'essai gratuit (sans carte) ou retomber sur le plan gratuit
                try:
                    Subscription.start_for_new_organization(organization)
                except Exception:
                    pass

                # Create UserPreferences so onboarding is triggered on first login
                prefs, cree = UserPreferences.objects.get_or_create(
                    user=user,
                    defaults={'onboarding_completed': False, 'preferred_language': langue_demandee(request)}
                )
                if not cree and prefs.preferred_language != langue_demandee(request):
                    prefs.preferred_language = langue_demandee(request)
                    prefs.save(update_fields=['preferred_language'])

        # Generate token
        token, _ = Token.objects.get_or_create(user=user)
        
        # Get preferences
        preferences = UserPreferences.objects.filter(user=user).first()
        
        return Response({
            'token': token.key,
            'user': {
                'id': str(user.id),
                'email': user.email,
                'first_name': user.first_name,
                'last_name': user.last_name,
                'role': user.role,
                'has_usable_password': user.has_usable_password(),
                'organization': {
                    'id': str(user.organization.id) if user.organization else None,
                    'name': user.organization.name if user.organization else None,
                },
                'preferences': {
                    'currency': preferences.preferred_currency if preferences else 'EUR',
                    'language': preferences.preferred_language if preferences else 'fr',
                    'onboarding_completed': preferences.onboarding_completed if preferences else False,
                }
            }
        })

    except Exception as e:
        return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_change_password(request):
    """
    Change password for authenticated user.
    POST /api/v1/auth/change-password/
    Body: { current_password, new_password }
    """
    current_password = request.data.get('current_password', '')
    new_password = request.data.get('new_password', '')

    if not new_password:
        return Response({'error': 'Le nouveau mot de passe est requis.'}, status=status.HTTP_400_BAD_REQUEST)

    user = request.user

    # Pour les utilisateurs Social Login (Google, etc.), ils n'ont pas de mot de passe local.
    # On leur permet de définir un mot de passe sans fournir l'ancien.
    if user.has_usable_password():
        if not current_password:
            return Response({'error': 'Le mot de passe actuel est requis.'}, status=status.HTTP_400_BAD_REQUEST)
        if not user.check_password(current_password):
            return Response({'error': 'Mot de passe actuel incorrect.'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        validate_password(new_password, user=user)
    except DjangoValidationError as exc:
        return Response({'error': ' '.join(exc.messages)}, status=status.HTTP_400_BAD_REQUEST)

    user.set_password(new_password)
    user.save()
    # Regenerate token so session stays valid
    from rest_framework.authtoken.models import Token as AuthToken
    AuthToken.objects.filter(user=user).delete()
    token, _ = AuthToken.objects.get_or_create(user=user)
    return Response({'success': True, 'token': token.key})


@api_view(['GET'])
@authentication_classes([])
@permission_classes([AllowAny])
def api_contact_config(request):
    """
    Configuration publique du formulaire de contact (source unique de vérité
    pour la clé de site reCAPTCHA).

    GET /api/v1/contact/config/
    Réponse : { recaptcha_site_key, captcha_enabled }
    captcha_enabled n'est vrai que si les deux clés sont configurées.
    """
    from .captcha import captcha_actif, cles_recaptcha

    actif = captcha_actif()
    cle_site, _cle_secrete = cles_recaptcha()
    return Response({
        'recaptcha_site_key': cle_site if actif else '',
        'captcha_enabled': actif,
    })


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([ContactRateThrottle])
def api_contact(request):
    """
    Contact form with reCAPTCHA v2 verification and email sending.

    POST /api/v1/contact/
    Body: { name, email, subject, message, recaptcha_token }

    Le captcha n'est exigé que si RECAPTCHA_SITE_KEY et RECAPTCHA_SECRET_KEY
    sont toutes deux configurées (voir apps/accounts/captcha.py).
    """
    import logging
    from .captcha import MESSAGE_CLES_INCOMPLETES, captcha_actif, cles_incompletes, cles_recaptcha

    logger = logging.getLogger(__name__)

    name = str(request.data.get('name', '') or '').strip()
    email = str(request.data.get('email', '') or '').strip()
    subject = str(request.data.get('subject', '') or '').strip()
    message = str(request.data.get('message', '') or '').strip()
    recaptcha_token = str(request.data.get('recaptcha_token', '') or '').strip()

    # Basic validation
    if not all([name, email, subject, message]):
        return Response({'error': 'Tous les champs sont requis.'}, status=status.HTTP_400_BAD_REQUEST)

    if captcha_actif():
        if not recaptcha_token:
            return Response({'error': 'Veuillez valider le reCAPTCHA.'}, status=status.HTTP_400_BAD_REQUEST)

        # Verify reCAPTCHA with Google
        _cle_site, recaptcha_secret = cles_recaptcha()
        try:
            verify_response = requests.post(
                'https://www.google.com/recaptcha/api/siteverify',
                data={'secret': recaptcha_secret, 'response': recaptcha_token},
                timeout=10,
            )
            verify_data = verify_response.json()
        except (requests.RequestException, ValueError) as exc:
            logger.error("Vérification reCAPTCHA impossible : %s", exc)
            verify_data = {}
        if not verify_data.get('success'):
            return Response({'error': 'Vérification reCAPTCHA échouée. Veuillez réessayer.'}, status=status.HTTP_400_BAD_REQUEST)
    elif cles_incompletes():
        # Une seule clé : on accepte sans captcha plutôt que de tout refuser.
        logger.warning("%s Message de contact accepté sans captcha.", MESSAGE_CLES_INCOMPLETES)

    # Send email
    try:
        from django.core.mail import send_mail
        from django.conf import settings

        # Destinataire des messages de contact (boîte suivie par l'équipe Procura)
        recipient = getattr(settings, 'CONTACT_EMAIL', '') or settings.DEFAULT_FROM_EMAIL
        email_subject = f'[Procura Contact] {subject}'
        email_body = (
            f"Nouveau message via le formulaire de contact Procura\n"
            f"{'='*50}\n"
            f"Nom : {name}\n"
            f"Email : {email}\n"
            f"Sujet : {subject}\n"
            f"{'='*50}\n\n"
            f"{message}\n"
        )

        from django.core.mail import EmailMessage
        EmailMessage(
            subject=email_subject,
            body=email_body,
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[recipient],
            reply_to=[email],  # « Répondre » écrit directement au visiteur
        ).send(fail_silently=False)
        return Response({'success': True, 'message': 'Votre message a été envoyé avec succès.'})

    except Exception as e:
        logger.error(f"Contact email error: {e}")
        return Response({'error': 'Erreur lors de l\'envoi du message. Veuillez réessayer.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
