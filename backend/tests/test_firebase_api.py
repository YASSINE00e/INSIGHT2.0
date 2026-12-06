import os

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.seed import DEMO_PASSWORD, seed, seed_accountant_fixtures
from test_processing import LOCAL_CONFIG, REPORT, SMS, llm_config, receipt

pytestmark = pytest.mark.skipif(os.getenv('INSIGHT_TEST_FIREBASE') != '1', reason='Run with Firebase emulators')


@pytest.fixture(scope='module')
def api():
    with TestClient(create_app(llm_config(False))) as client:
        seed(client.app.state.firebase)
        yield client


def token(email):
    host = LOCAL_CONFIG['firebase_auth_emulator_host']
    response = httpx.post(f'http://{host}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',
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


def test_client_can_correct_confirm_and_reject_own_entries(api):
    headers = token('client@insight.test')
    entry = api.post('/sms/parse', headers=headers, json={'text': SMS[1]['text']}).json()['transaction']
    path = f'/transactions/{entry["id"]}'
    assert api.patch(path, headers=headers, json={'action': 'confirm', 'fields': {}}).status_code == 422
    fields = {field: entry[field] for field in ('date', 'time', 'amount', 'currency', 'direction', 'merchant', 'category')}
    fields['amount'] = '14.25'
    saved = api.patch(path, headers=headers, json={'action': 'save', 'fields': fields})
    assert saved.status_code == 200, saved.text
    assert saved.json()['confidence']['category'] == entry['confidence']['category']
    assert saved.json()['confidence']['amount'] == 1
    result = api.patch(path, headers=headers, json={'action': 'confirm', 'fields': fields})
    assert result.status_code == 200, result.text
    assert result.json()['status'] == 'confirmed' and result.json()['amount'] == '14.25'
    assert result.json()['confidence']['amount'] == 1
    assert api.patch(path, headers=token('accountant@insight.test'), json={'action': 'reject'}).status_code == 403
    assert api.patch('/transactions/not-found', headers=headers, json={'action': 'reject'}).status_code == 404
    assert api.patch(path, headers=headers, json={'action': 'reject'}).json()['status'] == 'rejected'
    assert api.patch(path, headers=headers, json={'action': 'confirm', 'fields': fields}).status_code == 409


def test_acknowledge_published_summary_is_idempotent(api):
    repo = api.app.state.firebase
    ref = repo.db.document('clients/demo-client/summaries/integration-summary')
    ref.set({'clientId': 'demo-client', 'readAt': None})
    headers = token('client@insight.test')
    path = '/summaries/integration-summary/read'
    assert api.post(path, headers=headers).status_code == 204
    first = ref.get().get('readAt')
    assert first is not None
    assert api.post(path, headers=headers).status_code == 204
    assert ref.get().get('readAt') == first
    assert api.post('/summaries/missing/read', headers=headers).status_code == 404


def test_review_checks_role_link_and_revision_and_updates_the_client_inbox(api):
    repo = api.app.state.firebase
    seed_accountant_fixtures(repo)
    accountant, client = token('accountant@insight.test'), token('client@insight.test')
    clients_route = '/accountant/clients'
    roster = api.get(clients_route, headers=accountant).json()
    assert [row['displayName'] for row in roster] == [
        'Amine Gharbi', 'Inès Mansouri', 'Lina Ben Salem', 'Mariem Haddad', 'Youssef Trabelsi',
    ]
    before = {row['id']: row['counts'] for row in roster}
    assert before['demo-client'] == {'pending': 3, 'flagged': 1, 'approved': 10}
    assert all(counts == {'pending': 0, 'flagged': 0, 'approved': 0}
               for uid, counts in before.items() if uid != 'demo-client')
    assert api.get(clients_route, headers=client).status_code == 403
    prefix = clients_route + '/demo-client/submissions/'
    approve = {'action': 'approve', 'expectedRevision': 1}
    approve_route = prefix + 'demo-submission-11/decision'
    assert api.post(approve_route, headers=accountant, json=approve | {'expectedRevision': 2}).status_code == 409
    response = api.post(approve_route, headers=accountant, json=approve)
    assert response.status_code == 200 and response.json()['status'] == 'approved'
    assert api.post(approve_route, headers=accountant, json=approve).status_code == 409
    flag_route = prefix + 'demo-submission-12/decision'
    flag = {'action': 'flag', 'expectedRevision': 1, 'reason': 'missing', 'comment': 'Please attach proof of payment.'}
    assert api.post(flag_route, headers=accountant, json=flag | {'comment': ''}).status_code == 422
    assert api.post(flag_route, headers=client, json=flag).status_code == 403
    assert api.post(flag_route.replace('demo-client', 'unlinked'), headers=accountant, json=flag).status_code == 403
    flagged = api.post(flag_route, headers=accountant, json=flag)
    assert flagged.status_code == 200 and flagged.json()['flagReason'] == 'missing'
    own_draft = repo.transactions('demo-client').document('demo-submission-12').get().to_dict()
    assert (own_draft['status'], own_draft['accountantComment']) == ('flagged', flag['comment'])
    events = [row.to_dict() for row in repo.db.collection('users/demo-client/notifications').stream()]
    assert any(row['kind'] == 'transaction_flagged' and row['entityId'] == 'demo-submission-12' for row in events)
    counts = next(row['counts'] for row in api.get(clients_route, headers=accountant).json() if row['id'] == 'demo-client')
    assert counts == {'pending': 1, 'flagged': 2, 'approved': 11}


def test_linked_accountant_can_publish_an_editable_summary(api):
    repo = api.app.state.firebase
    accountant, client = token('accountant@insight.test'), token('client@insight.test')
    payload = {'clientId': 'demo-client', 'period': REPORT['period'], 'text': 'Edited November summary.',
               'feedback': 'Keep transport receipts for next month.'}
    assert api.post('/summaries', headers=client, json=payload).status_code == 403
    assert api.post('/summaries', headers=accountant, json=payload | {'clientId': 'unlinked'}).status_code == 403
    assert api.post('/summaries', headers=accountant, json=payload | {'text': ' '}).status_code == 422
    published = api.post('/summaries', headers=accountant, json=payload)
    assert published.status_code == 201
    summary = published.json()
    assert summary['text'] == payload['text'] and summary['accountantId'] == 'demo-accountant'
    record = repo.db.document(f'clients/demo-client/summaries/{summary["id"]}').get().to_dict()
    assert record['period'] == payload['period'] and record['readAt'] is None
    events = [row.to_dict() for row in repo.db.collection('users/demo-client/notifications').stream()]
    assert any(row['kind'] == 'summary_published' and row['entityId'] == summary['id'] for row in events)


def test_demo_sender_creates_a_private_draft_and_recipient_alert(api):
    repo = api.app.state.firebase
    accountant = token('accountant@insight.test')
    lina = token('client@insight.test')
    amine = token('amine@insight.test')
    recipient = 'sample-amine-gharbi'
    path = f'/demo/clients/{recipient}/sms'
    payload = {'text': SMS[1]['text']}
    assert api.post(path, headers=lina, json=payload).status_code == 403
    assert api.post('/demo/clients/unlinked/sms', headers=accountant, json=payload).status_code == 403
    sent = api.post(path, headers=accountant, json=payload)
    assert sent.status_code == 201, sent.text
    entry_id = sent.json()['entryId']
    draft = repo.transactions(recipient).document(entry_id).get().to_dict()
    assert draft['rawSource'] == {'kind': 'sms', 'text': payload['text']}
    assert draft['status'] == 'pending_client' and draft['amount'] == '12.99'
    assert not repo.submissions(recipient).document(entry_id).get().exists
    assert not repo.transactions('demo-client').document(entry_id).get().exists
    event = repo.db.document(f'users/{recipient}/notifications/{entry_id}').get().to_dict()
    assert (event['kind'], event['recipientId'], event['entityId'], event['readAt']) == ('sms_received', recipient, entry_id, None)
    assert api.post(f'/notifications/{entry_id}/read', headers=lina).status_code == 404
    assert api.post(f'/notifications/{entry_id}/read', headers=amine).status_code == 204
