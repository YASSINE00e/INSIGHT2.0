import os
import re
from datetime import UTC, datetime
from uuid import uuid4

import firebase_admin
from firebase_admin import auth, credentials, firestore, storage
from google.cloud.firestore_v1.base_query import FieldFilter
from google.cloud.storage import Client as StorageClient
from google.oauth2.credentials import Credentials

from .config import Settings
from .models import (
    Confidence, Document, DraftUpdate, Link, LinkedClient, NotificationEvent,
    ReviewCounts, ReviewDecision, ReviewResult, SmsSource, Summary, SummaryPublish, Transaction, User,
)
from .normalization import duplicate_key


class DraftLocked(Exception):
    pass


class LinkDenied(Exception):
    pass


class EmulatorCredentials(credentials.Base):
    def get_credential(self):
        return Credentials(token='owner')  # Local Firebase emulator admin sentinel.


def _record(model: User | Link | Document | Transaction | Summary | NotificationEvent) -> dict:
    data = model.model_dump(mode='json', by_alias=True)
    # Store actual Firestore timestamps while keeping date-only/time-only strings.
    data['createdAt'] = model.created_at
    if isinstance(model, (Document, Transaction)):
        data['updatedAt'] = model.updated_at
    return data


class Firebase:
    def __init__(self, settings: Settings):
        self.emulator = settings.emulator
        if settings.emulator:
            os.environ['FIREBASE_AUTH_EMULATOR_HOST'] = settings.firebase_auth_emulator_host
            os.environ['FIRESTORE_EMULATOR_HOST'] = settings.firestore_emulator_host
            credential = EmulatorCredentials()
        else:
            credential = (credentials.Certificate(str(settings.google_application_credentials))
                          if settings.google_application_credentials else credentials.ApplicationDefault())
        self.app = firebase_admin.initialize_app(credential, {
            'projectId': settings.firebase_project_id, 'storageBucket': settings.firebase_storage_bucket,
            'httpTimeout': 10,
        }, name=f'insight-{uuid4()}')
        self.db = firestore.client(app=self.app)
        if settings.emulator:
            self.bucket = StorageClient(
                project=settings.firebase_project_id, credentials=credential.get_credential(),
                client_options={'api_endpoint': f'http://{settings.firebase_storage_emulator_host}'},
            ).bucket(settings.firebase_storage_bucket)
        else:
            self.bucket = storage.bucket(app=self.app)

    def close(self):
        self.db.close()
        firebase_admin.delete_app(self.app)

    def verify(self, token: str) -> str:
        return auth.verify_id_token(token, app=self.app, check_revoked=True)['uid']

    def user(self, uid: str) -> User | None:
        result = self.db.collection('users').document(uid).get(timeout=8)
        return User.model_validate(result.to_dict()) if result.exists else None

    def link(self, client_id: str) -> Link | None:
        result = self.db.collection('links').document(client_id).get(timeout=8)
        return Link.model_validate(result.to_dict()) if result.exists else None

    def transactions(self, client_id: str):
        return self.db.collection('clients').document(client_id).collection('transactions')

    def submissions(self, client_id: str):
        return self.db.collection('clients').document(client_id).collection('submissions')

    def _require_link(self, client_id: str, accountant_id: str, tx=None):
        ref = self.db.collection('links').document(client_id)
        snapshot = ref.get(transaction=tx, timeout=8)
        link = snapshot.to_dict() or {}
        if link.get('clientId') != client_id or link.get('accountantId') != accountant_id or link.get('active') is not True:
            raise LinkDenied

    def linked_clients(self, accountant_id: str) -> list[LinkedClient]:
        links = self.db.collection('links').where(filter=FieldFilter('accountantId', '==', accountant_id))
        links = links.where(filter=FieldFilter('active', '==', True))
        clients = []
        for snapshot in links.stream(timeout=8):
            if snapshot.to_dict().get('clientId') != snapshot.id:
                continue
            user = self.user(snapshot.id)
            if not user or user.id != snapshot.id or user.role != 'client':
                continue
            counts = {'pending': 0, 'flagged': 0, 'approved': 0}
            rows = self.submissions(user.id).where(filter=FieldFilter('accountantId', '==', accountant_id)).select(['status'])
            for row in rows.stream(timeout=8):
                status = row.to_dict().get('status')
                key = 'pending' if status == 'sent' else status
                if key in counts:
                    counts[key] += 1
            clients.append(LinkedClient(id=user.id, display_name=user.display_name, counts=ReviewCounts(**counts)))
        return sorted(clients, key=lambda client: (client.display_name.casefold(), client.id))

    def _event(self, tx, event: NotificationEvent):
        ref = self.db.document(f'users/{event.recipient_id}/notifications/{event.id}')
        tx.create(ref, _record(event))

    def review_source(self, client_id: str, accountant_id: str, entry_id: str, revision: int) -> SmsSource | Document | None:
        @firestore.transactional
        def read(tx):
            self._require_link(client_id, accountant_id, tx)
            row = self.submissions(client_id).document(entry_id).get(transaction=tx).to_dict() or {}
            if (row.get('clientId') != client_id or row.get('accountantId') != accountant_id
                or row.get('status') not in ('sent', 'flagged', 'approved')):
                return None
            if row.get('revision') != revision:
                raise DraftLocked
            if row.get('shareSource') is not True:
                return None

            # The capture's original is fixed for the entry, including corrected revisions.
            draft = self.transactions(client_id).document(entry_id).get(transaction=tx).to_dict() or {}
            source = draft.get('rawSource')
            if draft.get('clientId') != client_id or not isinstance(source, dict) or source.get('kind') != draft.get('source'):
                return None
            if source.get('kind') == 'sms':
                text = source.get('text')
                return SmsSource(text=text) if isinstance(text, str) and text else None
            document_id = source.get('documentId')
            if source.get('kind') != 'upload' or not isinstance(document_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', document_id):
                return None
            directory = f'clients/{client_id}/documents/{document_id}'
            record = self.db.document(directory).get(transaction=tx).to_dict() or {}
            if (record.get('id') != document_id or record.get('clientId') != client_id
                or record.get('storagePath') != f'{directory}/original'):
                return None
            return Document.model_validate(record)

        return read(self.db.transaction(read_only=True))

    def review(self, client_id: str, accountant_id: str, entry_id: str, decision: ReviewDecision) -> tuple[ReviewResult, NotificationEvent | None] | None:
        ref = self.submissions(client_id).document(entry_id)
        draft_ref = self.transactions(client_id).document(entry_id)
        now = datetime.now(UTC)
        event_id = uuid4().hex

        @firestore.transactional
        def apply(tx):
            self._require_link(client_id, accountant_id, tx)
            row = ref.get(transaction=tx).to_dict() or {}
            if row.get('clientId') != client_id or row.get('accountantId') != accountant_id:
                return None
            if row.get('status') != 'sent' or row.get('revision') != decision.expected_revision:
                raise DraftLocked
            draft = draft_ref.get(transaction=tx).to_dict() or {}
            if draft.get('clientId') != client_id or draft.get('status') != 'sent':
                raise DraftLocked
            result = ReviewResult(id=entry_id, revision=decision.expected_revision,
                                  status='approved' if decision.action == 'approve' else 'flagged',
                                  accountant_comment=decision.comment, flag_reason=decision.reason, updated_at=now)
            fields = {'status': result.status, 'accountantComment': result.accountant_comment, 'updatedAt': now}
            tx.update(ref, fields | {'flagReason': result.flag_reason})
            tx.update(draft_ref, fields)
            event = None
            if result.status == 'flagged':
                event = NotificationEvent(id=event_id, recipient_id=client_id, kind='transaction_flagged',
                                          entity_id=entry_id, created_at=now)
                self._event(tx, event)
            return result, event

        return apply(self.db.transaction())

    def publish_summary(self, accountant_id: str, request: SummaryPublish) -> tuple[Summary, NotificationEvent]:
        summary = Summary(id=uuid4().hex, accountant_id=accountant_id, created_at=datetime.now(UTC),
                          **request.model_dump())
        event_id = uuid4().hex

        @firestore.transactional
        def apply(tx):
            self._require_link(summary.client_id, accountant_id, tx)
            ref = self.db.document(f'clients/{summary.client_id}/summaries/{summary.id}')
            tx.create(ref, _record(summary))
            event = NotificationEvent(id=event_id, recipient_id=summary.client_id, kind='summary_published',
                                      entity_id=summary.id, created_at=summary.created_at)
            self._event(tx, event)
            return summary, event

        return apply(self.db.transaction())

    def find_duplicate(self, client_id: str, key: str | None) -> str | None:
        if not key:
            return None
        matches = self.transactions(client_id).where(filter=FieldFilter('duplicateKey', '==', key)).limit(10)
        return next((snap.id for snap in matches.stream(timeout=8) if snap.get('status') != 'rejected'), None)

    def save(self, transaction: Transaction, key: str | None, document: Document | None = None):
        ref = self.transactions(transaction.client_id).document(transaction.id)
        record = _record(transaction) | {'duplicateKey': key}
        if document is None:
            ref.create(record, timeout=8)
        else:
            doc_ref = self.db.collection('clients').document(document.client_id).collection('documents').document(document.id)
            batch = self.db.batch()
            batch.create(ref, record)
            batch.create(doc_ref, _record(document))
            batch.commit(timeout=8)

    def save_demo_sms(self, transaction: Transaction, key: str | None, accountant_id: str):
        if not self.emulator:
            raise LinkDenied
        client_id = transaction.client_id
        ref = self.transactions(client_id).document(transaction.id)

        @firestore.transactional
        def apply(tx):
            self._require_link(client_id, accountant_id, tx)
            owner = self.db.collection('users').document(client_id).get(transaction=tx).to_dict() or {}
            if owner.get('id') != client_id or owner.get('role') != 'client':
                raise LinkDenied
            tx.create(ref, _record(transaction) | {'duplicateKey': key})
            self._event(tx, NotificationEvent(id=transaction.id, recipient_id=client_id, kind='sms_received',
                                              entity_id=transaction.id, created_at=transaction.created_at))

        apply(self.db.transaction())

    def upload_original(self, document: Document, data: bytes, mime: str):
        self.bucket.blob(document.storage_path).upload_from_string(data, content_type=mime, timeout=10)

    def update_draft(self, client_id: str, entry_id: str, payload: DraftUpdate) -> Transaction | None:
        ref = self.transactions(client_id).document(entry_id)

        @firestore.transactional
        def apply(tx):
            snapshot = ref.get(transaction=tx)
            if not snapshot.exists:
                return None
            record = snapshot.to_dict()
            old_key = record.pop('duplicateKey', None)
            current = Transaction.model_validate(record)
            if current.client_id != client_id or current.status not in ('pending_client', 'confirmed', 'flagged'):
                raise DraftLocked
            updates = {}
            if payload.fields and payload.action != 'reject':
                updates = payload.fields.model_dump()
                # An incomplete save doesn't verify unchanged extracted values.
                updates['confidence'] = Confidence(**{
                    field: 0 if value is None else 1 if payload.action == 'confirm' or value != getattr(current, field)
                    else getattr(current.confidence, field)
                    for field, value in updates.items()
                })
            status = {'confirm': 'confirmed', 'reject': 'rejected'}.get(
                payload.action, 'flagged' if current.status == 'flagged' else 'pending_client')
            updated = current.model_copy(update={**updates, 'status': status, 'updated_at': datetime.now(UTC)})
            key = duplicate_key(updated)
            if key != old_key:
                updated = updated.model_copy(update={'duplicate_of': None})
            tx.set(ref, _record(updated) | {'duplicateKey': key})
            return updated

        return apply(self.db.transaction())

    def mark_summary_read(self, client_id: str, summary_id: str) -> bool:
        ref = self.db.collection('clients').document(client_id).collection('summaries').document(summary_id)

        @firestore.transactional
        def apply(tx):
            snapshot = ref.get(transaction=tx)
            if not snapshot.exists:
                return False
            if snapshot.to_dict().get('readAt') is None:
                tx.update(ref, {'readAt': datetime.now(UTC)})
            return True

        return apply(self.db.transaction())
