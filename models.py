from datetime import datetime
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import declarative_base, relationship

Base = declarative_base()


class Customer(Base):
    __tablename__ = "customers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    slug = Column(String(120), unique=True, nullable=False, index=True)
    cert_holder_name = Column(String(255), nullable=False)
    cert_holder_address = Column(Text, nullable=False)
    tms_provider = Column(String(64), nullable=False, default="webhook")
    tms_config = Column(JSON, nullable=False, default=dict)
    inbound_email_address = Column(String(255), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    carriers = relationship("Carrier", back_populates="customer", cascade="all, delete-orphan")
    coi_requests = relationship("COIRequest", back_populates="customer", cascade="all, delete-orphan")


class Carrier(Base):
    __tablename__ = "carriers"

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, ForeignKey("customers.id", ondelete="CASCADE"), nullable=False, index=True)
    legal_name = Column(String(255), nullable=False, index=True)
    dot_number = Column(String(64), nullable=True, index=True)
    mc_number = Column(String(64), nullable=True, index=True)
    nsc_number = Column(String(64), nullable=True, index=True)
    broker_email = Column(String(255), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    customer = relationship("Customer", back_populates="carriers")
    coi_requests = relationship("COIRequest", back_populates="carrier", cascade="all, delete-orphan")


class COIRequest(Base):
    __tablename__ = "coi_requests"
    __table_args__ = (
        UniqueConstraint("source_platform", "external_event_id", name="uq_coi_source_external_event"),
    )

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, ForeignKey("customers.id", ondelete="CASCADE"), nullable=False, index=True)
    carrier_id = Column(Integer, ForeignKey("carriers.id", ondelete="CASCADE"), nullable=False, index=True)
    source_platform = Column(String(64), nullable=False, index=True)
    external_event_id = Column(String(255), nullable=False)
    recipient_email = Column(String(255), nullable=True)
    status = Column(String(64), nullable=False, default="INGESTED", index=True)
    certificate_id = Column(Integer, nullable=True, index=True)
    last_error = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    customer = relationship("Customer", back_populates="coi_requests")
    carrier = relationship("Carrier", back_populates="coi_requests")
    email_events = relationship("EmailEvent", back_populates="coi_request", cascade="all, delete-orphan")
    tms_sync_logs = relationship("TmsSyncLog", back_populates="coi_request", cascade="all, delete-orphan")


class EmailEvent(Base):
    __tablename__ = "email_events"

    id = Column(Integer, primary_key=True, index=True)
    coi_request_id = Column(Integer, ForeignKey("coi_requests.id", ondelete="CASCADE"), nullable=False, index=True)
    direction = Column(String(32), nullable=False, index=True)
    provider_message_id = Column(String(255), nullable=True, unique=True, index=True)
    from_address = Column(String(255), nullable=False)
    to_address = Column(String(255), nullable=False)
    subject = Column(String(500), nullable=True)
    raw_body_text = Column(Text, nullable=True)
    attachment_count = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    coi_request = relationship("COIRequest", back_populates="email_events")


class TmsSyncLog(Base):
    __tablename__ = "tms_sync_logs"

    id = Column(Integer, primary_key=True, index=True)
    coi_request_id = Column(Integer, ForeignKey("coi_requests.id", ondelete="CASCADE"), nullable=False, index=True)
    certificate_id = Column(Integer, nullable=False, index=True)
    target_system = Column(String(64), nullable=False)
    idempotency_key = Column(String(255), nullable=False, index=True)
    status = Column(String(32), nullable=False, index=True)
    http_status = Column(Integer, nullable=True)
    response_snippet = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    coi_request = relationship("COIRequest", back_populates="tms_sync_logs")


class DemoTrial(Base):
    __tablename__ = "demo_trials"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    coi_extracts_used = Column(Integer, default=0, nullable=False)
    max_free_extracts = Column(Integer, default=1, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class QuoteRequest(Base):
    __tablename__ = "quote_requests"

    id = Column(Integer, primary_key=True, index=True)
    company_name = Column(String(255), nullable=False)
    contact_name = Column(String(255), nullable=False)
    email = Column(String(255), index=True, nullable=False)
    estimated_monthly_cois = Column(String(100), nullable=False)
    tms_system = Column(String(120), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)