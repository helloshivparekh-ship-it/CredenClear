import pymupdf
from pydantic import BaseModel, Field
from typing import Optional

from google import genai
from google.genai import types


class PolicySummary(BaseModel):
    policy_number: Optional[str] = Field(default=None, description="Policy number if listed")
    expiration_date: Optional[str] = Field(default=None, description="Expiration date in YYYY-MM-DD format")
    limit_summary: Optional[str] = Field(default=None, description="Main coverage limit or CSL string, e.g. $1,000,000")


class COIExtraction(BaseModel):
    producer_name: Optional[str] = Field(default=None, description="Name and address of the insurance agency/producer issuing the certificate")
    insured_name: Optional[str] = Field(default=None, description="Name of the insured company or contractor")

    # General Liability
    has_general_liability: bool = Field(default=False, description="Is Commercial General Liability checked?")
    general_liability_limit: Optional[int] = Field(default=None, description="The 'Each Occurrence' limit as a raw integer (e.g., 1000000). Null if not found.")
    gl_expiration_date: Optional[str] = Field(default=None, description="Expiration date of the General Liability policy in YYYY-MM-DD format")
    is_additional_insured_checked: bool = Field(default=False, description="Is the 'ADDL INSR' box checked for General Liability?")
    is_subrogation_waived: bool = Field(default=False, description="Is the 'SUBR WVD' box checked for General Liability?")
    general_liability: Optional[PolicySummary] = Field(default=None, description="Summary object for General Liability")

    # Automobile Liability & Motor Truck Cargo
    automobile_liability: Optional[PolicySummary] = Field(default=None, description="Summary object for Automobile Liability")
    motor_truck_cargo: Optional[PolicySummary] = Field(default=None, description="Summary object for Motor Truck Cargo if present")

    # Workers Compensation
    has_workers_comp: bool = Field(default=False, description="Is there a Workers Compensation policy listed?")
    wc_statutory_limits: bool = Field(default=False, description="Is the 'WC STATUTORY LIMITS' box checked?")

    # Metadata
    confidence_score: float = Field(default=0.0, description="Confidence score from 0.0 to 1.0 on the accuracy of this extraction")
    flagged_for_human_review: bool = Field(default=False, description="True if the text is blurry, handwritten, ambiguous, or low-confidence")


def pdf_to_image_bytes(pdf_path: str) -> bytes:
    doc = pymupdf.open(pdf_path)
    try:
        page = doc.load_page(0)
        pix = page.get_pixmap(dpi=150)
        return pix.tobytes("png")
    finally:
        doc.close()


def parse_coi(client: genai.Client, pdf_path: str) -> COIExtraction:
    image_bytes = pdf_to_image_bytes(pdf_path)

    prompt = (
        "You are an expert commercial insurance compliance officer. "
        "Examine this Certificate of Insurance (ACORD 25 form). "
        "Extract the requested fields accurately, including policy numbers, limits, and YYYY-MM-DD expiration dates. "
        "Pay close attention to 'EACH OCCURRENCE', 'GENERAL AGGREGATE', combined single limits, "
        "and small checkboxes like 'ADDL INSR', 'SUBR WVD', and 'WC STATUTORY LIMITS'."
    )

    response = client.models.generate_content(
        model="gemini-4-hydrogen",
        contents=[
            prompt,
            types.Part.from_bytes(data=image_bytes, mime_type="image/png"),
        ],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=COIExtraction,
            temperature=0.0,
        ),
    )

    return response.parsed