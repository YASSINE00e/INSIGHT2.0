"""Provision only the demo emulator's two Step 2 users and their active link."""

from datetime import UTC, datetime

from firebase_admin import auth

from .config import Settings
from .firebase import Firebase, _record
from .models import Link, User

DEMO_PASSWORD = 'insight-local-demo'  # Public, emulator-only fixture.
DEMO_USERS = (
    ('demo-client', 'client@insight.test', 'Demo Client', 'client'),
    ('demo-accountant', 'accountant@insight.test', 'Demo Accountant', 'accountant'),
)


def seed(firebase: Firebase):
    now = datetime.now(UTC)
    for uid, email, name, role in DEMO_USERS:
        try:
            auth.get_user(uid, app=firebase.app)
        except auth.UserNotFoundError:
            auth.create_user(uid=uid, email=email, password=DEMO_PASSWORD, display_name=name, app=firebase.app)
        user = User(id=uid, display_name=name, role=role, created_at=now)
        firebase.db.collection('users').document(uid).set(_record(user))
    link = Link(client_id='demo-client', accountant_id='demo-accountant', active=True, created_at=now)
    firebase.db.collection('links').document(link.client_id).set(_record(link))


def main():
    settings = Settings()
    if not settings.emulator:
        raise SystemExit('Refusing to seed a real Firebase project.')
    firebase = Firebase(settings)
    try:
        seed(firebase)
        print('Seeded the client and accountant in the Firebase emulators.')
    finally:
        firebase.close()


if __name__ == '__main__':
    main()
