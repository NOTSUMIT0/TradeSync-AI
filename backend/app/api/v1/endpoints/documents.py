from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, require_reviewer
from app.core.config import get_settings
from app.core.errors import NotFoundError
from app.db.models import Document, ExtractedTradeRecord, User
from app.db.session import get_db
from app.schemas.common import PaginatedResponse
from app.schemas.deletions import DeletionRequestCreate, DeletionRequestRead
from app.schemas.documents import (
    DocumentDetail,
    DocumentRead,
    ExtractedTradeRecordRead,
    ProcessDocumentResponse,
)
from app.schemas.trades import MatchResultRead
from app.services.deletion_service import request_document_deletion
from app.services.document_service import (
    get_document_or_404,
    process_document,
    upload_document,
)

router = APIRouter(prefix="/documents")


@router.post(
    "/upload", response_model=DocumentRead, status_code=status.HTTP_201_CREATED
)
async def upload_document_endpoint(
    file: UploadFile = File(...),
    category: str | None = Form(default=None),
    source_type: str = Form(default="external"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
) -> Document:
    settings = get_settings()
    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    content = await file.read(max_bytes + 1)
    try:
        document = upload_document(
            db,
            file_name=file.filename or "upload",
            content_type=file.content_type,
            content=content,
            actor=current_user,
            source_type=source_type,
        )
        if category:
            document.category = category.strip()[:64]
        db.commit()
    finally:
        await file.close()
    return document


@router.get("", response_model=PaginatedResponse[DocumentRead])
def list_documents(
    q: str | None = Query(default=None),
    doc_status: str | None = Query(default=None, alias="status"),
    document_format: str | None = Query(default=None, alias="format"),
    source_type: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> PaginatedResponse[DocumentRead]:
    filters = [Document.deleted_at.is_(None)]
    if q:
        filters.append(Document.file_name.ilike(f"%{q.strip()}%"))
    if doc_status:
        filters.append(Document.status == doc_status)
    if document_format:
        filters.append(func.upper(Document.format) == document_format.upper())
    if source_type:
        filters.append(Document.source_type == source_type.strip().lower())

    base_query = select(Document)
    count_query = select(func.count(Document.id))
    for condition in filters:
        base_query = base_query.where(condition)
        count_query = count_query.where(condition)
    total = db.scalar(count_query) or 0
    documents = list(
        db.scalars(
            base_query.order_by(Document.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return PaginatedResponse[DocumentRead](
        items=[DocumentRead.model_validate(document) for document in documents],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{document_id}", response_model=DocumentDetail)
def get_document(
    document_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> DocumentDetail:
    document = db.scalar(
        select(Document)
        .options(
            selectinload(Document.extracted_records).selectinload(
                ExtractedTradeRecord.match_result
            )
        )
        .where(Document.id == document_id)
    )
    if document is None or document.deleted_at is not None:
        raise NotFoundError(f"Document {document_id} not found")
    detail = DocumentDetail.model_validate(document)
    detail.extracted_records = [
        ExtractedTradeRecordRead.model_validate(record)
        for record in document.extracted_records
    ]
    detail.match_results = [
        MatchResultRead.model_validate(record.match_result)
        for record in document.extracted_records
        if record.match_result is not None
    ]
    return detail


@router.post("/{document_id}/process", response_model=ProcessDocumentResponse)
def process_document_endpoint(
    document_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
) -> ProcessDocumentResponse:
    document = get_document_or_404(db, document_id)
    if document.deleted_at is not None:
        raise NotFoundError(f"Document {document_id} not found")
    document, records, match_results, exceptions = process_document(
        db, document, actor=current_user
    )
    db.commit()
    exception_ids = {exception.id for exception in exceptions}
    return ProcessDocumentResponse(
        document=DocumentRead.model_validate(document),
        extractions=[
            ExtractedTradeRecordRead.model_validate(record) for record in records
        ],
        match_results=[
            MatchResultRead.model_validate(result) for result in match_results
        ],
        exception_ids=[
            result.exception_id
            for result in match_results
            if result.exception_id is not None
        ]
        or list(exception_ids),
    )


@router.post("/{document_id}/deletion-request", response_model=DeletionRequestRead)
def request_document_deletion_endpoint(
    document_id: UUID,
    payload: DeletionRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
):
    request = request_document_deletion(db, document_id, payload, current_user)
    db.commit()
    return request
