import logging
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Annotated
from uuid import uuid4

import httpx
from fastapi import BackgroundTasks, Depends, FastAPI, File, HTTPException, Query, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth
from firebase_admin.exceptions import FirebaseError
from google.api_core.exceptions import GoogleAPIError, NotFound
from google.auth.exceptions import GoogleAuthError

from .config import Settings
from .exchange import Exchange, ExchangeUnavailable, InvalidEnvelope
from .firebase import DraftLocked, Firebase, LinkDenied
from .llm import LLM
from .models import (
    DeliveryKey, DemoSmsReceipt, Document, DocumentResult, DraftUpdate, FinancialFields, Identifier, LinkKey, LinkedClient,
    PushDevice, ReviewDecision, ReviewResult, SmsInput, SmsResult, SmsSource, SubmissionEnvelope, Summary, SummaryDraft,
    SummaryPublish, SummaryRequest, Transaction, UploadSource, User,
)
from .normalization import duplicate_key
from .notifications import Notifications
from .ocr import IMAGE_MIME, MAX_UPLOAD, InvalidDocument, OCRUnavailable, scan_document
from .processing import draft_summary, extract

bearer = HTTPBearer(auto_error=False)
logger = logging.getLogger(__name__)


def repository(request: Request) -> Firebase:
    return request.app.state.firebase


def model(request: Request) -> LLM:
    return request.app.state.llm


def key_exchange(request: Request) -> Exchange:
    return request.app.state.exchange


def notifications(request: Request) -> Notifications:
    return request.app.state.notifications


Repo = Annotated[Firebase, Depends(repository)]
Model = Annotated[LLM, Depends(model)]
Secure = Annotated[Exchange, Depends(key_exchange)]
Events = Annotated[Notifications, Depends(notifications)]


def actor(repo: Repo, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> User:
    if not credentials:
        raise HTTPException(401, 'Sign in to continue.', headers={'WWW-Authenticate': 'Bearer'})
    try:
        uid = repo.verify(credentials.credentials)
    except (ValueError, auth.InvalidIdTokenError, auth.UserDisabledError) as exc:
        raise HTTPException(401, 'Invalid or expired sign-in.', headers={'WWW-Authenticate': 'Bearer'}) from exc
    user = repo.user(uid)
    if not user or user.id != uid:
        raise HTTPException(403, 'This account has not been provisioned.')
    return user


def client_only(user: Annotated[User, Depends(actor)]) -> User:
    if user.role != 'client':
        raise HTTPException(403, 'A client account is required.')
    return user


def accountant_only(user: Annotated[User, Depends(actor)]) -> User:
    if user.role != 'accountant':
        raise HTTPException(403, 'An accountant account is required.')
    return user


def new_transaction(
    repo: Firebase, client_id: str, fields: FinancialFields, raw: SmsSource | UploadSource,
    warnings: list[str], now: datetime,
) -> tuple[Transaction, str | None]:
    key = duplicate_key(fields)
    match = repo.find_duplicate(client_id, key)
    if match:
        warnings.append('Possible duplicate. Compare with the earlier entry before confirming.')
    return Transaction(
        **fields.model_dump(), id=uuid4().hex, client_id=client_id, source=raw.kind,
        raw_source=raw, duplicate_of=match, created_at=now, updated_at=now,
    ), key


def prepare_sms(repo: Firebase, client_id: str, text: str, llm: LLM) -> tuple[SmsResult, str | None]:
    fields, warnings = extract(text, 'sms', llm)
    if not any((fields.date, fields.amount, fields.merchant, fields.direction)):
        raise HTTPException(422, 'This does not look like a bank SMS. Paste the full payment message.')
    transaction, key = new_transaction(repo, client_id, fields, SmsSource(text=text), warnings, datetime.now(UTC))
    return SmsResult(transaction=transaction, warnings=warnings), key


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.firebase = Firebase(settings)
        try:
            app.state.exchange = Exchange(app.state.firebase, settings)
            with httpx.Client(timeout=12) as http:
                app.state.llm = LLM(settings, http)
                app.state.notifications = Notifications(app.state.firebase, settings, http)
                yield
        finally:
            app.state.firebase.close()

    app = FastAPI(title='Flowy API', version='1.0.0', lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=[settings.web_origin, settings.mobile_web_origin],
                       allow_methods=['GET', 'POST', 'PATCH'],
                       allow_headers=['Authorization', 'Content-Type'])

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        # Pydantic's input field may contain a bank SMS or a private identifier.
        return JSONResponse(status_code=422, content={'detail': [
            {key: issue[key] for key in ('loc', 'type', 'msg')} for issue in exc.errors()
        ]})

    async def service_error(request, exc):
        logger.warning('Firebase request failed (%s)', type(exc).__name__)
        return JSONResponse(status_code=503, content={'detail': 'A Firebase service is unavailable. Try again.'})

    for error in (FirebaseError, GoogleAPIError, GoogleAuthError):
        app.add_exception_handler(error, service_error)

    @app.exception_handler(LinkDenied)
    async def link_denied(request, exc):
        return JSONResponse(status_code=403, content={'detail': 'You do not have access to this client.'})

    @app.exception_handler(ExchangeUnavailable)
    async def exchange_unavailable(request, exc):
        return JSONResponse(status_code=503, content={'detail': 'Secure delivery is not configured or is unavailable.'})

    @app.exception_handler(InvalidEnvelope)
    async def invalid_envelope(request, exc):
        return JSONResponse(status_code=422, content={'detail': 'The encrypted data did not match the confirmed draft. Reload and retry.'})

    @app.get('/health')
    def health():
        return {'status': 'ok'}

    @app.post('/sms/parse', response_model=SmsResult, status_code=201)
    def parse_message(payload: SmsInput, user: Annotated[User, Depends(client_only)], repo: Repo, llm: Model):
        result, key = prepare_sms(repo, user.id, payload.text, llm)
        repo.save(result.transaction, key)
        return result

    if settings.emulator:
        @app.post('/demo/clients/{client_id}/sms', response_model=DemoSmsReceipt, status_code=201)
        def send_demo_sms(client_id: Identifier, payload: SmsInput, user: Annotated[User, Depends(accountant_only)],
                          repo: Repo, llm: Model):
            repo._require_link(client_id, user.id)
            result, key = prepare_sms(repo, client_id, payload.text, llm)
            repo.save_demo_sms(result.transaction, key, user.id)
            return DemoSmsReceipt(entry_id=result.transaction.id)

    @app.post('/documents/process', response_model=DocumentResult, status_code=201)
    def process_document(user: Annotated[User, Depends(client_only)], repo: Repo, llm: Model,
                         file: Annotated[UploadFile, File()]):
        data = file.file.read(MAX_UPLOAD + 1)
        if len(data) > MAX_UPLOAD:
            raise HTTPException(413, 'Upload a file of at most 10 MiB.')
        try:
            scan = scan_document(data, settings.ocr_languages)
        except InvalidDocument as exc:
            raise HTTPException(422, str(exc)) from exc
        except OCRUnavailable as exc:
            raise HTTPException(503, str(exc)) from exc
        fields, warnings = extract(scan.text, 'upload', llm)
        now, doc_id = datetime.now(UTC), uuid4().hex
        document = Document(id=doc_id, client_id=user.id, type=scan.type,
                            storage_path=f'clients/{user.id}/documents/{doc_id}/original',
                            processing_status='complete' if scan.text and any(c.isalnum() for c in scan.text) else 'failed',
                            created_at=now, updated_at=now)
        transaction, key = new_transaction(repo, user.id, fields, UploadSource(document_id=doc_id), warnings, now)
        repo.upload_original(document, data, scan.mime)
        repo.save(transaction, key, document)
        return DocumentResult(document=document, transactions=[transaction], warnings=warnings)

    @app.post('/summaries/draft', response_model=SummaryDraft)
    def summary(payload: SummaryRequest, user: Annotated[User, Depends(accountant_only)], repo: Repo, llm: Model):
        link = repo.link(payload.client_id)
        if not link or not link.active or link.accountant_id != user.id or link.client_id != payload.client_id:
            raise HTTPException(403, 'You do not have access to draft a summary for this client.')
        return draft_summary(payload, llm)

    @app.get('/accountant/clients', response_model=list[LinkedClient])
    def clients(user: Annotated[User, Depends(accountant_only)], repo: Repo):
        return repo.linked_clients(user.id)

    @app.post('/accountant/clients/{client_id}/submissions/{entry_id}/decision', response_model=ReviewResult)
    def review(client_id: Identifier, entry_id: Identifier, decision: ReviewDecision,
               background: BackgroundTasks, user: Annotated[User, Depends(accountant_only)], repo: Repo, events: Events):
        try:
            result = repo.review(client_id, user.id, entry_id, decision)
        except DraftLocked as exc:
            raise HTTPException(409, 'This revision has changed or has already been reviewed.') from exc
        if result is None:
            raise HTTPException(404, 'Submission not found.')
        reviewed, event = result
        if event:
            background.add_task(events.push, event)
        return reviewed

    @app.get('/accountant/clients/{client_id}/submissions/{entry_id}/source')
    def review_source(client_id: Identifier, entry_id: Identifier, revision: Annotated[int, Query(ge=1, le=2**31 - 1)],
                      user: Annotated[User, Depends(accountant_only)], repo: Repo) -> Response:
        unavailable = HTTPException(404, 'No original source is available for this submission.')
        try:
            source = repo.review_source(client_id, user.id, entry_id, revision)
        except DraftLocked as exc:
            raise HTTPException(409, 'This revision has changed. Reopen the submission to see the latest source.') from exc
        if source is None:
            raise unavailable
        headers = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}
        if isinstance(source, SmsSource):
            return JSONResponse(source.model_dump(), headers=headers)
        blob = repo.bucket.blob(source.storage_path)
        try:
            blob.reload(timeout=8)
            allowed = {'application/pdf'} if source.type == 'pdf' else set(IMAGE_MIME.values())
            if blob.content_type not in allowed or blob.size is None or not 0 < blob.size <= MAX_UPLOAD:
                raise unavailable
            data = blob.download_as_bytes(timeout=12, if_generation_match=blob.generation)
        except NotFound as exc:
            raise unavailable from exc
        extension = {'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'}[blob.content_type]
        headers['Content-Disposition'] = f'attachment; filename="original-receipt.{extension}"'
        return Response(data, media_type=blob.content_type, headers=headers)

    @app.post('/summaries', response_model=Summary, status_code=201)
    def publish(payload: SummaryPublish, background: BackgroundTasks,
                user: Annotated[User, Depends(accountant_only)], repo: Repo, events: Events):
        summary, event = repo.publish_summary(user.id, payload)
        background.add_task(events.push, event)
        return summary

    @app.patch('/transactions/{entry_id}', response_model=Transaction)
    def update_entry(entry_id: Identifier, payload: DraftUpdate, user: Annotated[User, Depends(client_only)], repo: Repo):
        try:
            result = repo.update_draft(user.id, entry_id, payload)
        except DraftLocked as exc:
            raise HTTPException(409, 'This entry is no longer editable. Refresh your inbox.') from exc
        if result is None:
            raise HTTPException(404, 'Entry not found.')
        return result

    @app.post('/summaries/{summary_id}/read', status_code=204)
    def acknowledge_summary(summary_id: Identifier, user: Annotated[User, Depends(client_only)], repo: Repo):
        if not repo.mark_summary_read(user.id, summary_id):
            raise HTTPException(404, 'Summary not found.')

    @app.post('/transactions/{entry_id}/delivery-key', response_model=DeliveryKey)
    def prepare_delivery(entry_id: Identifier, response: Response,
                         user: Annotated[User, Depends(client_only)], exchange: Secure):
        try:
            result = exchange.prepare(user.id, entry_id)
        except DraftLocked as exc:
            raise HTTPException(409, 'Only confirmed entries are ready to send. Refresh your inbox.') from exc
        if result is None:
            raise HTTPException(404, 'Entry not found.')
        response.headers['Cache-Control'] = 'no-store'
        return result

    @app.post('/transactions/{entry_id}/submit', response_model=ReviewResult)
    def submit_entry(entry_id: Identifier, envelope: SubmissionEnvelope,
                     user: Annotated[User, Depends(client_only)], exchange: Secure):
        try:
            result = exchange.submit(user.id, entry_id, envelope)
        except DraftLocked as exc:
            raise HTTPException(409, 'This draft, revision or link has changed. Refresh and try again.') from exc
        if result is None:
            raise HTTPException(404, 'Entry not found.')
        return result

    @app.get('/accountant/clients/{client_id}/keys/{version}', response_model=LinkKey)
    def open_key(client_id: Identifier, version: Identifier, response: Response,
                 user: Annotated[User, Depends(accountant_only)], exchange: Secure):
        result = exchange.accountant_key(client_id, user.id, version)
        response.headers['Cache-Control'] = 'no-store'
        return result

    @app.post('/notifications/devices', status_code=204)
    def register_device(device: PushDevice, user: Annotated[User, Depends(client_only)], events: Events):
        events.bind_device(user.id, device.token)

    @app.post('/notifications/devices/remove', status_code=204)
    def unregister_device(device: PushDevice, user: Annotated[User, Depends(client_only)], events: Events):
        events.remove_device(user.id, device.token)

    @app.post('/notifications/{event_id}/read', status_code=204)
    def acknowledge_event(event_id: Identifier, user: Annotated[User, Depends(client_only)], events: Events):
        if not events.mark_read(user.id, event_id):
            raise HTTPException(404, 'Notification not found.')

    return app
