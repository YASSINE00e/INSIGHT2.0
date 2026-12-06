"""Provision emulator-only demo accounts and optional app fixtures."""

from argparse import ArgumentParser
from datetime import UTC, date, datetime

from firebase_admin import auth

from .config import Settings
from .firebase import Firebase, _record
from .models import Confidence, Link, Period, SmsSource, Summary, Transaction, UploadSource, User

DEMO_PASSWORD = 'insight-local-demo'  # Public, emulator-only fixture.
SAMPLE_CLIENTS = (
    # Keep the first account's ID so reseeding preserves its existing records.
    ('demo-client', 'client@insight.test', 'Lina Ben Salem'),
    ('sample-amine-gharbi', 'amine@insight.test', 'Amine Gharbi'),
    ('sample-ines-mansouri', 'ines@insight.test', 'Inès Mansouri'),
    ('sample-mariem-haddad', 'mariem@insight.test', 'Mariem Haddad'),
    ('sample-youssef-trabelsi', 'youssef@insight.test', 'Youssef Trabelsi'),
)
DEMO_USERS = tuple((*client, 'client') for client in SAMPLE_CLIENTS) + (
    ('demo-accountant', 'accountant@insight.test', 'Demo Accountant', 'accountant'),
)


def seed(firebase: Firebase):
    if not firebase.emulator:
        raise RuntimeError('Sample accounts are restricted to demo emulators.')
    now = datetime.now(UTC)
    for uid, email, name, role in DEMO_USERS:
        try:
            account = auth.get_user(uid, app=firebase.app)
        except auth.UserNotFoundError:
            auth.create_user(uid=uid, email=email, password=DEMO_PASSWORD, display_name=name, app=firebase.app)
        else:
            if account.display_name != name:
                auth.update_user(uid, display_name=name, app=firebase.app)
        profile = firebase.db.collection('users').document(uid)
        previous = profile.get().to_dict() or {}
        user = User(id=uid, display_name=name, role=role, created_at=previous.get('createdAt') or now)
        profile.set(_record(user))
    for uid, _, _ in SAMPLE_CLIENTS:
        link = Link(client_id=uid, accountant_id='demo-accountant', active=True, created_at=now)
        ref = firebase.db.collection('links').document(uid)
        if not ref.get().exists:
            ref.create(_record(link))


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


def seed_accountant_fixtures(firebase: Firebase):
    if not firebase.emulator:
        raise RuntimeError('Synthetic submission previews are restricted to demo emulators.')
    now = datetime.now(UTC)
    client_id, accountant_id = 'demo-client', 'demo-accountant'
    rows = [
        (-2, 'approved', 'TND', 'Café Jasmin', 'food', '84.500', 'expense', 'sms'),
        (-2, 'approved', 'TND', 'City Taxi', 'transport', '105.700', 'expense', 'upload'),
        (-2, 'approved', 'TND', 'Studio Invoice', 'other', '730.000', 'income', 'sms'),
        (-1, 'approved', 'TND', 'Médina Office', 'supplies', '214.200', 'expense', 'upload'),
        (-1, 'approved', 'TND', 'Café Jasmin', 'food', '43.250', 'expense', 'sms'),
        (-1, 'approved', 'TND', 'Studio Invoice', 'other', '595.000', 'income', 'sms'),
        (0, 'approved', 'TND', 'STEG', 'utilities', '124.950', 'expense', 'upload'),
        (0, 'approved', 'TND', 'Studio Invoice', 'other', '820.000', 'income', 'sms'),
        (-1, 'approved', 'EUR', 'Rail Pass', 'transport', '32.50', 'expense', 'upload'),
        (0, 'approved', 'EUR', 'Office Supply', 'supplies', '54.10', 'expense', 'sms'),
        (0, 'sent', 'TND', 'Atlas Grocer', 'food', '48.750', 'expense', 'upload'),
        (0, 'sent', 'TND', 'Metro Parking', 'transport', '12.500', 'expense', 'sms'),
        (0, 'sent', 'EUR', 'Harbor Coffee', 'food', '20.90', 'expense', 'sms'),
        (0, 'flagged', 'TND', 'Central Station', 'transport', '29.000', 'expense', 'upload'),
    ]
    for number, (offset, status, currency, merchant, category, amount, direction, source) in enumerate(rows, 1):
        identifier = f'demo-submission-{number:02d}'
        submission = firebase.submissions(client_id).document(identifier)
        if submission.get().exists:
            continue
        year, month = divmod(now.year * 12 + now.month - 1 + offset, 12)
        booked = date(year, month + 1, min(3 + number, now.day) if offset == 0 else 3 + number)
        raw = (SmsSource(text=f'Demo bank: {direction.title()} of {currency} {amount} at {merchant} on {booked}.')
               if source == 'sms' else UploadSource(document_id=f'fixture-receipt-{number:02d}'))
        comment = 'Please verify the amount against the original receipt.' if status == 'flagged' else None
        confidence = Confidence(date=.96, amount=.96 if number != 12 else .62, currency=.99, direction=.94,
                                merchant=.88, category=.83)
        entry = Transaction(id=identifier, client_id=client_id, source=source, date=booked, amount=amount,
                            currency=currency, direction=direction, merchant=merchant, category=category,
                            raw_source=raw, status=status, accountant_comment=comment,
                            confidence=confidence, created_at=now, updated_at=now)
        draft = _record(entry)
        preview = {key: draft[key] for key in ('date', 'time', 'source', 'amount', 'currency',
                                               'direction', 'merchant', 'category', 'confidence')}
        batch = firebase.db.batch()
        batch.create(firebase.transactions(client_id).document(identifier), draft)
        batch.create(submission, {'id': identifier, 'clientId': client_id, 'accountantId': accountant_id,
                                  'revision': 1, 'status': status, 'accountantComment': comment,
                                  'flagReason': 'wrong' if comment else None, 'createdAt': now,
                                  'updatedAt': now, 'demoPreview': preview})
        batch.commit()


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--mobile-fixtures', action='store_true', help='Add one flagged entry and one published summary')
    parser.add_argument('--accountant-fixtures', action='store_true', help='Add synthetic review records for the accountant workspace')
    args = parser.parse_args()
    settings = Settings()
    if not settings.emulator:
        raise SystemExit('Refusing to seed a real Firebase project.')
    firebase = Firebase(settings)
    try:
        seed(firebase)
        print('Seeded five named clients and their accountant in the Firebase emulators.')
        if args.mobile_fixtures:
            seed_mobile_fixtures(firebase)
            print('Seeded the mobile feedback and summary fixtures.')
        if args.accountant_fixtures:
            seed_accountant_fixtures(firebase)
            print('Seeded synthetic submissions across three months.')
    finally:
        firebase.close()


if __name__ == '__main__':
    main()
