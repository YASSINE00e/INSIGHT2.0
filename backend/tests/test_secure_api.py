import json
import os
from base64 import b64decode
from datetime import UTC, datetime
from secrets import token_bytes

import httpx
import pytest
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi.testclient import TestClient
from firebase_admin import auth
from pydantic import SecretStr

from app.exchange import PAYLOAD_FIELDS, b64, submission_aad
from app.main import create_app
from app.models import NotificationEvent
from app.notifications import EXPO_PUSH_URL, Notifications
from app.seed import DEMO_PASSWORD, seed
from test_firebase_api import token
from test_processing import DEMO_RECEIPTS, SMS, llm_config

pytestmark = pytest.mark.skipif(os.getenv('INSIGHT_TEST_FIREBASE') != '1', reason='Run with Firebase emulators')


@pytest.fixture(scope='module')
def secured():
    settings = llm_config(False).model_copy(update={'link_key_wrapping_key': SecretStr(b64(token_bytes(32)))})
    with TestClient(create_app(settings)) as client:
        seed(client.app.state.firebase)
        yield client


def confirm(api, headers, path, entry, amount=None):
    fields = {key: entry[key] for key in ('date', 'time', 'amount', 'currency', 'direction', 'merchant', 'category')}
    if amount:
        fields['amount'] = amount
    response = api.patch(path, headers=headers, json={'action': 'confirm', 'fields': fields})
    assert response.status_code == 200, response.text
    return response.json()


def seal(context, entry, *, amount=None):
    fields = {name: entry[name] for name in PAYLOAD_FIELDS}
    if amount:
        fields['amount'] = amount
    nonce = token_bytes(12)
    ciphertext = AESGCM(b64decode(context['key'])).encrypt(nonce, json.dumps(fields).encode(), submission_aad(
        context['clientId'], context['accountantId'], entry['id'], context['revision'], context['keyVersion']))
    return {name: context[name] for name in ('accountantId', 'revision', 'keyVersion')} | {
        'nonce': b64(nonce), 'ciphertext': b64(ciphertext),
    }


def test_encrypted_submission_resubmission_and_role_bound_key(secured):
    api = secured
    repo = api.app.state.firebase
    client, accountant = token('client@insight.test'), token('accountant@insight.test')
    sms = api.post('/sms/parse', headers=client, json={'text': SMS[0]['text']}).json()['transaction']
    entry_id = sms['id']
    path = f'/transactions/{entry_id}'
    prepare = path + '/delivery-key'
    submit = path + '/submit'
    review_source = f'/accountant/clients/demo-client/submissions/{entry_id}/source'
    assert api.get(review_source, headers=accountant, params={'revision': 1}).status_code == 404
    assert api.post(prepare, headers=client).status_code == 409
    assert api.post(prepare, headers=accountant).status_code == 403
    reviewed = confirm(api, client, path, sms)
    assert api.get(review_source, headers=accountant, params={'revision': 1}).status_code == 404
    key_response = api.post(prepare, headers=client)
    assert key_response.status_code == 200, key_response.text
    assert key_response.headers['cache-control'] == 'no-store'
    context = key_response.json()
    assert context['revision'] == 1 and len(b64decode(context['key'])) == 32
    stored_key = repo.db.document(f'linkKeys/demo-client/versions/{context["keyVersion"]}').get().to_dict()
    assert stored_key['wrappedKey'] != context['key'] and 'key' not in stored_key
    key_path = f'/accountant/clients/demo-client/keys/{context["keyVersion"]}'
    assert api.get(key_path, headers=client).status_code == 403
    assert api.get(key_path.replace('demo-client', 'unlinked'), headers=accountant).status_code == 403
    assert api.get(key_path, headers=accountant).json()['key'] == context['key']
    assert api.post(submit, headers=client, json=seal(context, reviewed, amount='14.200')).status_code == 422
    first = seal(context, reviewed) | {'shareSource': True}
    corrupted = bytearray(b64decode(first['ciphertext']))
    corrupted[-1] ^= 1
    assert api.post(submit, headers=client, json=first | {'ciphertext': b64(corrupted)}).status_code == 422
    result = api.post(submit, headers=client, json=first)
    assert result.status_code == 200, result.text
    assert api.post(submit, headers=client, json=first).json()['revision'] == 1
    ref = repo.submissions('demo-client').document(entry_id)
    stored = ref.get().to_dict()
    assert stored['ciphertext'] == first['ciphertext'] and 'rawSource' not in stored
    assert PAYLOAD_FIELDS.isdisjoint(stored) and 'demoPreview' not in stored
    assert stored['shareSource'] is True
    assert api.get(review_source, params={'revision': 1}).status_code == 401
    assert api.get(review_source, headers=client, params={'revision': 1}).status_code == 403
    source = api.get(review_source, headers=accountant, params={'revision': 1})
    assert source.status_code == 200
    assert source.json() == {'kind': 'sms', 'text': SMS[0]['text']}
    assert source.headers['cache-control'] == 'no-store'

    decision = f'/accountant/clients/demo-client/submissions/{entry_id}/decision'
    flagged = api.post(decision, headers=accountant, json={'action': 'flag', 'reason': 'wrong', 'comment': 'Correct the amount.', 'expectedRevision': 1})
    assert flagged.json()['status'] == 'flagged'
    reviewed = confirm(api, client, path, reviewed, '43.500')
    second_key = api.post(prepare, headers=client).json()
    assert second_key['keyVersion'] == context['keyVersion'] and second_key['revision'] == 2
    changed = seal(second_key, reviewed) | {'shareSource': True}
    assert api.post(submit, headers=client, json=changed).json()['revision'] == 2
    assert first['nonce'] != changed['nonce']
    assert api.get(review_source, headers=accountant, params={'revision': 1}).status_code == 409
    assert api.get(review_source, headers=accountant, params={'revision': 2}).json() == source.json()
    assert api.post(decision, headers=accountant, json={'action': 'approve', 'expectedRevision': 1}).status_code == 409
    assert api.post(decision, headers=accountant, json={'action': 'approve', 'expectedRevision': 2}).json()['status'] == 'approved'

    uid, email = 'other-accountant-step5', 'other-accountant-step5@insight.test'
    auth.create_user(uid=uid, email=email, password=DEMO_PASSWORD, app=repo.app)
    repo.db.document(f'users/{uid}').set({'id': uid, 'role': 'accountant', 'displayName': 'Other Accountant', 'createdAt': datetime.now(UTC)})
    other = token(email)
    assert api.get(key_path, headers=other).status_code == 403
    assert api.get(review_source, headers=other, params={'revision': 2}).status_code == 403
    link = repo.db.document('links/demo-client')
    link.update({'accountantId': uid})
    try:
        assert api.get(key_path, headers=accountant).status_code == 403
        assert api.get(key_path, headers=other).status_code == 403
        assert api.get(review_source, headers=accountant, params={'revision': 2}).status_code == 403
        assert api.get(review_source, headers=other, params={'revision': 2}).status_code == 404
        next_entry = api.post('/sms/parse', headers=client, json={'text': SMS[1]['text']}).json()['transaction']
        next_path = f'/transactions/{next_entry["id"]}'
        confirm(api, client, next_path, next_entry)
        rotated = api.post(next_path+'/delivery-key', headers=client).json()
        assert rotated['keyVersion'] != context['keyVersion'] and rotated['key'] != context['key']
    finally:
        link.update({'accountantId': 'demo-accountant', 'keyVersion': context['keyVersion']})


@pytest.mark.parametrize('name,mime,extension,shared', [
    ('receipt-papeterie.jpg', 'image/jpeg', 'jpg', True),
    ('invoice-marche-atlas.pdf', 'application/pdf', 'pdf', True),
    ('receipt-papeterie.jpg', 'image/jpeg', 'jpg', False),
])
def test_review_source_serves_only_shared_original_document_bytes(secured, name, mime, extension, shared):
    client, accountant = token('client@insight.test'), token('accountant@insight.test')
    original = (DEMO_RECEIPTS / name).read_bytes()
    upload = secured.post('/documents/process', headers=client, files={'file': (name, original, mime)})
    assert upload.status_code == 201, upload.text
    draft = upload.json()['transactions'][0]
    path = f'/transactions/{draft["id"]}'
    reviewed = confirm(secured, client, path, draft)
    context = secured.post(path + '/delivery-key', headers=client).json()
    envelope = seal(context, reviewed)
    if shared:
        envelope['shareSource'] = True
    assert secured.post(path + '/submit', headers=client, json=envelope).status_code == 200
    source = secured.get(f'/accountant/clients/demo-client/submissions/{draft["id"]}/source',
                         headers=accountant, params={'revision': 1})
    if not shared:
        assert source.status_code == 404
        return
    assert source.status_code == 200, source.text
    assert source.content == original
    assert source.headers['content-type'] == mime
    assert source.headers['content-disposition'] == f'attachment; filename="original-receipt.{extension}"'
    assert source.headers['cache-control'] == 'no-store'


def test_client_acknowledges_events_and_push_contains_only_the_event_id(secured):
    repo = secured.app.state.firebase
    client, accountant = token('client@insight.test'), token('accountant@insight.test')
    published = secured.post('/summaries', headers=accountant, json={
        'clientId': 'demo-client', 'period': {'startDate': '2026-11-01', 'endDate': '2026-12-01'},
        'text': 'Private financial summary.', 'feedback': 'Private accounting notes.',
    })
    assert published.status_code == 201, published.text
    rows = repo.db.collection('users/demo-client/notifications').stream()
    snapshot = next(row for row in rows if row.get('entityId') == published.json()['id'])
    event = NotificationEvent.model_validate(snapshot.to_dict())
    path = f'/notifications/{event.id}/read'
    assert secured.post(path, headers=accountant).status_code == 403
    assert secured.post('/notifications/nonexistent/read', headers=client).status_code == 404
    assert secured.post(path, headers=client).status_code == 204
    first_read = snapshot.reference.get().get('readAt')
    assert first_read is not None
    assert secured.post(path, headers=client).status_code == 204
    assert snapshot.reference.get().get('readAt') == first_read

    device = {'token': 'ExpoPushToken[INSIGHT_TEST_DEVICE]'}
    assert secured.post('/notifications/devices', headers=accountant, json=device).status_code == 403
    assert secured.post('/notifications/devices', headers=client, json={'token': 'invalid'}).status_code == 422
    assert secured.post('/notifications/devices', headers=client, json=device).status_code == 204
    calls = []

    def provider(request):
        assert str(request.url) == EXPO_PUSH_URL
        body = json.loads(request.content)
        assert body == [{'to': device['token'], 'title': 'Flowy', 'body': 'You have a new accounting update.',
                         'channelId': 'accounting', 'data': {'eventId': event.id}}]
        calls.append(body)
        return httpx.Response(200, json={'data': [{'status': 'error', 'details': {'error': 'DeviceNotRegistered'}}]})

    settings = llm_config(False).model_copy(update={'expo_push_enabled': True})
    with httpx.Client(transport=httpx.MockTransport(provider)) as http:
        notifications = Notifications(repo, settings, http)
        notifications.remove_device('another-client', device['token'])
        notifications.push(event)
        notifications.push(event)  # The invalid token was removed; the event persists independently.
    assert len(calls) == 1 and snapshot.reference.get().exists
    assert secured.post('/notifications/devices/remove', headers=client, json=device).status_code == 204
