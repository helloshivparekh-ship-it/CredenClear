from abc import ABC, abstractmethod
import base64
from dataclasses import dataclass
import hashlib
import hmac
import json
import os
from typing import Any, Optional
from urllib import error, request


@dataclass
class NormalizedOnboardingEvent:
    source_platform: str
    external_event_id: str
    customer_slug: str
    carrier_name: str
    broker_email: Optional[str]
    dot_number: Optional[str] = None
    mc_number: Optional[str] = None
    nsc_number: Optional[str] = None
    raw_payload: Optional[dict[str, Any]] = None


@dataclass
class TmsPushPayload:
    coi_request_id: int
    certificate_id: int
    carrier_name: str
    dot_number: Optional[str]
    mc_number: Optional[str]
    nsc_number: Optional[str]
    compliance_status: str
    gl_policy_number: Optional[str]
    gl_expiration_date: Optional[str]
    gl_limit: Optional[int]
    has_additional_insured: bool
    has_subrogation_waived: bool
    pdf_bytes: bytes
    pdf_filename: str
    idempotency_key: str


@dataclass
class TmsPushResult:
    success: bool
    external_reference_id: Optional[str] = None
    http_status: Optional[int] = None
    error_message: Optional[str] = None
    retryable: bool = False


class OnboardingAdapter(ABC):
    """1-way ingestion adapter from a carrier onboarding platform into CredenClear."""

    platform_name: str

    @abstractmethod
    def verify_signature(self, headers: dict[str, str], raw_body: bytes) -> bool:
        """Validate webhook authenticity before parsing."""

    @abstractmethod
    def parse_event(self, payload: dict[str, Any]) -> Optional[NormalizedOnboardingEvent]:
        """Convert a vendor webhook/export payload into CredenClear's standard event."""


class TmsAdapter(ABC):
    """1-way outbound adapter pushing verified COI data and documents to a customer's TMS."""

    system_name: str

    @abstractmethod
    def push_coi(self, customer_tms_config: dict[str, Any], data: TmsPushPayload) -> TmsPushResult:
        """Send verified COI metadata and PDF to the customer's TMS idempotently."""


def _get_nested(data: dict[str, Any], *paths: str) -> Any:
    """Safely fetch the first non-empty value across dot-separated key paths."""
    for path in paths:
        cur: Any = data
        found = True
        for part in path.split("."):
            if isinstance(cur, dict) and part in cur:
                cur = cur[part]
            else:
                found = False
                break
        if found and cur is not None and str(cur).strip() != "":
            return cur
    return None


def _normalize_headers(headers: dict[str, str]) -> dict[str, str]:
    return {k.lower(): v for k, v in (headers or {}).items()}


class HighwayOnboardingAdapter(OnboardingAdapter):
    """1-way webhook/ingestion adapter for Highway carrier onboarding events."""

    platform_name = "highway"

    def __init__(self, webhook_secret: Optional[str] = None, default_customer_slug: str = "default"):
        self.webhook_secret = (webhook_secret or os.getenv("HIGHWAY_WEBHOOK_SECRET") or "").strip()
        self.default_customer_slug = default_customer_slug

    def verify_signature(self, headers: dict[str, str], raw_body: bytes) -> bool:
        # Allow unsigned payloads only when no webhook secret is configured
        if not self.webhook_secret:
            return True

        norm_headers = _normalize_headers(headers)
        provided_sig = (
            norm_headers.get("x-highway-signature")
            or norm_headers.get("x-signature-256")
            or norm_headers.get("x-signature")
            or ""
        ).strip()
        if not provided_sig:
            return False

        # Support optional "sha256=" prefix
        if provided_sig.lower().startswith("sha256="):
            provided_sig = provided_sig.split("=", 1)[1].strip()

        expected_hex = hmac.new(
            self.webhook_secret.encode("utf-8"),
            raw_body,
            hashlib.sha256,
        ).hexdigest()

        return hmac.compare_digest(provided_sig.lower(), expected_hex.lower())

    def parse_event(self, payload: dict[str, Any]) -> Optional[NormalizedOnboardingEvent]:
        if not isinstance(payload, dict) or not payload:
            return None

        event_id = _get_nested(
            payload,
            "event_id",
            "id",
            "webhook_id",
            "data.event_id",
            "data.id",
        )
        carrier_name = _get_nested(
            payload,
            "carrier_name",
            "carrier.legal_name",
            "carrier.name",
            "data.carrier.legal_name",
            "data.carrier.name",
            "data.carrier_name",
        )
        if not carrier_name:
            return None

        customer_slug = _get_nested(
            payload,
            "customer_slug",
            "customer.slug",
            "tenant_slug",
            "data.customer_slug",
            "data.customer.slug",
        ) or self.default_customer_slug

        broker_email = _get_nested(
            payload,
            "broker_email",
            "producer_email",
            "insurance.producer_email",
            "insurance.broker_email",
            "insurance_agent.email",
            "data.insurance.producer_email",
            "data.insurance.broker_email",
            "data.broker_email",
            "carrier.email",
        )

        dot_number = _get_nested(
            payload,
            "dot_number",
            "usdot",
            "carrier.dot_number",
            "carrier.usdot",
            "data.carrier.dot_number",
        )
        mc_number = _get_nested(
            payload,
            "mc_number",
            "docket_number",
            "carrier.mc_number",
            "carrier.docket_number",
            "data.carrier.mc_number",
        )
        nsc_number = _get_nested(
            payload,
            "nsc_number",
            "carrier.nsc_number",
            "carrier.nsc",
            "data.carrier.nsc_number",
        )

        fallback_seed = f"{customer_slug}:{carrier_name}:{dot_number or ''}:{mc_number or ''}"
        resolved_event_id = str(
            event_id or hashlib.sha256(fallback_seed.encode("utf-8")).hexdigest()[:24]
        )

        return NormalizedOnboardingEvent(
            source_platform=self.platform_name,
            external_event_id=resolved_event_id,
            customer_slug=str(customer_slug).strip(),
            carrier_name=str(carrier_name).strip(),
            broker_email=str(broker_email).strip() if broker_email else None,
            dot_number=str(dot_number).strip() if dot_number else None,
            mc_number=str(mc_number).strip() if mc_number else None,
            nsc_number=str(nsc_number).strip() if nsc_number else None,
            raw_payload=payload,
        )


class WebhookTmsAdapter(TmsAdapter):
    """1-way outbound webhook adapter that pushes verified COI data to a customer TMS."""

    system_name = "webhook"

    def __init__(self, timeout_seconds: float = 15.0, include_pdf_base64: bool = True):
        self.timeout_seconds = timeout_seconds
        self.include_pdf_base64 = include_pdf_base64

    def push_coi(self, customer_tms_config: dict[str, Any], data: TmsPushPayload) -> TmsPushResult:
        webhook_url = str((customer_tms_config or {}).get("webhook_url") or "").strip()
        if not webhook_url:
            return TmsPushResult(
                success=False,
                error_message="Missing webhook_url in customer_tms_config.",
                retryable=False,
            )

        body_dict: dict[str, Any] = {
            "event": "coi.verified",
            "coi_request_id": data.coi_request_id,
            "certificate_id": data.certificate_id,
            "idempotency_key": data.idempotency_key,
            "carrier": {
                "name": data.carrier_name,
                "dot_number": data.dot_number,
                "mc_number": data.mc_number,
                "nsc_number": data.nsc_number,
            },
            "compliance": {
                "status": data.compliance_status,
                "gl_policy_number": data.gl_policy_number,
                "gl_expiration_date": data.gl_expiration_date,
                "gl_limit": data.gl_limit,
                "has_additional_insured": data.has_additional_insured,
                "has_subrogation_waived": data.has_subrogation_waived,
            },
            "document": {
                "file_name": data.pdf_filename,
                "content_type": "application/pdf",
            },
        }
        if self.include_pdf_base64 and data.pdf_bytes:
            body_dict["document"]["content_base64"] = base64.b64encode(data.pdf_bytes).decode("ascii")

        raw_body = json.dumps(body_dict).encode("utf-8")
        headers: dict[str, str] = {
            "Content-Type": "application/json",
            "Idempotency-Key": data.idempotency_key,
            "User-Agent": "CredenClear-TMS-Push/1.0",
        }

        auth_token = str((customer_tms_config or {}).get("auth_token") or "").strip()
        if auth_token:
            headers["Authorization"] = f"Bearer {auth_token}"

        signing_secret = str((customer_tms_config or {}).get("signing_secret") or "").strip()
        if signing_secret:
            sig = hmac.new(signing_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
            headers["X-CredenClear-Signature"] = f"sha256={sig}"

        req = request.Request(url=webhook_url, data=raw_body, headers=headers, method="POST")

        try:
            with request.urlopen(req, timeout=self.timeout_seconds) as resp:
                status_code = resp.getcode()
                resp_text = resp.read().decode("utf-8", errors="replace")[:500]
                ext_ref: Optional[str] = None
                try:
                    parsed_resp = json.loads(resp_text)
                    if isinstance(parsed_resp, dict):
                        ext_ref = str(
                            parsed_resp.get("id")
                            or parsed_resp.get("reference_id")
                            or parsed_resp.get("coi_id")
                            or ""
                        ) or None
                except ValueError:
                    pass

                if 200 <= status_code < 300:
                    return TmsPushResult(
                        success=True,
                        external_reference_id=ext_ref,
                        http_status=status_code,
                        retryable=False,
                    )

                return TmsPushResult(
                    success=False,
                    http_status=status_code,
                    error_message=f"Unexpected HTTP {status_code}: {resp_text}",
                    retryable=status_code in (408, 429) or status_code >= 500,
                )

        except error.HTTPError as http_err:
            err_body = http_err.read().decode("utf-8", errors="replace")[:500]
            code = http_err.code
            return TmsPushResult(
                success=False,
                http_status=code,
                error_message=f"HTTP {code}: {err_body}",
                retryable=code in (408, 429) or code >= 500,
            )
        except Exception as exc:
            return TmsPushResult(
                success=False,
                error_message=f"Request error: {exc}",
                retryable=True,
            )