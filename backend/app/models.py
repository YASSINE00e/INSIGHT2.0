from datetime import date as LocalDate, datetime, time as LocalTime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from pydantic.alias_generators import to_camel

Role = Literal['client', 'accountant']
Currency = Literal['TND', 'EUR', 'USD']
Category = Literal['food', 'transport', 'utilities', 'supplies', 'other']
Direction = Literal['expense', 'income']
Status = Literal['pending_client', 'confirmed', 'sent', 'approved', 'flagged', 'rejected']
ReviewStatus = Literal['sent', 'approved', 'flagged']
FlagReason = Literal['wrong', 'missing']
Score = Annotated[float, Field(ge=0, le=1)]
Identifier = Annotated[str, StringConstraints(pattern=r'^[A-Za-z0-9_-]{1,128}$')]
MinorUnits = Annotated[int, Field(strict=True, ge=0, le=10**14)]
SCALE = {'TND': 3, 'EUR': 2, 'USD': 2}


class Contract(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra='forbid')


class User(Contract):
    id: str
    role: Role
    display_name: str
    created_at: datetime


class Link(Contract):
    client_id: str
    accountant_id: str
    active: bool
    created_at: datetime
    key_version: Identifier | None = None


class Confidence(Contract):
    date: Score = 0
    time: Score = 0
    amount: Score = 0
    currency: Score = 0
    direction: Score = 0
    merchant: Score = 0
    category: Score = 0


class EntryValues(Contract):
    date: LocalDate | None = None
    time: LocalTime | None = None
    amount: Annotated[str, StringConstraints(pattern=r'^\d{1,10}(?:\.\d{1,3})?$')] | None = None
    currency: Currency | None = None
    direction: Direction | None = None
    merchant: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)] | None = None
    category: Category | None = None

    @model_validator(mode='after')
    def validate_amount(self):
        if self.amount and (Decimal(self.amount) <= 0 or (
            self.currency and len(self.amount.partition('.')[2]) != SCALE[self.currency]
        )):
            raise ValueError('Amount must be positive and use the currency minor-unit scale')
        return self


class FinancialFields(EntryValues):
    confidence: Confidence = Field(default_factory=Confidence)


class DraftUpdate(Contract):
    action: Literal['save', 'confirm', 'reject']
    fields: EntryValues | None = None

    @model_validator(mode='after')
    def check_fields(self):
        if self.action != 'reject' and self.fields is None:
            raise ValueError('Edited fields are required')
        if self.action == 'confirm':
            required = ('date', 'amount', 'currency', 'direction', 'merchant', 'category')
            if missing := [key for key in required if getattr(self.fields, key) is None]:
                raise ValueError(f'Complete these fields before confirming: {", ".join(missing)}')
        return self


class ReviewCounts(Contract):
    pending: int = 0
    flagged: int = 0
    approved: int = 0


class LinkedClient(Contract):
    id: str
    display_name: str
    counts: ReviewCounts


class ReviewDecision(Contract):
    action: Literal['approve', 'flag']
    expected_revision: Annotated[int, Field(strict=True, ge=1)]
    reason: FlagReason | None = None
    comment: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)] | None = None

    @model_validator(mode='after')
    def check_flag(self):
        if self.action == 'flag' and (not self.reason or not self.comment):
            raise ValueError('Add a reason and a comment when requesting a correction')
        if self.action == 'approve' and (self.reason is not None or self.comment is not None):
            raise ValueError('An approval cannot include a correction request')
        return self


class ReviewResult(Contract):
    id: str
    status: ReviewStatus
    revision: int
    accountant_comment: str | None = None
    flag_reason: FlagReason | None = None
    updated_at: datetime


class LinkKey(Contract):
    key_version: Identifier
    key: str


class DeliveryKey(LinkKey):
    client_id: Identifier
    accountant_id: Identifier
    revision: Annotated[int, Field(strict=True, ge=1, le=2**31 - 1)]


class SubmissionEnvelope(Contract):
    accountant_id: Identifier
    revision: Annotated[int, Field(strict=True, ge=1, le=2**31 - 1)]
    key_version: Identifier
    nonce: Annotated[str, StringConstraints(pattern=r'^[A-Za-z0-9+/]{16}$')]
    ciphertext: Annotated[str, StringConstraints(min_length=24, max_length=11000, pattern=r'^[A-Za-z0-9+/]+={0,2}$')]
    share_source: Annotated[bool, Field(strict=True)] = False


class SmsSource(Contract):
    kind: Literal['sms'] = 'sms'
    text: str


class UploadSource(Contract):
    kind: Literal['upload'] = 'upload'
    document_id: str


class Transaction(FinancialFields):
    id: str
    client_id: str
    source: Literal['sms', 'upload']
    raw_source: Annotated[SmsSource | UploadSource, Field(discriminator='kind')]
    status: Status = 'pending_client'
    accountant_comment: str | None = None
    duplicate_of: str | None = None
    created_at: datetime
    updated_at: datetime


class Document(Contract):
    id: str
    client_id: str
    storage_path: str
    type: Literal['pdf', 'image']
    processing_status: Literal['queued', 'processing', 'complete', 'failed']
    created_at: datetime
    updated_at: datetime


class SmsInput(Contract):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=2000)]


class SmsResult(Contract):
    transaction: Transaction
    warnings: list[str]


class DemoSmsReceipt(Contract):
    entry_id: Identifier


class DocumentResult(Contract):
    document: Document
    transactions: list[Transaction]
    warnings: list[str]


class Period(Contract):
    start_date: LocalDate
    end_date: LocalDate

    @model_validator(mode='after')
    def check_dates(self):
        if self.end_date <= self.start_date:
            raise ValueError('endDate must be after startDate (exclusive end date)')
        return self


class Aggregate(Contract):
    currency: Currency
    approved_count: Annotated[int, Field(strict=True, ge=1, le=1_000_000)]
    expense_minor: MinorUnits
    income_minor: MinorUnits
    categories: dict[Category, MinorUnits] = Field(default_factory=dict)

    @model_validator(mode='after')
    def check_breakdown(self):
        if sum(self.categories.values()) > self.expense_minor:
            raise ValueError('Category spending cannot exceed total expenses')
        if self.expense_minor + self.income_minor == 0:
            raise ValueError('Approved aggregates must include a nonzero amount')
        return self


class SummaryRequest(Contract):
    client_id: Identifier
    period: Period
    aggregates: Annotated[list[Aggregate], Field(min_length=1, max_length=3)]

    @model_validator(mode='after')
    def unique_currencies(self):
        if len({item.currency for item in self.aggregates}) != len(self.aggregates):
            raise ValueError('Use exactly one aggregate per included currency')
        return self


class SummaryContent(Contract):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=3000)]
    feedback: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1500)]


class SummaryDraft(SummaryContent):
    generator: Literal['llm', 'template']
    warnings: list[str] = Field(default_factory=list)


class SummaryPublish(SummaryContent):
    client_id: Identifier
    period: Period


class Summary(Contract):
    id: str
    client_id: str
    accountant_id: str
    period: Period
    text: str
    feedback: str
    created_at: datetime
    read_at: datetime | None = None


class NotificationEvent(Contract):
    id: str
    recipient_id: str
    kind: Literal['transaction_flagged', 'summary_published', 'sms_received']
    entity_id: str
    created_at: datetime
    read_at: datetime | None = None


class PushDevice(Contract):
    token: Annotated[str, StringConstraints(max_length=255, pattern=r'^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{8,220}\]$')]
