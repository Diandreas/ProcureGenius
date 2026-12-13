from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0013_tva_pays'),
    ]

    operations = [
        migrations.AddField(
            model_name='organizationsettings',
            name='invoice_template',
            field=models.CharField(
                choices=[('classic', 'Classique'), ('modern', 'Moderne'), ('minimal', 'Minimaliste'),
                         ('professional', 'Professionnel'), ('elegant', 'Élégant'), ('bold', 'Coloré'),
                         ('compact', 'Compact')],
                default='classic', max_length=20, verbose_name='Modèle de facture'),
        ),
    ]
