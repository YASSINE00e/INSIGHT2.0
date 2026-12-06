import logging
from datetime import UTC, datetime
from hashlib import sha256

import httpx
from firebase_admin import firestore
from google.api_core.exceptions import GoogleAPIError
from google.auth.exceptions import GoogleAuthError
from google.cloud.firestore_v1.base_query import FieldFilter

from .config import Settings
from .firebase import Firebase
from .models import NotificationEvent

EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send'
logger = logging.getLogger(__name__)


class Notifications:
    def __init__(self, repo: Firebase, settings: Settings, http: httpx.Client):
        self.repo, self.settings, self.http = repo, settings, http

    def _device(self, token: str):
        return self.repo.db.collection('pushTokens').document(sha256(token.encode('ascii')).hexdigest())

    def bind_device(self, uid: str, token: str):
        self._device(token).set({'recipientId': uid, 'token': token, 'updatedAt': datetime.now(UTC)}, timeout=8)

    def remove_device(self, uid: str, token: str):
        ref = self._device(token)

        @firestore.transactional
        def apply(tx):
            current = ref.get(transaction=tx).to_dict() or {}
            if current.get('recipientId') == uid:
                tx.delete(ref)

        apply(self.repo.db.transaction())

    def mark_read(self, uid: str, event_id: str) -> bool:
        ref = self.repo.db.document(f'users/{uid}/notifications/{event_id}')

        @firestore.transactional
        def apply(tx):
            event = ref.get(transaction=tx).to_dict() or {}
            if event.get('recipientId') != uid:
                return False
            if event.get('readAt') is None:
                tx.update(ref, {'readAt': datetime.now(UTC)})
            return True

        return apply(self.repo.db.transaction())

    def push(self, event: NotificationEvent):
        if not self.settings.expo_push_enabled:
            return
        try:
            results = self.repo.db.collection('pushTokens').where(filter=FieldFilter('recipientId', '==', event.recipient_id))
            tokens = [item.to_dict()['token'] for item in results.limit(32).stream(timeout=5)]
            if not tokens:
                return
            # No merchant, amount, comment, or report text is sent through Expo.
            messages = [{'to': token, 'title': 'INSIGHT', 'body': 'You have a new accounting update.',
                         'channelId': 'accounting', 'data': {'eventId': event.id}} for token in tokens]
            secret = self.settings.expo_push_access_token.get_secret_value()
            headers = {'Authorization': f'Bearer {secret}'} if secret else {}
            response = self.http.post(EXPO_PUSH_URL, json=messages, headers=headers, timeout=5)
            response.raise_for_status()
            tickets = response.json()['data']
            if not isinstance(tickets, list) or len(tickets) != len(tokens):
                raise ValueError('Unexpected Expo ticket count')
            for token, ticket in zip(tokens, tickets, strict=True):
                if ticket.get('status') == 'error':
                    if (ticket.get('details') or {}).get('error') == 'DeviceNotRegistered':
                        self.remove_device(event.recipient_id, token)
                    else:
                        logger.warning('Expo rejected a push ticket; the in-app event remains available.')
        except (httpx.HTTPError, GoogleAPIError, GoogleAuthError, ValueError, KeyError, TypeError, AttributeError) as exc:
            logger.warning('Push delivery failed (%s); the in-app event remains available.', type(exc).__name__)
