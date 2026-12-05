from decimal import Decimal
from typing import Literal

from pydantic import ValidationError

from .llm import EXTRACTION_PROMPT, SUMMARY_PROMPT, ExtractedFields, GeneratedSummary, LLM, ModelUnavailable
from .models import SCALE, Confidence, FinancialFields, SummaryDraft, SummaryRequest
from .normalization import canonical_amount, currency_code, date_value, merchant_value, time_value
from .parsers import parse_receipt, parse_sms

REQUIRED_FIELDS = ('date', 'amount', 'currency', 'merchant', 'direction')


def _merge(base: FinancialFields, extracted: ExtractedFields) -> FinancialFields:
    data = base.model_dump(exclude={'confidence'})
    scores = base.confidence.model_dump()
    reported_currency = currency_code(extracted.currency)
    currency = base.currency or reported_currency
    suggestions = {
        'date': date_value(extracted.date), 'time': time_value(extracted.time),
        'merchant': merchant_value(extracted.merchant), 'direction': extracted.direction,
        'category': extracted.category, 'currency': currency,
        'amount': (canonical_amount(extracted.amount, currency)
                   if not base.currency or reported_currency in (None, base.currency) else None),
    }
    for field, suggestion in suggestions.items():
        # Model estimates are useful ranking signals, not calibrated probabilities.
        confidence = min(.88, getattr(extracted.confidence, field))
        if suggestion is not None and confidence > scores[field]:
            data[field] = suggestion
            scores[field] = confidence
    if data['currency'] and data['amount']:
        data['amount'] = canonical_amount(data['amount'], data['currency'])
        if not data['amount']:
            scores['amount'] = 0
    return FinancialFields(**data, confidence=Confidence(**scores))


def extract(text: str, source: Literal['sms', 'upload'], llm: LLM) -> tuple[FinancialFields, list[str]]:
    fields = parse_sms(text) if source == 'sms' else parse_receipt(text)
    warnings = []
    if source == 'upload' and not any(c.isalnum() for c in text):
        return FinancialFields(), ['No readable text was detected. Retake the photo or enter the fields manually.']
    if llm.enabled and (source == 'upload' or any(getattr(fields, key) is None for key in (*REQUIRED_FIELDS, 'time'))):
        try:
            candidate = llm.generate(EXTRACTION_PROMPT, {'source': source, 'text': text}, ExtractedFields)
            fields = _merge(fields, candidate)
        except (ModelUnavailable, ValidationError):
            warnings.append('AI extraction was unavailable. Review the fields that were recognized.')
    if missing := [key for key in REQUIRED_FIELDS if getattr(fields, key) is None]:
        warnings.append(f'Missing fields: {", ".join(missing)}. Enter them before confirming.')
    return fields, warnings


def _money(minor: int, currency: str) -> str:
    scale = SCALE[currency]
    return f'{Decimal(minor).scaleb(-scale):.{scale}f} {currency}'


def draft_summary(request: SummaryRequest, llm: LLM) -> SummaryDraft:
    warnings = []
    if llm.enabled:
        try:
            result = llm.generate(SUMMARY_PROMPT, request.model_dump(mode='json', by_alias=True, exclude={'client_id'}), GeneratedSummary)
            return SummaryDraft(text=result.text, feedback=result.feedback, generator='llm')
        except (ModelUnavailable, ValidationError):
            warnings.append('AI drafting was unavailable. A template draft is ready to edit.')

    lines = [f'Approved activity from {request.period.start_date} through {request.period.end_date} (end date excluded).']
    suggestions = []
    for row in request.aggregates:
        spending = _money(row.expense_minor, row.currency)
        income = _money(row.income_minor, row.currency)
        net = _money(row.income_minor - row.expense_minor, row.currency)
        lines.append(f'{row.currency}: {row.approved_count} approved entries. Spending: {spending}. '
                     f'Income: {income}. Net cash flow: {net}.')
        largest = max(row.categories, key=row.categories.get, default=None)
        if largest and row.categories[largest]:
            suggestions.append(f'Review {largest} spending ({_money(row.categories[largest], row.currency)}), '
                               f'the largest recorded {row.currency} expense category.')
    return SummaryDraft(text='\n'.join(lines), feedback=' '.join(suggestions) or 'Check that all documents for the period are included.',
                        generator='template', warnings=warnings)
