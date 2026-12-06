import io
import json
import os
from pathlib import Path

import httpx
import pytest
from PIL import Image, ImageDraw, ImageFont

from app.config import Settings
from app.llm import EXTRACTION_PROMPT, SUMMARY_PROMPT, LLM
from app.models import SummaryRequest
from app.normalization import amount_value, money_in
from app.ocr import InvalidDocument, scan_document
from app.parsers import parse_receipt, parse_sms
from app.processing import draft_summary, extract

SMS = json.loads((Path(__file__).parent / 'fixtures' / 'sms.json').read_text())
DEMO_RECEIPTS = Path(__file__).resolve().parents[2] / 'docs' / 'demo' / 'receipts'
REPORT = {
    'clientId': 'demo-client', 'period': {'startDate': '2026-11-01', 'endDate': '2026-12-01'},
    'aggregates': [
        {'currency': 'TND', 'approvedCount': 2, 'expenseMinor': 42500, 'incomeMinor': 60000, 'categories': {'food': 42500}},
        {'currency': 'USD', 'approvedCount': 1, 'expenseMinor': 1299, 'incomeMinor': 0},
    ],
}
LOCAL_CONFIG = {
    'firebase_auth_emulator_host': os.getenv('FIREBASE_AUTH_EMULATOR_HOST', '127.0.0.1:9099'),
    'firestore_emulator_host': os.getenv('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'),
    'firebase_storage_emulator_host': os.getenv('FIREBASE_STORAGE_EMULATOR_HOST', '127.0.0.1:9199'),
    'ocr_languages': 'eng',
}


def llm_config(enabled: bool) -> Settings:
    remote = {'llm_provider': 'openai_compatible', 'llm_base_url': 'https://model.test/v1',
              'llm_api_key': 'test-placeholder', 'llm_model': 'test-model'} if enabled else {'llm_provider': 'disabled'}
    return Settings(_env_file=None, expo_push_enabled=False, **LOCAL_CONFIG, **remote)


def receipt(ext: str, text: bool = True) -> bytes:
    paper = Image.new('RGB', (800, 440), '#eee9dd')
    if text:
        draw = ImageDraw.Draw(paper)
        draw.multiline_text((70, 65), 'PAPETERIE JASMIN\nDate: 08/11/2026 14:28\n'
                            'Subtotal: 38,000 TND\nTOTAL TTC: 42,500 TND',
                            fill='#28261e', font=ImageFont.load_default(size=35), spacing=18)
    result = io.BytesIO()
    paper.save(result, format=ext, quality=82)
    return result.getvalue()


@pytest.mark.parametrize('sample', SMS)
def test_french_and_english_sms(sample):
    result = parse_sms(sample['text']).model_dump(mode='json')
    assert {key: result[key] for key in sample if key != 'text'} == {key: sample[key] for key in sample if key != 'text'}
    assert result['confidence']['amount'] > .9


@pytest.mark.parametrize('token,currency,expected', [
    ('12.500', 'TND', '12.500'), ('1,234.50', 'USD', '1234.50'),
    ('1.234,50', 'EUR', '1234.50'), ('1\u202f234,50', 'EUR', '1234.50'),
    ('12.3456', 'USD', None), ('99 3.21', 'USD', None), ('0', 'TND', None),
])
def test_exact_currency_scales(token, currency, expected):
    assert amount_value(token, currency) == expected


def test_rejects_bare_dollar_invalid_dates_and_partial_amount_matches():
    fields = parse_sms('Payment of $10.25 at Coffee Corner on 31/02/2026 at 9:01AM.')
    assert (fields.date, fields.currency, fields.amount) == (None, None, None)
    assert money_in('Paid 12.3456 USD') == (None, None)
    assert fields.time.isoformat() == '09:01:00'
    assert fields.confidence.date == 0


def test_receipt_prioritizes_final_total():
    fields = parse_receipt('Café Jasmin\n08.11.2026\nSub-total 30.00 EUR\nTotal TVA 2.50 EUR\nTotal TTC 32.50 €\nCash 50.00 EUR')
    assert (fields.amount, fields.currency, fields.merchant, fields.category) == ('32.50', 'EUR', 'Café Jasmin', 'food')
    assert parse_receipt('Café Jasmin\nTotal 30 EUR\nTotal TTC\n32.50 EUR').amount == '32.50'
    assert parse_receipt('Café Jasmin\nTVA 2.50 EUR').amount is None


def test_receipt_handles_ocr_spacing_around_decimal_separator():
    text = 'MARCHE ATLAS\nDate: 12/11/2026 16:24\nSUBTOTAL: 22,100 TND\nTOTAL TTC: 49, 300 TND'
    assert parse_receipt(text).amount == '49.300'
    assert parse_receipt(text.replace('TOTAL TTC', 'TOTALTTC') + '\nPaid cash: 50,000 TND').amount == '49.300'


@pytest.mark.parametrize('filename,mime,merchant,amount,category', [
    ('receipt-papeterie.jpg', 'image/jpeg', 'PAPETERIE JASMIN', '32.500', 'supplies'),
    ('invoice-marche-atlas.pdf', 'application/pdf', 'MARCHE ATLAS', '49.300', 'food'),
])
def test_real_ocr_reads_shipped_demo_receipts(filename, mime, merchant, amount, category):
    result = scan_document((DEMO_RECEIPTS / filename).read_bytes(), 'eng')
    parsed = parse_receipt(result.text)
    assert result.mime == mime
    assert (parsed.amount, parsed.currency, parsed.merchant, parsed.category) == (amount, 'TND', merchant, category)
    assert parsed.date.isoformat() == '2026-11-12'


def test_unreadable_receipt_can_be_completed_manually():
    result = scan_document(receipt('PNG', text=False), 'eng')
    with httpx.Client() as client:
        parsed, warnings = extract(result.text, 'upload', LLM(llm_config(False), client))
    assert parsed.amount is None and parsed.confidence.amount == 0
    assert 'manually' in warnings[0]
    with pytest.raises(InvalidDocument):
        scan_document(b'not an image', 'eng')


def test_sms_fallback_sends_schema_and_normalizes_model_fields():
    def fake_provider(request):
        payload = json.loads(request.content)
        assert request.url.path == '/v1/chat/completions'
        assert payload['messages'][0]['content'] == EXTRACTION_PROMPT
        assert payload['response_format']['json_schema']['schema']['additionalProperties'] is False
        assert json.loads(payload['messages'][1]['content'])['source'] == 'sms'
        result = {'date': '2026-11-09', 'time': None, 'amount': '32.5', 'currency': 'EUR',
                  'merchant': '  City   Taxi  ', 'direction': 'expense', 'category': 'transport',
                  'confidence': dict.fromkeys(('date', 'time', 'amount', 'currency', 'merchant', 'direction', 'category'), .97)}
        return httpx.Response(200, json={'choices': [{'message': {'content': json.dumps(result)}}]})

    with httpx.Client(transport=httpx.MockTransport(fake_provider)) as client:
        parsed, warnings = extract('CB *1234 autorisation inconnue', 'sms', LLM(llm_config(True), client))
    assert not warnings
    assert (parsed.amount, parsed.merchant, parsed.confidence.merchant, parsed.confidence.time) == ('32.50', 'City Taxi', .88, 0)


def test_summary_preserves_currencies_and_falls_back_if_provider_errors():
    def provider_unavailable(request):
        payload = json.loads(request.content)
        assert payload['messages'][0]['content'] == SUMMARY_PROMPT
        assert 'clientId' not in json.loads(payload['messages'][1]['content'])
        return httpx.Response(503)

    with httpx.Client(transport=httpx.MockTransport(provider_unavailable)) as client:
        draft = draft_summary(SummaryRequest.model_validate(REPORT), LLM(llm_config(True), client))
    assert draft.generator == 'template' and draft.warnings
    assert '42.500 TND' in draft.text and '17.500 TND' in draft.text and '-12.99 USD' in draft.text
    assert 'food' in draft.feedback
