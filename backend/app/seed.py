"""Provision emulator-only demo accounts and optional mobile screen fixtures."""

from argparse import ArgumentParser
from datetime import UTC, date, datetime

from firebase_admin import auth

from .config import Settings
from .firebase import Firebase, _record
from .models import Confidence, Link, Period, SmsSource, Summary, Transaction, User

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


def seed_mobile_fixtures(firebase: Firebase):
    now = datetime.now(UTC)
    entry = Transaction(
        id='demo-returned-entry', client_id='demo-client', source='sms',
        date=date(2026, 11, 12), amount='22.10', currency='EUR', direction='expense',
        merchant='Demo Taxi', category='transport', status='flagged', confidence=Confidence(amount=.52, merchant=.96),
        raw_source=SmsSource(text='Demo Bank: Payment of EUR 24.10 at Demo Taxi on 2026-11-12.'),
        accountant_comment='Please correct the amount to 24.10 EUR using the bank alert.', created_at=now, updated_at=now,
    )
    summary = Summary(
        id='demo-monthly-summary', client_id='demo-client', accountant_id='demo-accountant',
        period=Period(start_date=date(2026, 11, 1), end_date=date(2026, 12, 1)),
        text='Your November review is ready. Transport and supplies account for most recorded spending.',
        feedback='Attach receipts to the transport entries next month so I can reconcile them faster.', created_at=now,
    )
    summary_record = summary.model_dump(mode='json', by_alias=True) | {'createdAt': now}
    entries = [
        (firebase.transactions(entry.client_id).document(entry.id), _record(entry)),
        (firebase.db.document(f'clients/{summary.client_id}/summaries/{summary.id}'), summary_record),
    ]
    for reference, record in entries:
        if not reference.get().exists:
            reference.create(record)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--mobile-fixtures', action='store_true', help='Add one flagged entry and one published summary')
    args = parser.parse_args()
    settings = Settings()
    if not settings.emulator:
        raise SystemExit('Refusing to seed a real Firebase project.')
    firebase = Firebase(settings)
    try:
        seed(firebase)
        print('Seeded the client and accountant in the Firebase emulators.')
        if args.mobile_fixtures:
            seed_mobile_fixtures(firebase)
            print('Seeded the mobile feedback and summary fixtures.')
    finally:
        firebase.close()


if __name__ == '__main__':
    main()
