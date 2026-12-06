import re
import unicodedata

from .models import Confidence, FinancialFields
from .normalization import (
    AMOUNT_TOKEN, DATE_TOKEN, MONEY, TIME_TOKEN, amount_value, canonical_amount, date_value, merchant_value,
    money_in, plain, suggest_category, time_value,
)

BALANCE = re.compile(r'\b(?:solde|(?:available\s+)?balance|remaining\s+balance)\b', re.I)
MERCHANT = re.compile(
    r'\b(?:merchant\s*[:=]|marchand\s*[:=]|chez\s+|chez\s*:\s*|at\s+(?!\d)|\bto\s+(?!\d)|\bfrom\s+(?!\d))'
    r'\s*(.+?)(?=\s+(?:le|on|du|à|at)\s+\d|[;\n|]|,\s+(?:on|le|at|ref|card)\b|\.(?:\s|$)|$)', re.I,
)
FINAL_TOTAL = re.compile(r'\b(?:grand total|total\s*ttc|total (?:due|paid)|amount (?:paid|due)|net a payer|montant total)\b')
TOTAL = re.compile(r'\btotal\b')
NON_TOTAL = re.compile(r'\b(?:subtotal|sub[ -]total|sous[ -]total|montant ht|total ht|total tva|tax total)\b')
NOT_PAID = re.compile(r'\b(?:tva|vat|tax|cash|especes|change|monnaie|balance|solde)\b')


def _dates(text):
    return next((parsed for m in DATE_TOKEN.finditer(text) if (parsed := date_value(m[0]))), None)


def _times(text):
    return next((parsed for m in TIME_TOKEN.finditer(text) if (parsed := time_value(m[0]))), None)


def _fields(*, date, time, amount, currency, merchant, direction, scores):
    category, score = suggest_category(merchant)
    return FinancialFields(date=date, time=time, amount=amount, currency=currency, merchant=merchant,
                           category=category, direction=direction, confidence=Confidence(
                               date=scores[0] if date else 0, time=scores[1] if time else 0,
                               amount=scores[2] if amount else 0, currency=scores[3] if currency else 0,
                               merchant=scores[4] if merchant else 0, direction=scores[5] if direction else 0,
                               category=score))


def parse_sms(text: str) -> FinancialFields:
    text = unicodedata.normalize('NFKC', text)
    evidence = BALANCE.split(text, maxsplit=1)[0]
    date, time = _dates(evidence), _times(evidence)
    amount, currency = money_in(evidence)
    if not amount:
        labeled = re.search(rf'\b(?:amount|montant)\s*[:=]\s*({AMOUNT_TOKEN})(?![.,\d])', evidence, re.I)
        amount = amount_value(labeled[1], None) if labeled else None
    merchant = merchant_value(match[1]) if (match := MERCHANT.search(evidence.strip())) else None
    normalized = plain(evidence)
    if re.search(r'\b(?:refunded|refund|credited|credit|remboursement|credite|recu)\b', normalized):
        direction = 'income'
    elif re.search(r'\b(?:achat|paiement|debite|debit|purchase|payment|paid|spent|withdrawal|retrait|charged)\b', normalized):
        direction = 'expense'
    else:
        direction = None
    return _fields(date=date, time=time, amount=amount, currency=currency, merchant=merchant,
                   direction=direction, scores=(.95, .95, .96 if currency else .55, .99, .91, .90))


def parse_receipt(text: str) -> FinancialFields:
    lines = [line.strip() for line in unicodedata.normalize('NFKC', text).splitlines() if line.strip()]
    # OCR can insert spaces at decimal punctuation (e.g. "49, 300 TND").
    lines = [re.sub(r'(?<=\d)[ \t]*([,.])[ \t]*(?=\d)', r'\1', line) for line in lines]
    amount, currency, score = None, None, 0
    for label in (FINAL_TOTAL, TOTAL):
        for i, line in enumerate(lines):
            normalized = plain(line)
            if not label.search(normalized) or NON_TOTAL.search(normalized):
                continue
            inline = money_in(line)
            if not inline[0] and i + 1 < len(lines) and MONEY.fullmatch(lines[i + 1]):
                inline = money_in(lines[i + 1])
            if inline[0]:
                amount, currency = inline
                score = .94
                break
            if token := re.search(rf'(?<!\d)({AMOUNT_TOKEN})(?![.,\d])', line):
                amount, score = amount_value(token[1], None), .62
                if amount:
                    break
        if amount:
            break
    if not currency:
        candidates = {code for line in lines if (code := money_in(line)[1])}
        if len(candidates) == 1 and amount:
            currency = candidates.pop()
            amount = canonical_amount(amount, currency)
    if not amount:
        values = [result for line in lines if not (NOT_PAID.search(plain(line)) or NON_TOTAL.search(plain(line)))
                  and (result := money_in(line))[0]]
        if len(set(values)) == 1:
            amount, currency = values[0]
            score = .55

    merchant, merchant_score = None, 0
    for line in lines[:8]:
        if match := re.match(r'\s*(?:merchant|marchand|commer[çc]ant)\s*:\s*(.+)$', line, re.I):
            merchant, merchant_score = merchant_value(match[1]), .89
            break
        if not re.search(r'\b(?:receipt|invoice|facture|ticket|date|tel|siret|tva|adresse|address|total)\b', plain(line)) and not any(c.isdigit() for c in line):
            merchant = merchant_value(line)
            if merchant:
                merchant_score = .68
                break
    direction = ('income' if re.search(r'\b(?:refund|remboursement|avoir)\b', plain(text)) else 'expense') if lines else None
    return _fields(date=_dates(text), time=_times(text), amount=amount, currency=currency,
                   merchant=merchant, direction=direction, scores=(.84, .82, score, score, merchant_score, .72))
