from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0014_invoice_template'),
    ]

    operations = [
        migrations.AddField(
            model_name='organizationsettings',
            name='quote_label',
            field=models.CharField(choices=[('devis', 'Devis'), ('proforma', 'Facture proforma')], default='devis', max_length=20, verbose_name='Appellation des devis'),
        ),
    ]