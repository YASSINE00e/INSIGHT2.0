import json
from base64 import b64decode, b64encode
from datetime import UTC, datetime
from secrets import token_bytes
from uuid import uuid4

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from firebase_admin import firestore

from .config import Settings
from .firebase import DraftLocked, Firebase, LinkDenied
from .models import DeliveryKey, LinkKey, ReviewResult, SubmissionEnvelope

PAYLOAD_FIELDS = {'source', 'date', 'time', 'amount', 'currency', 'merchant', 'category', 'direction', 'confidence'}
REQUIRED_FIELDS = PAYLOAD_FIELDS - {'time'}


class ExchangeUnavailable(Exception):
    pass


class InvalidEnvelope(Exception):
    pass


def aad(*parts: str | int) -> bytes:
    return json.dumps(parts, separators=(',', ':'), ensure_ascii=False).encode('utf-8')


def submission_aad(client_id: str, accountant_id: str, entry_id: str, revision: int, version: str) -> bytes:
    return aad('insight.submission.v1', client_id, accountant_id, entry_id, revision, version)


def b64(raw: bytes) -> str:
    return b64encode(raw).decode('ascii')


class Exchange:
    def __init__(self, repo: Firebase, settings: Settings):
        self.repo = repo
        encoded = settings.link_key_wrapping_key.get_secret_value()
        self.wrapper = AESGCM(b64decode(encoded)) if encoded else None

    def _wrapper(self) -> AESGCM:
        if self.wrapper is None:
            raise ExchangeUnavailable
        return self.wrapper

    def _link_ref(self, client_id: str):
        return self.repo.db.collection('links').document(client_id)

    def _key_ref(self, client_id: str, version: str):
        return self.repo.db.document(f'linkKeys/{client_id}/versions/{version}')

    def _read_link(self, client_id: str, tx) -> dict:
        link = self._link_ref(client_id).get(transaction=tx).to_dict() or {}
        if link.get('clientId') != client_id or link.get('active') is not True or not link.get('accountantId'):
            raise LinkDenied
        return link

    def _unwrap(self, client_id: str, accountant_id: str, version: str, record: dict) -> bytes:
        try:
            raw = self._wrapper().decrypt(b64decode(record['nonce'], validate=True),
                                          b64decode(record['wrappedKey'], validate=True),
                                          aad('insight.link-key.v1', client_id, accountant_id, version))
            if len(raw) != 32:
                raise ValueError
            return raw
        except (InvalidTag, ValueError, KeyError, TypeError):
            raise ExchangeUnavailable from None

    def prepare(self, client_id: str, entry_id: str) -> DeliveryKey | None:
        draft_ref = self.repo.transactions(client_id).document(entry_id)
        submission = self.repo.submissions(client_id).document(entry_id)

        @firestore.transactional
        def apply(tx):
            draft = draft_ref.get(transaction=tx).to_dict()
            if not draft or draft.get('clientId') != client_id:
                return None
            if draft.get('status') != 'confirmed':
                raise DraftLocked
            link = self._read_link(client_id, tx)
            accountant_id = link['accountantId']
            prior = submission.get(transaction=tx).to_dict()
            if prior and prior.get('status') != 'flagged':
                raise DraftLocked
            revision = (prior['revision'] if prior else 0) + 1
            version = link.get('keyVersion')
            record = self._key_ref(client_id, version).get(transaction=tx).to_dict() if version else None
            if record and record.get('accountantId') == accountant_id:
                key = self._unwrap(client_id, accountant_id, version, record)
            else:
                key, nonce, version = AESGCM.generate_key(bit_length=256), token_bytes(12), uuid4().hex
                wrapped = self._wrapper().encrypt(nonce, key, aad('insight.link-key.v1', client_id, accountant_id, version))
                tx.create(self._key_ref(client_id, version), {'accountantId': accountant_id, 'nonce': b64(nonce),
                                                             'wrappedKey': b64(wrapped), 'createdAt': datetime.now(UTC)})
                tx.update(self._link_ref(client_id), {'keyVersion': version})
            return DeliveryKey(client_id=client_id, accountant_id=accountant_id, revision=revision,
                               key_version=version, key=b64(key))

        return apply(self.repo.db.transaction())

    def accountant_key(self, client_id: str, accountant_id: str, version: str) -> LinkKey:
        @firestore.transactional
        def apply(tx):
            self.repo._require_link(client_id, accountant_id, tx)
            record = self._key_ref(client_id, version).get(transaction=tx).to_dict()
            if not record or record.get('accountantId') != accountant_id:
                raise LinkDenied
            return LinkKey(key_version=version, key=b64(self._unwrap(client_id, accountant_id, version, record)))

        return apply(self.repo.db.transaction(read_only=True))

    def submit(self, client_id: str, entry_id: str, envelope: SubmissionEnvelope) -> ReviewResult | None:
        draft_ref = self.repo.transactions(client_id).document(entry_id)
        ref = self.repo.submissions(client_id).document(entry_id)
        now = datetime.now(UTC)
        # Older clients do not share originals. Omit the default to preserve replay compatibility.
        metadata = envelope.model_dump(by_alias=True, exclude_defaults=True)

        @firestore.transactional
        def apply(tx):
            draft = draft_ref.get(transaction=tx).to_dict()
            if not draft or draft.get('clientId') != client_id:
                return None
            link = self._read_link(client_id, tx)
            if link.get('accountantId') != envelope.accountant_id or link.get('keyVersion') != envelope.key_version:
                raise DraftLocked
            prior = ref.get(transaction=tx).to_dict()
            if prior and all(prior.get(name) == value for name, value in metadata.items()):
                return ReviewResult.model_validate({name: prior[name] for name in
                    ('id', 'status', 'revision', 'accountantComment', 'flagReason', 'updatedAt')})
            if (draft.get('status') != 'confirmed' or (prior and prior.get('status') != 'flagged')
                or envelope.revision != (prior['revision'] if prior else 0) + 1):
                raise DraftLocked
            record = self._key_ref(client_id, envelope.key_version).get(transaction=tx).to_dict()
            if not record or record.get('accountantId') != envelope.accountant_id:
                raise LinkDenied
            key = self._unwrap(client_id, envelope.accountant_id, envelope.key_version, record)
            self._verify_draft(client_id, entry_id, envelope, key, draft)
            tx.set(ref, metadata | {'id': entry_id, 'clientId': client_id, 'status': 'sent', 'accountantComment': None,
                                   'flagReason': None, 'createdAt': prior['createdAt'] if prior else now, 'updatedAt': now})
            tx.update(draft_ref, {'status': 'sent', 'accountantComment': None, 'updatedAt': now})
            return ReviewResult(id=entry_id, status='sent', revision=envelope.revision, updated_at=now)

        return apply(self.repo.db.transaction())

    @staticmethod
    def _verify_draft(client_id: str, entry_id: str, envelope: SubmissionEnvelope, key: bytes, draft: dict):
        try:
            plain = AESGCM(key).decrypt(b64decode(envelope.nonce, validate=True), b64decode(envelope.ciphertext, validate=True),
                                       submission_aad(client_id, envelope.accountant_id, entry_id,
                                                      envelope.revision, envelope.key_version))
            fields = json.loads(plain.decode('utf-8'))
            expected = {field: draft.get(field) for field in PAYLOAD_FIELDS}
            if (any(expected[field] is None for field in REQUIRED_FIELDS) or fields != expected
                or any(type(score) not in (int, float) for score in fields['confidence'].values())):
                raise InvalidEnvelope
        except (InvalidTag, ValueError, TypeError, AttributeError):
            raise InvalidEnvelope from None
