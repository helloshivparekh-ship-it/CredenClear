import json
import os
import re
import time
from typing import Optional

from google import genai
from google.genai import types
from google.genai.errors import APIError
from pydantic import BaseModel, Field


class PolicyCoverage(BaseModel):
    policy_number: Optional[str] = Field(
        default=None, description="Exact policy number printed for this coverage line, or null if blank."
    )
    effective_date: Optional[str] = Field(
        default=None, description="Policy effective date in YYYY-MM-DD format if present, else null."
    )
    expiration_date: Optional[str] = Field(
        default=None, description="Policy expiration date in YYYY-MM-DD format if present, else null."
    )
    limit_summary: Optional[str] = Field(
        default=None,
        description="Primary dollar limit formatted like '$1,000,000' or '$1,000,000 / $2,000,000' if explicitly shown, else null.",
    )
    each_occurrence: Optional[str] = Field(default=None, description="Dollar limit if explicitly shown.")
    general_aggregate: Optional[str] = Field(default=None, description="Dollar limit if explicitly shown.")
    damage_to_rented_premises: Optional[str] = Field(default=None, description="Dollar limit if explicitly shown.")
    combined_single_limit: Optional[str] = Field(default=None, description="Dollar limit if explicitly shown.")
    deductible: Optional[str] = Field(default=None, description="Dollar deductible if explicitly shown.")
    addl_insr: Optional[bool] = Field(default=None, description="True if ADDL INSR is checked/marked for this row.")
    subr_wvd: Optional[bool] = Field(default=None, description="True if SUBR WVD is checked/marked for this row.")
    any_auto: Optional[bool] = Field(default=None, description="True if ANY AUTO is checked/marked.")


class COIExtraction(BaseModel):
    producer_name: Optional[str] = Field(
        default=None, description="Producer / insurance agency or company name and address from the PRODUCER box."
    )
    producer_email: Optional[str] = Field(default=None, description="Producer email address if shown, else null.")
    insured_name: Optional[str] = Field(
        default=None, description="Named insured (and DBA if listed) from the INSURED box."
    )
    insured_email: Optional[str] = Field(default=None, description="Insured email address if shown, else null.")
    certificate_holder: Optional[str] = Field(
        default=None,
        description="Full text of the CERTIFICATE HOLDER block (entity name, contact/attention, street address, city/state/zip, email).",
    )
    gl_expiration_date: Optional[str] = Field(
        default=None, description="General liability expiration date in YYYY-MM-DD format, else null."
    )
    general_liability_limit: Optional[int] = Field(
        default=None,
        description="Numeric dollar value (integer, e.g. 1000000) of primary General Liability each occurrence / coverage limit if explicitly shown, else null.",
    )
    is_additional_insured_checked: bool = Field(
        default=False, description="True if Additional Insured is indicated on GL or description/endorsement."
    )
    is_subrogation_waived: bool = Field(
        default=False, description="True if Subrogation Waived is indicated."
    )
    confidence_score: float = Field(
        default=0.85, ge=0.0, le=1.0, description="Extraction confidence between 0.0 and 1.0."
    )
    general_liability: Optional[PolicyCoverage] = Field(default=None)
    automobile_liability: Optional[PolicyCoverage] = Field(default=None)
    motor_truck_cargo: Optional[PolicyCoverage] = Field(default=None)
    description_of_operations: Optional[str] = Field(
        default=None, description="Text in DESCRIPTION OF OPERATIONS / LOCATIONS / VEHICLES if present."
    )


EXTRACTION_PROMPT = """
You are an insurance certificate (ACORD 25 / COI) data extraction engine.
Extract structured data accurately from the attached PDF document.

Rules:
1. Read PRODUCER (top-left) for `producer_name` and `producer_email`.
2. Read INSURED (mid-left) for `insured_name` (including DBA if present) and `insured_email`.
3. Read CERTIFICATE HOLDER (bottom-left, above CANCELLATION) for `certificate_holder` (name, attention/contact, street address, city/state/zip, email).
4. For `general_liability`, `automobile_liability`, and `motor_truck_cargo`, extract policy numbers, dates (YYYY-MM-DD), and dollar limits ONLY when explicitly written on the form. Leave blank or note-only fields as null.
5. Set `general_liability_limit` to the integer dollar amount when present, and `gl_expiration_date` to YYYY-MM-DD when present.
6. Return valid JSON matching the schema.
"""


def _parse_currency_to_int(value: Optional[str]) -> Optional[int]:
    if not value:
        return None
    cleaned = re.sub(r"[^0-9.]", "", value)
    if not cleaned:
        return None
    try:
        return int(float(cleaned))
    except ValueError:
        return None


def _is_transient_503(err: Exception) -> bool:
    msg = str(err).upper()
    return "503" in msg or "UNAVAILABLE" in msg or "HIGH DEMAND" in msg


def parse_coi(
    client: genai.Client,
    pdf_path: str,
    primary_model: Optional[str] = None,
    fallback_model: Optional[str] = None,
) -> COIExtraction:
    models_to_try: list[str] = []
    for candidate in [
        primary_model or os.getenv("GEMINI_MODEL"),
        fallback_model or os.getenv("GEMINI_FALLBACK_MODEL"),
        "gemini-3.5-flash-lite",
    ]:
        if candidate and candidate not in models_to_try:
            models_to_try.append(candidate)

    uploaded_file = client.files.upload(file=pdf_path)
    last_error: Optional[Exception] = None

    try:
        for model_name in models_to_try:
            for attempt in range(3):
                try:
                    response = client.models.generate_content(
                        model=model_name,
                        contents=[uploaded_file, EXTRACTION_PROMPT],
                        config=types.GenerateContentConfig(
                            response_mime_type="application/json",
                            response_schema=COIExtraction,
                            temperature=0.1,
                        ),
                    )

                    if response.parsed is not None and isinstance(response.parsed, COIExtraction):
                        parsed = response.parsed
                    else:
                        raw_text = (response.text or "").strip()
                        if raw_text.startswith("```"):
                            raw_text = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_text, flags=re.S)
                        parsed = COIExtraction.model_validate(json.loads(raw_text))

                    if parsed.general_liability and not parsed.gl_expiration_date:
                        parsed.gl_expiration_date = parsed.general_liability.expiration_date

                    if parsed.general_liability_limit is None and parsed.general_liability:
                        parsed.general_liability_limit = _parse_currency_to_int(
                            parsed.general_liability.each_occurrence
                            or parsed.general_liability.limit_summary
                        )

                    if parsed.general_liability:
                        if parsed.general_liability.addl_insr:
                            parsed.is_additional_insured_checked = True
                        if parsed.general_liability.subr_wvd:
                            parsed.is_subrogation_waived = True

                    return parsed

                except APIError as err:
                    last_error = err
                    if _is_transient_503(err) and attempt < 2:
                        time.sleep(1.5 * (attempt + 1))
                        continue
                    raise
                except Exception as err:
                    last_error = err
                    if _is_transient_503(err) and attempt < 2:
                        time.sleep(1.5 * (attempt + 1))
                        continue
                    raise
    finally:
        try:
            client.files.delete(name=uploaded_file.name)
        except Exception:
            pass

    if last_error is not None:
        raise last_error
    raise RuntimeError("COI extraction returned no result.")