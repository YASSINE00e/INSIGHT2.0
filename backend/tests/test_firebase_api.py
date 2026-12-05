import os

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.seed import DEMO_PASSWORD, seed
from test_processing import REPORT, SMS, llm_config, receipt

pytestmark = pytest.mark.skipif(os.getenv('INSIGHT_TEST_FIREBASE') != '1', reason='Run with Firebase emulators')


@pytest.fixture(scope='module')
def api():
    with TestClient(create_app(llm_config(False))) as client:
        seed(client.app.state.firebase)
        yield client


def token(email):
    response = httpx.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',
                          json={'email': email, 'password': DEMO_PASSWORD, 'returnSecureToken': True})
    response.raise_for_status()
    return {'Authorization': f'Bearer {response.json()["idToken"]}'}


def test_api_enforces_auth_roles_and_active_links(api):
    accountant, client = token('accountant@insight.test'), token('client@insight.test')
    assert api.post('/sms/parse', json={'text': SMS[0]['text']}).status_code == 401
    assert api.post('/sms/parse', json={'text': SMS[0]['text']}, headers={'Authorization': 'Bearer invalid'}).status_code == 401
    assert api.post('/sms/parse', json={'text': SMS[0]['text']}, headers=accountant).status_code == 403
    assert api.post('/summaries/draft', json=REPORT, headers=client).status_code == 403
    assert api.post('/summaries/draft', json=REPORT | {'clientId': 'someone-else'}, headers=accountant).status_code == 403
    result = api.post('/summaries/draft', json=REPORT, headers=accountant)
    assert result.status_code == 200, result.text
    assert result.json()['generator'] == 'template'
    invalid = REPORT | {'period': {'startDate': '2026-11-30', 'endDate': '2026-11-01'}}
    assert api.post('/summaries/draft', json=invalid, headers=accountant).status_code == 422


def test_sms_and_document_are_persisted_as_private_drafts(api):
    headers = token('client@insight.test')
    message = {'text': SMS[0]['text']}
    first = api.post('/sms/parse', json=message, headers=headers)
    assert first.status_code == 201, first.text
    transaction = first.json()['transaction']
    assert (transaction['clientId'], transaction['status'], transaction['amount']) == ('demo-client', 'pending_client', '42.500')
    duplicate = api.post('/sms/parse', json=message, headers=headers)
    assert duplicate.status_code == 201, duplicate.text
    assert duplicate.json()['transaction']['duplicateOf'] == transaction['id']

    raw = receipt('JPEG')
    result = api.post('/documents/process', headers=headers, files={'file': ('receipt.jpg', raw, 'image/jpeg')})
    assert result.status_code == 201, result.text
    body = result.json()
    document, entry = body['document'], body['transactions'][0]
    assert document['processingStatus'] == 'complete'
    assert entry['rawSource'] == {'kind': 'upload', 'documentId': document['id']}
    firebase = api.app.state.firebase
    saved = firebase.transactions('demo-client').document(entry['id']).get().to_dict()
    assert saved['rawSource'] == entry['rawSource']
    assert firebase.bucket.blob(document['storagePath']).download_as_bytes() == raw
    corrupted = api.post('/documents/process', headers=headers, files={'file': ('bad.jpg', b'bad', 'image/jpeg')})
    assert corrupted.status_code == 422
