import base64
from datetime import datetime
import json
import logging
import os
import re
import tempfile
import time
from typing import Any, Optional
from urllib import error as urllib_error
from urllib import request as urllib_request

from adapters import (
    HighwayOnboardingAdapter,
    NormalizedOnboardingEvent,
    OnboardingAdapter,
    TmsAdapter,
    TmsPushPayload,
    TmsPushResult,
    WebhookTmsAdapter,
)
from coi_parser import COIExtraction, parse_coi
from dotenv import load_dotenv
from expiration_alerts import process_expiration_alert
from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    Request,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from models import (
    Base as IntegrationBase,
    COIRequest,
    Carrier,
    Customer,
    DemoTrial,
    EmailEvent,
    QuoteRequest,
    TmsSyncLog,
)
from pydantic import BaseModel, EmailStr
from Rules_Validation import validate_extraction
from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    Date,
    DateTime,
    Integer,
    String,
    create_engine,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Session, declarative_base, sessionmaker

load_dotenv()
logger = logging.getLogger("credenclear.server")

# --- 1. Database Configuration ---
DATABASE_URL = os.getenv("DATABASE_URL")
Base = declarative_base()


class CertificateRecord(Base):
    __tablename__ = "certificates"

    id = Column(Integer, primary_key=True, index=True)
    file_name = Column(String(255), nullable=False)
    producer_name = Column(String(255))
    insured_name = Column(String(255))
    gl_limit = Column(BigInteger)
    gl_expiration_date = Column(Date)
    has_additional_insured = Column(Boolean, default=False)
    has_subrogation_waived = Column(Boolean, default=False)
    compliance_status = Column(String(50), nullable=False)
    violations = Column(JSONB, default=list)
    confidence_score = Column(String(32))
    created_at = Column(DateTime, default=datetime.utcnow)


engine = None
SessionLocal = None
if DATABASE_URL:
    engine = create_engine(DATABASE_URL, pool_pre_ping=True)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    IntegrationBase.metadata.create_all(bind=engine)


def get_db():
    if SessionLocal is None:
        yield None
        return
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# --- 2. FastAPI Application & Gemini Client ---
app = FastAPI(title="CredenClear API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
client: Optional[genai.Client] = (
    genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None
)

USE_MOCK_EXTRACTION = os.getenv("USE_MOCK_EXTRACTION", "false").strip().lower() in (
    "true",
    "1",
    "yes",
)

PLACEHOLDER_POLICY_PHRASES = (
    "goes here",
    "policy #",
    "policy number",
    "not listed",
    "n/a",
    "none",
    "tbd",
    "pending",
    "sample",
    "example",
    "enter policy",
)


class DemoUnlockRequest(BaseModel):
    email: EmailStr


class QuoteCreateRequest(BaseModel):
    company_name: str
    contact_name: str
    email: EmailStr
    estimated_monthly_cois: str
    tms_system: Optional[str] = None
    notes: Optional[str] = None


def _clean_policy_number(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    cleaned = raw.strip()
    lowered = cleaned.lower()
    if any(phrase in lowered for phrase in PLACEHOLDER_POLICY_PHRASES):
        return None
    if not re.search(r"\d", cleaned):
        return None
    return cleaned


def _format_currency(amount: Optional[int]) -> Optional[str]:
    if amount is None:
        return None
    return f"${amount:,}"


def _coi_to_extracted_data(parsed: COIExtraction) -> dict[str, Any]:
    gl = parsed.general_liability
    al = parsed.automobile_liability
    cargo = parsed.motor_truck_cargo

    gl_limit_str = (
        gl.limit_summary
        if gl and gl.limit_summary
        else (
            gl.each_occurrence
            if gl and gl.each_occurrence
            else _format_currency(parsed.general_liability_limit)
        )
    )
    gl_exp = (
        gl.expiration_date
        if gl and gl.expiration_date
        else parsed.gl_expiration_date
    )

    gl_limits: dict[str, Any] = {}
    if gl_limit_str:
        gl_limits["each_occurrence"] = gl_limit_str
    if gl and gl.general_aggregate:
        gl_limits["general_aggregate"] = gl.general_aggregate
    if gl and gl.damage_to_rented_premises:
        gl_limits["damage_to_rented_premises"] = gl.damage_to_rented_premises

    al_data = None
    if al:
        al_csl = (
            al.combined_single_limit
            or al.limit_summary
            or al.each_occurrence
        )
        al_data = {
            "policy_number": _clean_policy_number(al.policy_number),
            "effective_date": al.effective_date,
            "expiration_date": al.expiration_date,
            "any_auto": bool(al.any_auto),
            "combined_single_limit": al_csl,
        }

    cargo_data = None
    if cargo:
        cargo_limit = cargo.limit_summary or cargo.each_occurrence
        cargo_data = {
            "policy_number": _clean_policy_number(cargo.policy_number),
            "effective_date": cargo.effective_date,
            "expiration_date": cargo.expiration_date,
            "cargo_limit": cargo_limit,
            "deductible": cargo.deductible,
            "status": "ACTIVE",
        }

    return {
        "producer_name": parsed.producer_name,
        "producer_email": parsed.producer_email,
        "insured_name": parsed.insured_name,
        "insured_email": parsed.insured_email,
        "policies": {
            "general_liability": {
                "policy_number": _clean_policy_number(gl.policy_number) if gl else None,
                "effective_date": gl.effective_date if gl else None,
                "expiration_date": gl_exp,
                "addl_insr": bool(parsed.is_additional_insured_checked or (gl and gl.addl_insr)),
                "subr_wvd": bool(parsed.is_subrogation_waived or (gl and gl.subr_wvd)),
                "limits": gl_limits,
            },
            "automobile_liability": al_data,
            "motor_truck_cargo": cargo_data,
        },
        "certificate_holder": parsed.certificate_holder,
        "description_of_operations": parsed.description_of_operations,
    }


def _mock_extract_payload(filename: str) -> dict[str, Any]:
    return {
        "status": "success",
        "source_file": filename,
        "latency_ms": 385,
        "confidence_score": 0.979,
        "document_type": "ACORD_25_WITH_CARGO",
        "extracted_data": {
            "producer_name": "Apex Insurance Brokers LLC",
            "producer_email": None,
            "insured_name": "Swift Transport & Logistics Inc",
            "insured_email": None,
            "policies": {
                "general_liability": {
                    "policy_number": "GL-9982341-26",
                    "expiration_date": "2027-06-15",
                    "addl_insr": True,
                    "subr_wvd": True,
                    "limits": {
                        "each_occurrence": "$1,000,000",
                        "damage_to_rented_premises": "$300,000",
                        "general_aggregate": "$2,000,000",
                    },
                },
                "automobile_liability": {
                    "policy_number": "AL-5541209-26",
                    "expiration_date": "2027-06-15",
                    "any_auto": True,
                    "combined_single_limit": "$1,000,000",
                },
                "motor_truck_cargo": {
                    "policy_number": "MTC-8832104-26",
                    "expiration_date": "2027-04-01",
                    "cargo_limit": "$100,000",
                    "deductible": "$1,000",
                    "reefer_exclusion": False,
                    "status": "ACTIVE",
                },
            },
            "certificate_holder": "Global Freight Logistics Inc. 500 Market St, Chicago IL",
        },
    }


def _save_certificate_record(
    db: Optional[Session],
    filename: str,
    extracted_data: dict[str, Any],
    confidence: Optional[float],
    validation_result: dict[str, Any],
    parsed: Optional[COIExtraction] = None,
) -> Optional[int]:
    if db is None:
        return None

    gl_info = (extracted_data.get("policies") or {}).get("general_liability") or {}
    gl_exp_str = gl_info.get("expiration_date")
    exp_date = None
    if gl_exp_str:
        try:
            exp_date = datetime.strptime(gl_exp_str, "%Y-%m-%d").date()
        except ValueError:
            exp_date = None

    gl_limit_val = parsed.general_liability_limit if parsed else None
    if gl_limit_val is None and USE_MOCK_EXTRACTION:
        gl_limit_val = 1000000

    violations = validation_result.get("violations") or []
    passed = validation_result.get("passed", len(violations) == 0)
    status_label = "COMPLIANT" if passed else "NON_COMPLIANT"

    record = CertificateRecord(
        file_name=filename,
        producer_name=extracted_data.get("producer_name"),
        insured_name=extracted_data.get("insured_name"),
        gl_limit=gl_limit_val,
        gl_expiration_date=exp_date,
        has_additional_insured=bool(gl_info.get("addl_insr")),
        has_subrogation_waived=bool(gl_info.get("subr_wvd")),
        compliance_status=status_label,
        violations=violations,
        confidence_score=str(confidence) if confidence is not None else None,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record.id


@app.get("/")
def root():
    return {
        "service": "CredenClear API",
        "status": "ok",
        "use_mock_extraction": USE_MOCK_EXTRACTION,
    }


@app.post("/api/v1/demo/unlock")
def unlock_demo(
    req: DemoUnlockRequest,
    db: Optional[Session] = Depends(get_db),
) -> dict[str, Any]:
    normalized_email = req.email.strip().lower()
    if db is None:
        return {
            "email": normalized_email,
            "extracts_used": 0,
            "max_free_extracts": 1,
            "remaining_free_extracts": 1,
        }

    trial = db.query(DemoTrial).filter(DemoTrial.email == normalized_email).first()
    if trial is None:
        trial = DemoTrial(
            email=normalized_email,
            coi_extracts_used=0,
            max_free_extracts=1,
        )
        db.add(trial)
        db.commit()
        db.refresh(trial)

    remaining = max(0, trial.max_free_extracts - trial.coi_extracts_used)
    return {
        "email": trial.email,
        "extracts_used": trial.coi_extracts_used,
        "max_free_extracts": trial.max_free_extracts,
        "remaining_free_extracts": remaining,
    }


@app.post("/api/v1/quotes")
def create_quote_request(
    req: QuoteCreateRequest,
    db: Optional[Session] = Depends(get_db),
) -> dict[str, Any]:
    if db is None:
        return {"status": "accepted_no_db"}

    quote = QuoteRequest(
        company_name=req.company_name.strip(),
        contact_name=req.contact_name.strip(),
        email=req.email.strip().lower(),
        estimated_monthly_cois=req.estimated_monthly_cois.strip(),
        tms_system=req.tms_system.strip() if req.tms_system else None,
        notes=req.notes.strip() if req.notes else None,
    )
    db.add(quote)
    db.commit()
    db.refresh(quote)
    return {"status": "submitted", "quote_id": quote.id}


@app.post("/api/extract")
@app.post("/v1/extract")
@app.post("/api/v1/certificates/upload")
@app.post("/api/upload")
async def extract_coi(
    file: UploadFile = File(...),
    demo_email: Optional[str] = Form(default=None),
    db: Optional[Session] = Depends(get_db),
) -> dict[str, Any]:
    start_time = time.perf_counter()

    trial: Optional[DemoTrial] = None
    clean_demo_email = (demo_email or "").strip().lower()
    if clean_demo_email and db is not None:
        trial = db.query(DemoTrial).filter(DemoTrial.email == clean_demo_email).first()
        if trial is None:
            trial = DemoTrial(
                email=clean_demo_email,
                coi_extracts_used=0,
                max_free_extracts=1,
            )
            db.add(trial)
            db.commit()
            db.refresh(trial)

        if trial.coi_extracts_used >= trial.max_free_extracts:
            raise HTTPException(
                status_code=402,
                detail="Free demo limit reached (1/1 COI used). Submit the quote form to continue.",
            )

    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    parsed_obj: Optional[COIExtraction] = None

    if USE_MOCK_EXTRACTION:
        payload = _mock_extract_payload(file.filename)
        conf_score = payload.get("confidence_score", 0.95)
    else:
        if client is None:
            raise HTTPException(
                status_code=500,
                detail="GEMINI_API_KEY is not configured on the server.",
            )

        tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
                tmp.write(content)
                tmp_path = tmp.name

            parsed_obj = parse_coi(client, tmp_path)
        except Exception as err:
            raise HTTPException(status_code=500, detail=f"Extraction failed: {err}")
        finally:
            if tmp_path and os.path.exists(tmp_path):
                os.remove(tmp_path)

        extracted_data = _coi_to_extracted_data(parsed_obj)
        conf_score = round(float(parsed_obj.confidence_score), 3)
        doc_type = (
            "ACORD_25_WITH_CARGO"
            if parsed_obj.motor_truck_cargo
            else "ACORD_25"
        )
        payload = {
            "status": "success",
            "source_file": file.filename,
            "latency_ms": 0,
            "confidence_score": conf_score,
            "document_type": doc_type,
            "extracted_data": extracted_data,
        }

    payload["latency_ms"] = round((time.perf_counter() - start_time) * 1000)
    payload["validation"] = validate_extraction(payload)
    payload["alert_status"] = process_expiration_alert(payload)

    try:
        record_id = _save_certificate_record(
            db=db,
            filename=file.filename,
            extracted_data=payload["extracted_data"],
            confidence=conf_score,
            validation_result=payload["validation"],
            parsed=parsed_obj,
        )
        if record_id is not None:
            payload["record_id"] = record_id

        if trial is not None and db is not None:
            trial.coi_extracts_used += 1
            db.commit()
            payload["demo_remaining"] = max(
                0, trial.max_free_extracts - trial.coi_extracts_used
            )
    except Exception as db_err:
        logger.warning("Failed to save certificate record: %s", db_err)
        if db is not None:
            db.rollback()

    return payload


@app.get("/api/v1/certificates")
def list_certificates(db: Optional[Session] = Depends(get_db)):
    """Returns all processed certificates for the web dashboard."""
    if db is None:
        return []
    return db.query(CertificateRecord).order_by(CertificateRecord.created_at.desc()).all()


# --- 3. Automated COI Collection & TMS Integration ---
ONBOARDING_ADAPTERS: dict[str, OnboardingAdapter] = {
    "highway": HighwayOnboardingAdapter(),
}


def _get_or_create_customer(db: Session, slug: str, carrier_name: str) -> Customer:
    clean_slug = (slug or "default").strip().lower()
    customer = db.query(Customer).filter(Customer.slug == clean_slug).first()
    if customer:
        return customer

    customer = Customer(
        name=os.getenv("DEFAULT_CERT_HOLDER_NAME", "CredenClear Freight Customer"),
        slug=clean_slug,
        cert_holder_name=os.getenv("DEFAULT_CERT_HOLDER_NAME", "CredenClear Freight Customer"),
        cert_holder_address=os.getenv(
            "DEFAULT_CERT_HOLDER_ADDRESS",
            "100 Logistics Way, Suite 200, Chicago, IL 60601",
        ),
        tms_provider="webhook",
        tms_config={},
        inbound_email_address=os.getenv("INBOUND_COI_EMAIL", "coi@inbound.credenclear.com"),
        is_active=True,
    )
    db.add(customer)
    db.commit()
    db.refresh(customer)
    return customer


def _upsert_carrier(db: Session, customer_id: int, event: NormalizedOnboardingEvent) -> Carrier:
    carrier: Optional[Carrier] = None
    if event.dot_number:
        carrier = (
            db.query(Carrier)
            .filter(Carrier.customer_id == customer_id, Carrier.dot_number == event.dot_number)
            .first()
        )
    if carrier is None and event.mc_number:
        carrier = (
            db.query(Carrier)
            .filter(Carrier.customer_id == customer_id, Carrier.mc_number == event.mc_number)
            .first()
        )
    if carrier is None and event.nsc_number:
        carrier = (
            db.query(Carrier)
            .filter(Carrier.customer_id == customer_id, Carrier.nsc_number == event.nsc_number)
            .first()
        )
    if carrier is None:
        carrier = (
            db.query(Carrier)
            .filter(Carrier.customer_id == customer_id, Carrier.legal_name == event.carrier_name)
            .first()
        )

    if carrier is None:
        carrier = Carrier(
            customer_id=customer_id,
            legal_name=event.carrier_name,
            dot_number=event.dot_number,
            mc_number=event.mc_number,
            nsc_number=event.nsc_number,
            broker_email=event.broker_email,
        )
        db.add(carrier)
    else:
        carrier.legal_name = event.carrier_name or carrier.legal_name
        if event.dot_number:
            carrier.dot_number = event.dot_number
        if event.mc_number:
            carrier.mc_number = event.mc_number
        if event.nsc_number:
            carrier.nsc_number = event.nsc_number
        if event.broker_email:
            carrier.broker_email = event.broker_email

    db.commit()
    db.refresh(carrier)
    return carrier


def _send_outbound_coi_email_task(coi_request_id: int) -> None:
    """Sends COI request email naming the customer as Certificate Holder and logs EmailEvent."""
    if SessionLocal is None:
        return

    db = SessionLocal()
    try:
        req_row = db.query(COIRequest).filter(COIRequest.id == coi_request_id).first()
        if not req_row or not req_row.recipient_email:
            return

        customer = db.query(Customer).filter(Customer.id == req_row.customer_id).first()
        carrier = db.query(Carrier).filter(Carrier.id == req_row.carrier_id).first()
        if not customer or not carrier:
            return

        from_addr = os.getenv("OUTBOUND_COI_FROM_EMAIL", "coi-requests@credenclear.com")
        reply_to = customer.inbound_email_address or os.getenv(
            "INBOUND_COI_EMAIL", "coi@inbound.credenclear.com"
        )
        subject = f"[Req #{req_row.id}] Certificate of Insurance Request — {carrier.legal_name}"
        body_text = (
            f"Hello,\n\n"
            f"Please provide an updated Certificate of Insurance (ACORD 25) for carrier "
            f"{carrier.legal_name}"
            f"{f' (DOT #{carrier.dot_number})' if carrier.dot_number else ''}"
            f"{f' / MC #{carrier.mc_number}' if carrier.mc_number else ''}.\n\n"
            f"Please list the following Certificate Holder on the certificate:\n"
            f"  {customer.cert_holder_name}\n"
            f"  {customer.cert_holder_address}\n\n"
            f"You can reply directly to this email with the PDF attached.\n\n"
            f"Thank you,\n"
            f"CredenClear Automated Compliance"
        )

        provider_msg_id: Optional[str] = None
        resend_api_key = (os.getenv("RESEND_API_KEY") or "").strip()

        if resend_api_key:
            payload = json.dumps(
                {
                    "from": from_addr,
                    "to": [req_row.recipient_email],
                    "reply_to": reply_to,
                    "subject": subject,
                    "text": body_text,
                }
            ).encode("utf-8")
            http_req = urllib_request.Request(
                url="https://api.resend.com/emails",
                data=payload,
                headers={
                    "Authorization": f"Bearer {resend_api_key}",
                    "Content-Type": "application/json",
                },
                method="POST",
            )
            with urllib_request.urlopen(http_req, timeout=15.0) as resp:
                resp_data = json.loads(resp.read().decode("utf-8", errors="replace") or "{}")
                if isinstance(resp_data, dict) and resp_data.get("id"):
                    provider_msg_id = str(resp_data["id"])
        else:
            logger.info(
                "RESEND_API_KEY not set; logged simulated outbound COI email for req #%s -> %s",
                req_row.id,
                req_row.recipient_email,
            )

        db.add(
            EmailEvent(
                coi_request_id=req_row.id,
                direction="OUTBOUND",
                provider_message_id=provider_msg_id,
                from_address=from_addr,
                to_address=req_row.recipient_email,
                subject=subject,
                raw_body_text=body_text,
                attachment_count=0,
            )
        )
        req_row.status = "EMAIL_SENT"
        req_row.last_error = None
        db.commit()

    except (urllib_error.URLError, Exception) as exc:
        logger.warning("Failed outbound COI email for req #%s: %s", coi_request_id, exc)
        try:
            req_row = db.query(COIRequest).filter(COIRequest.id == coi_request_id).first()
            if req_row:
                req_row.last_error = str(exc)[:500]
                db.commit()
        except Exception:
            db.rollback()
    finally:
        db.close()


@app.post("/api/v1/webhooks/onboarding/{source}")
async def ingest_onboarding_webhook(
    source: str,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Optional[Session] = Depends(get_db),
) -> dict[str, Any]:
    """1-way ingestion endpoint from onboarding platforms (e.g., Highway) into COIRequest."""
    source_key = (source or "").strip().lower()
    adapter = ONBOARDING_ADAPTERS.get(source_key)
    if adapter is None:
        raise HTTPException(status_code=404, detail=f"Unsupported onboarding source: {source}")

    raw_body = await request.body()
    headers_dict = {k.lower(): v for k, v in request.headers.items()}
    if not adapter.verify_signature(headers_dict, raw_body):
        raise HTTPException(status_code=401, detail="Invalid webhook signature.")

    try:
        payload = json.loads(raw_body.decode("utf-8") or "{}")
    except ValueError as err:
        raise HTTPException(status_code=400, detail=f"Invalid JSON payload: {err}")

    event = adapter.parse_event(payload)
    if event is None:
        raise HTTPException(status_code=422, detail="Could not parse carrier/event from payload.")

    if db is None:
        return {
            "status": "accepted_no_db",
            "source_platform": event.source_platform,
            "external_event_id": event.external_event_id,
            "carrier_name": event.carrier_name,
            "broker_email": event.broker_email,
        }

    existing = (
        db.query(COIRequest)
        .filter(
            COIRequest.source_platform == event.source_platform,
            COIRequest.external_event_id == event.external_event_id,
        )
        .first()
    )
    if existing:
        return {
            "status": "duplicate",
            "coi_request_id": existing.id,
            "current_status": existing.status,
        }

    customer = _get_or_create_customer(db, event.customer_slug, event.carrier_name)
    carrier = _upsert_carrier(db, customer.id, event)

    coi_req = COIRequest(
        customer_id=customer.id,
        carrier_id=carrier.id,
        source_platform=event.source_platform,
        external_event_id=event.external_event_id,
        recipient_email=event.broker_email,
        status="INGESTED",
    )
    db.add(coi_req)
    db.commit()
    db.refresh(coi_req)

    if event.broker_email:
        background_tasks.add_task(_send_outbound_coi_email_task, coi_req.id)

    return {
        "status": "ingested",
        "coi_request_id": coi_req.id,
        "customer_slug": customer.slug,
        "carrier_id": carrier.id,
        "recipient_email": coi_req.recipient_email,
        "outbound_email_queued": bool(event.broker_email),
    }


def _match_coi_request_for_inbound(
    db: Session,
    subject: Optional[str],
    from_address: str,
) -> Optional[COIRequest]:
    if subject:
        match = re.search(r"\[Req\s*#?(\d+)\]", subject, re.IGNORECASE)
        if match:
            req_id = int(match.group(1))
            found = db.query(COIRequest).filter(COIRequest.id == req_id).first()
            if found:
                return found

    clean_from = (from_address or "").strip().lower()
    if clean_from:
        found = (
            db.query(COIRequest)
            .filter(COIRequest.recipient_email.ilike(clean_from))
            .order_by(COIRequest.created_at.desc())
            .first()
        )
        if found:
            return found

        carrier = (
            db.query(Carrier)
            .filter(Carrier.broker_email.ilike(clean_from))
            .order_by(Carrier.updated_at.desc())
            .first()
        )
        if carrier:
            return (
                db.query(COIRequest)
                .filter(COIRequest.carrier_id == carrier.id)
                .order_by(COIRequest.created_at.desc())
                .first()
            )
    return None


def _push_validated_coi_to_tms(
    db: Session,
    coi_req: COIRequest,
    customer: Customer,
    carrier: Carrier,
    cert_id: int,
    payload: dict[str, Any],
    pdf_bytes: bytes,
    pdf_filename: str,
) -> dict[str, Any]:
    idempotency_key = f"coi_request:{coi_req.id}:cert:{cert_id}"
    existing_success = (
        db.query(TmsSyncLog)
        .filter(
            TmsSyncLog.idempotency_key == idempotency_key,
            TmsSyncLog.status == "SUCCESS",
        )
        .first()
    )
    if existing_success:
        coi_req.status = "PUSHED_TO_TMS"
        db.commit()
        return {"pushed": True, "duplicate": True, "idempotency_key": idempotency_key}

    provider = (customer.tms_provider or "webhook").strip().lower()
    tms_cfg = customer.tms_config or {}
    if provider != "webhook" or not tms_cfg.get("webhook_url"):
        return {"pushed": False, "reason": "No webhook TMS URL configured for customer."}

    extracted = payload.get("extracted_data") or {}
    policies = extracted.get("policies") or {}
    gl = policies.get("general_liability") or {}
    gl_limits = gl.get("limits") or {}

    gl_limit_int: Optional[int] = None
    raw_occ = gl_limits.get("each_occurrence")
    if isinstance(raw_occ, (int, float)):
        gl_limit_int = int(raw_occ)
    elif isinstance(raw_occ, str):
        digits = re.sub(r"[^\d]", "", raw_occ)
        if digits:
            gl_limit_int = int(digits)

    validation = payload.get("validation") or {}
    violations = validation.get("violations") or []
    compliance_status = "COMPLIANT" if validation.get("passed", len(violations) == 0) else "NON_COMPLIANT"

    push_data = TmsPushPayload(
        coi_request_id=coi_req.id,
        certificate_id=cert_id,
        carrier_name=carrier.legal_name,
        dot_number=carrier.dot_number,
        mc_number=carrier.mc_number,
        nsc_number=carrier.nsc_number,
        compliance_status=compliance_status,
        gl_policy_number=gl.get("policy_number"),
        gl_expiration_date=gl.get("expiration_date"),
        gl_limit=gl_limit_int,
        has_additional_insured=bool(gl.get("addl_insr")),
        has_subrogation_waived=bool(gl.get("subr_wvd")),
        pdf_bytes=pdf_bytes,
        pdf_filename=pdf_filename,
        idempotency_key=idempotency_key,
    )

    adapter = WebhookTmsAdapter()
    result: TmsPushResult = adapter.push_coi(tms_cfg, push_data)

    sync_log = TmsSyncLog(
        coi_request_id=coi_req.id,
        certificate_id=cert_id,
        target_system=adapter.system_name,
        idempotency_key=idempotency_key,
        status="SUCCESS" if result.success else ("RETRYING" if result.retryable else "FAILED"),
        http_status=result.http_status,
        response_snippet=(result.external_reference_id or result.error_message or "")[:500],
    )
    db.add(sync_log)

    if result.success:
        coi_req.status = "PUSHED_TO_TMS"
        coi_req.last_error = None
    else:
        coi_req.last_error = (result.error_message or "TMS push failed")[:500]

    db.commit()
    return {
        "pushed": result.success,
        "http_status": result.http_status,
        "external_reference_id": result.external_reference_id,
        "idempotency_key": idempotency_key,
    }


@app.post("/api/v1/webhooks/email/inbound")
async def ingest_inbound_email_webhook(
    request: Request,
    db: Optional[Session] = Depends(get_db),
) -> dict[str, Any]:
    """Receives inbound broker reply with PDF attachment, extracts/validates COI, and pushes to TMS."""
    try:
        body = await request.json()
    except Exception as err:
        raise HTTPException(status_code=400, detail=f"Invalid JSON payload: {err}")

    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Payload must be a JSON object.")

    from_addr = str(body.get("from") or body.get("from_address") or body.get("sender") or "").strip()
    to_addr = str(body.get("to") or body.get("to_address") or "coi@inbound.credenclear.com").strip()
    subject = str(body.get("subject") or "").strip()
    text_body = str(body.get("text") or body.get("body_text") or "")
    msg_id = body.get("message_id") or body.get("provider_message_id")

    attachments = body.get("attachments") or []
    pdf_filename: Optional[str] = None
    pdf_bytes: Optional[bytes] = None

    if isinstance(attachments, list):
        for att in attachments:
            if not isinstance(att, dict):
                continue
            fname = str(att.get("filename") or att.get("file_name") or "coi.pdf")
            ctype = str(att.get("content_type") or "").lower()
            b64_data = att.get("content_base64") or att.get("content") or ""
            if fname.lower().endswith(".pdf") or "pdf" in ctype:
                if isinstance(b64_data, str) and b64_data.strip():
                    pdf_filename = fname
                    pdf_bytes = base64.b64decode(b64_data)
                    break

    if db is None:
        return {"status": "accepted_no_db", "has_pdf": bool(pdf_bytes)}

    if msg_id:
        dup_event = db.query(EmailEvent).filter(EmailEvent.provider_message_id == str(msg_id)).first()
        if dup_event:
            return {"status": "duplicate_email", "email_event_id": dup_event.id}

    coi_req = _match_coi_request_for_inbound(db, subject=subject, from_address=from_addr)
    if coi_req is None:
        raise HTTPException(
            status_code=404,
            detail="Could not match inbound email to an existing COIRequest.",
        )

    db.add(
        EmailEvent(
            coi_request_id=coi_req.id,
            direction="INBOUND",
            provider_message_id=str(msg_id) if msg_id else None,
            from_address=from_addr or "unknown@broker.invalid",
            to_address=to_addr,
            subject=subject,
            raw_body_text=text_body[:10000],
            attachment_count=len(attachments) if isinstance(attachments, list) else 0,
        )
    )
    db.commit()

    if not pdf_bytes or not pdf_filename:
        coi_req.status = "NEEDS_REVIEW"
        coi_req.last_error = "Inbound email arrived without a readable PDF attachment."
        db.commit()
        return {
            "status": "needs_review",
            "coi_request_id": coi_req.id,
            "reason": "No PDF attachment found.",
        }

    coi_req.status = "COI_RECEIVED"
    db.commit()

    parsed_obj: Optional[COIExtraction] = None
    if USE_MOCK_EXTRACTION:
        payload = _mock_extract_payload(pdf_filename)
        conf_score = payload.get("confidence_score", 0.95)
    else:
        if client is None:
            raise HTTPException(status_code=500, detail="GEMINI_API_KEY is not configured on the server.")
        tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
                tmp.write(pdf_bytes)
                tmp_path = tmp.name
            parsed_obj = parse_coi(client, tmp_path)
        finally:
            if tmp_path and os.path.exists(tmp_path):
                os.remove(tmp_path)

        extracted_data = _coi_to_extracted_data(parsed_obj)
        conf_score = round(float(parsed_obj.confidence_score), 3)
        doc_type = "ACORD_25_WITH_CARGO" if parsed_obj.motor_truck_cargo else "ACORD_25"
        payload = {
            "status": "success",
            "source_file": pdf_filename,
            "confidence_score": conf_score,
            "document_type": doc_type,
            "extracted_data": extracted_data,
        }

    payload["validation"] = validate_extraction(payload)
    payload["alert_status"] = process_expiration_alert(payload)

    cert_id = _save_certificate_record(
        db=db,
        filename=pdf_filename,
        extracted_data=payload["extracted_data"],
        confidence=conf_score,
        validation_result=payload["validation"],
        parsed=parsed_obj,
    )
    coi_req.certificate_id = cert_id

    passed = bool(payload["validation"].get("passed", len(payload["validation"].get("violations") or []) == 0))
    coi_req.status = "VALIDATED" if passed else "NEEDS_REVIEW"
    db.commit()

    tms_result: Optional[dict[str, Any]] = None
    if passed and cert_id is not None:
        customer = db.query(Customer).filter(Customer.id == coi_req.customer_id).first()
        carrier = db.query(Carrier).filter(Carrier.id == coi_req.carrier_id).first()
        if customer and carrier:
            tms_result = _push_validated_coi_to_tms(
                db=db,
                coi_req=coi_req,
                customer=customer,
                carrier=carrier,
                cert_id=cert_id,
                payload=payload,
                pdf_bytes=pdf_bytes,
                pdf_filename=pdf_filename,
            )

    return {
        "status": coi_req.status.lower(),
        "coi_request_id": coi_req.id,
        "certificate_id": cert_id,
        "validation_passed": passed,
        "tms_push": tms_result,
    }