import logging
import os
import re
import tempfile
import time
from datetime import datetime
from typing import Any, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from google import genai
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

from coi_parser import COIExtraction, parse_coi
from expiration_alerts import process_expiration_alert
from Rules_Validation import validate_extraction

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


def _clean_policy_number(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    cleaned = raw.strip()
    lowered = cleaned.lower()
    if any(phrase in lowered for phrase in PLACEHOLDER_POLICY_PHRASES):
        return None
    # Policy numbers should contain at least one digit (not plain placeholder words)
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


@app.post("/api/extract")
@app.post("/v1/extract")
@app.post("/api/v1/certificates/upload")
@app.post("/api/upload")
async def extract_coi(
    file: UploadFile = File(...),
    db: Optional[Session] = Depends(get_db),
) -> dict[str, Any]:
    start_time = time.perf_counter()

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