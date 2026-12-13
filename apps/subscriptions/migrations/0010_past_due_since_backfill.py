"""
Abonnements déjà en retard de paiement (past_due) au moment du déploiement :
past_due_since est NULL. Sans valeur, le délai de grâce partait de « maintenant »
à chaque lecture, soit un accès illimité. On démarre leur délai de grâce au
déploiement (pas de coupure brutale, pas d'accès sans fin).
"""
from django.db import migrations
from django.utils import timezone


def backfill(apps, schema_editor):
    Subscription = apps.get_model('subscriptions', 'Subscription')
    Subscription.objects.filter(status='past_due', past_due_since__isnull=True).update(
        past_due_since=timezone.now(),
    )


class Migration(migrations.Migration):

    dependencies = [
        ('subscriptions', '0009_fapshi_payment_past_due'),
    ]

    operations = [
        migrations.RunPython(backfill, migrations.RunPython.noop),
    ]
