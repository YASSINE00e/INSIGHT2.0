import hashlib
import re
import unicodedata
from datetime import date, time
from decimal import Decimal

from .models import SCALE, Category, Currency, FinancialFields

AMOUNT_TOKEN = r'(?:\d{1,3}(?:[ ,.]\d{3})+|\d+)(?:[.,]\d{1,3})?'
CURRENCY_TOKEN = r'(?:TND|D\.?\s?T\.?|EUR|€|USD|US\$)'
MONEY = re.compile(
    rf'(?<![\w.,-])(?:(?P<a>{AMOUNT_TOKEN})\s*(?P<c>{CURRENCY_TOKEN})|'
    rf'(?P<c2>{CURRENCY_TOKEN})\s*(?P<a2>{AMOUNT_TOKEN}))(?![\w.,]\d|\w)', re.I,
)
DATE_TOKEN = re.compile(r'(?<!\d)(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2}(?:\d{2})?)(?!\d)')
TIME_TOKEN = re.compile(r'(?<!\w)\d{1,2}(?::|h)\d{2}(?::\d{2})?(?:\s?(?:a\.?m\.?|p\.?m\.?))?(?![\w:])', re.I)


def plain(text: str) -> str:
    return ''.join(c for c in unicodedata.normalize('NFKD', text.casefold()) if not unicodedata.combining(c))


def currency_code(value: str | None) -> Currency | None:
    if value is None:
        return None
    compact = re.sub(r'[.\s]', '', value.upper())
    return {'TND': 'TND', 'DT': 'TND', 'EUR': 'EUR', '€': 'EUR', 'USD': 'USD', 'US$': 'USD'}.get(compact)


def amount_value(value: str | None, currency: Currency | None) -> str | None:
    if value is None:
        return None
    value = unicodedata.normalize('NFKC', value).strip()
    if not re.fullmatch(r'\d[\d .,]*\d|\d', value, re.ASCII):
        return None
    scale = SCALE.get(currency, 3)
    separators = re.findall(r'[.,]', value)
    # A final separator is decimal unless it is a valid thousands group for
    # the currency, or the same separator is repeated in grouped integers.
    whole, fraction = value, ''
    if separators:
        last = separators[-1]
        left, right = value.rsplit(last, 1)
        if len(separators) == 1 and 1 <= len(right) <= scale:
            whole, fraction = left, right
        elif len(set(separators)) == 2 and 1 <= len(right) <= scale and last not in left:
            whole, fraction = left, right
    if not re.fullmatch(r'\d+|\d{1,3}(?P<sep>[ .,])\d{3}(?:(?P=sep)\d{3})*', whole, re.ASCII):
        return None
    if fraction and not (fraction.isascii() and fraction.isdigit()):
        return None
    digits = re.sub(r'[ .,]', '', whole)
    if len(digits) > 10:
        return None
    number = Decimal(f'{digits}.{fraction or "0"}')
    if number <= 0:
        return None
    if currency:
        return f'{number:.{scale}f}'
    return format(number.normalize(), 'f')


def canonical_amount(value: str | None, currency: Currency | None) -> str | None:
    """Validate already normalized values without guessing thousands separators."""
    if not value or not re.fullmatch(r'[0-9]{1,10}(?:\.[0-9]{1,3})?', value):
        return None
    if currency and len(value.partition('.')[2]) > SCALE[currency]:
        return None
    return amount_value(value, currency)


def money_in(text: str) -> tuple[str | None, Currency | None]:
    for match in MONEY.finditer(text):
        code = currency_code(match['c'] or match['c2'])
        amount = amount_value(match['a'] or match['a2'], code)
        if amount:
            return amount, code
    return None, None


def date_value(value: str | None) -> date | None:
    if not value or not DATE_TOKEN.fullmatch(value):
        return None
    a, b, c = re.split(r'[-/.]', value)
    if len(a) == 4:
        year, month, day = int(a), int(b), int(c)
    else:
        year, month, day = int(c), int(b), int(a)
        year += 2000 if len(c) == 2 else 0
        if month > 12 and day <= 12:
            month, day = day, month
    try:
        return date(year, month, day)
    except ValueError:
        return None


def time_value(value: str | None) -> time | None:
    if not value:
        return None
    match = re.fullmatch(r'(\d{1,2})[:h](\d{2})(?::(\d{2}))?\s*([ap]\.?m\.?)?', value.strip(), re.I)
    if not match:
        return None
    hour, minute, second = (int(part or 0) for part in match.groups()[:3])
    if meridiem := match[4]:
        if not 1 <= hour <= 12:
            return None
        hour = hour % 12 + (12 if meridiem.lower().startswith('p') else 0)
    try:
        return time(hour, minute, second)
    except ValueError:
        return None


def merchant_value(value: str | None) -> str | None:
    if not value:
        return None
    cleaned = ' '.join(unicodedata.normalize('NFKC', value).split()).strip(' .;,:-')
    return cleaned if 1 <= len(cleaned) <= 120 and any(c.isalpha() for c in cleaned) else None


GROUPS = {
    'food': r'cafe|coffee|restaurant|boulangerie|bakery|marche|grocery|pizza|supermarket|market',
    'transport': r'carburant|fuel|uber|taxi|parking|train|metro|transport|station|shell',
    'utilities': r'utility|utilities|electricite|electric|steg|sonede|internet|telecom',
    'supplies': r'papeterie|stationery|office|fournitures|supplies',
}


def suggest_category(merchant: str | None) -> tuple[Category | None, float]:
    if not merchant:
        return None, 0
    for category, words in GROUPS.items():
        if re.search(rf'\b(?:{words})\b', plain(merchant)):
            return category, 0.80
    return 'other', 0.40


def duplicate_key(fields: FinancialFields) -> str | None:
    if not (fields.date and fields.currency and fields.amount and fields.merchant):
        return None
    merchant = ' '.join(re.findall(r'\w+', plain(fields.merchant)))
    key = f'{fields.date}|{fields.currency}|{fields.amount}|{merchant}|{fields.direction or ""}'
    return hashlib.sha256(key.encode()).hexdigest()
