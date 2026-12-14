from django.utils import translation

from apps.invoicing.templatetags.invoice_filters import amount_in_words


def fr(v, c='XAF'):
    with translation.override('fr'):
        return amount_in_words(v, c)


def en(v, c='XAF'):
    with translation.override('en'):
        return amount_in_words(v, c)


def test_fr_examples():
    assert fr(0) == 'Zéro franc CFA'
    assert fr(1) == 'Un franc CFA'
    assert fr(21) == 'Vingt et un francs CFA'
    assert fr(71) == 'Soixante et onze francs CFA'
    assert fr(80) == 'Quatre-vingts francs CFA'
    assert fr(81) == 'Quatre-vingt-un francs CFA'
    assert fr(99) == 'Quatre-vingt-dix-neuf francs CFA'
    assert fr(200) == 'Deux cents francs CFA'
    assert fr(280000) == 'Deux cent quatre-vingt mille francs CFA'
    assert fr(1000) == 'Mille francs CFA'
    assert fr(107325) == 'Cent sept mille trois cent vingt-cinq francs CFA'
    assert fr(2000000) == 'Deux millions de francs CFA'
    assert fr(300) == 'Trois cents francs CFA'
    assert fr(301) == 'Trois cent un francs CFA'
    assert fr(1500000) == 'Un million cinq cent mille francs CFA'


def test_fr_euro_cents():
    assert fr('15.30', 'EUR') == 'Quinze euros et trente centimes'


def test_en_examples():
    assert en(107325) == 'One hundred seven thousand three hundred twenty-five CFA francs'
    assert en('12.05', 'USD') == 'Twelve dollars and five cents'
