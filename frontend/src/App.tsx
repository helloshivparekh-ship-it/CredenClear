import React, { useState } from "react";

const API_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env
    ?.VITE_API_BASE_URL?.trim() || "http://127.0.0.1:8001";

interface DemoUnlockResponse {
  email: string;
  extracts_used: number;
  max_free_extracts: number;
  remaining_free_extracts: number;
}

interface ExtractResponse {
  status?: string;
  source_file?: string;
  latency_ms?: number;
  confidence_score?: number;
  document_type?: string;
  demo_remaining?: number;
  extracted_data?: {
    producer_name?: string | null;
    insured_name?: string | null;
    certificate_holder?: string | null;
    policies?: {
      general_liability?: {
        policy_number?: string | null;
        expiration_date?: string | null;
        addl_insr?: boolean;
        subr_wvd?: boolean;
        limits?: Record<string, string>;
      };
      automobile_liability?: {
        policy_number?: string | null;
        expiration_date?: string | null;
        any_auto?: boolean;
        combined_single_limit?: string | null;
      } | null;
      motor_truck_cargo?: {
        policy_number?: string | null;
        expiration_date?: string | null;
        cargo_limit?: string | null;
        deductible?: string | null;
        status?: string;
      } | null;
    };
  };
  validation?: {
    passed?: boolean;
    violations?: Array<string | Record<string, unknown>>;
  };
  detail?: string;
}

export default function App() {
  // 1-Free-Demo state
  const [demoEmail, setDemoEmail] = useState("");
  const [demoSession, setDemoSession] = useState<DemoUnlockResponse | null>(
    null
  );
  const [unlockLoading, setUnlockLoading] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [extractLoading, setExtractLoading] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractResult, setExtractResult] = useState<ExtractResponse | null>(
    null
  );

  // Quote form state
  const [companyName, setCompanyName] = useState("");
  const [contactName, setContactName] = useState("");
  const [quoteEmail, setQuoteEmail] = useState("");
  const [monthlyCois, setMonthlyCois] = useState("100–500 COIs / mo");
  const [tmsSystem, setTmsSystem] = useState("");
  const [notes, setNotes] = useState("");
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteId, setQuoteId] = useState<number | null>(null);

  async function handleUnlockDemo(e: React.FormEvent) {
    e.preventDefault();
    setUnlockError(null);
    setExtractError(null);

    const trimmed = demoEmail.trim().toLowerCase();
    if (!trimmed) {
      setUnlockError("Please enter a work email to unlock your free demo.");
      return;
    }

    setUnlockLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/v1/demo/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUnlockError(data?.detail || "Could not unlock demo.");
        return;
      }
      setDemoSession(data);
      if (!quoteEmail) {
        setQuoteEmail(trimmed);
      }
    } catch {
      setUnlockError("Unable to reach the API server. Check that uvicorn is running.");
    } finally {
      setUnlockLoading(false);
    }
  }

  async function handleExtractSubmit(e: React.FormEvent) {
    e.preventDefault();
    setExtractError(null);
    setExtractResult(null);

    if (!demoSession) {
      setExtractError("Unlock your free demo with your email first.");
      return;
    }
    if (demoSession.remaining_free_extracts <= 0) {
      setExtractError(
        "Your 1 free demo extraction has been used. Request a custom quote below to continue."
      );
      return;
    }
    if (!selectedFile) {
      setExtractError("Please choose a COI PDF file first.");
      return;
    }

    setExtractLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("demo_email", demoSession.email);

      const res = await fetch(`${API_BASE}/api/extract`, {
        method: "POST",
        body: formData,
      });
      const data: ExtractResponse = await res.json();

      if (!res.ok) {
        if (res.status === 402) {
          setDemoSession((prev) =>
            prev ? { ...prev, extracts_used: prev.max_free_extracts, remaining_free_extracts: 0 } : prev
          );
        }
        setExtractError(data?.detail || "COI extraction failed.");
        return;
      }

      setExtractResult(data);
      setDemoSession((prev) => {
        if (!prev) return prev;
        const remaining =
          typeof data.demo_remaining === "number"
            ? data.demo_remaining
            : Math.max(0, prev.remaining_free_extracts - 1);
        const used = prev.max_free_extracts - remaining;
        return {
          ...prev,
          extracts_used: used,
          remaining_free_extracts: remaining,
        };
      });
    } catch {
      setExtractError("Network error while uploading the PDF.");
    } finally {
      setExtractLoading(false);
    }
  }

  async function handleQuoteSubmit(e: React.FormEvent) {
    e.preventDefault();
    setQuoteError(null);
    setQuoteId(null);

    if (!companyName.trim() || !contactName.trim() || !quoteEmail.trim()) {
      setQuoteError("Company name, contact name, and email are required.");
      return;
    }

    setQuoteLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/v1/quotes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_name: companyName.trim(),
          contact_name: contactName.trim(),
          email: quoteEmail.trim().toLowerCase(),
          estimated_monthly_cois: monthlyCois.trim() || "100–500 COIs / mo",
          tms_system: tmsSystem.trim() || null,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQuoteError(data?.detail || "Could not submit quote request.");
        return;
      }
      setQuoteId(data.quote_id ?? 1);
      setCompanyName("");
      setContactName("");
      setTmsSystem("");
      setNotes("");
    } catch {
      setQuoteError("Unable to submit quote request right now.");
    } finally {
      setQuoteLoading(false);
    }
  }

  const remaining = demoSession?.remaining_free_extracts ?? 1;
  const gl = extractResult?.extracted_data?.policies?.general_liability;
  const al = extractResult?.extracted_data?.policies?.automobile_liability;
  const cargo = extractResult?.extracted_data?.policies?.motor_truck_cargo;

  return (
    <div
      style={{
        fontFamily:
          'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        backgroundColor: "#f8fafc",
        color: "#0f172a",
        minHeight: "100vh",
      }}
    >
      {/* Top Nav */}
      <header
        style={{
          backgroundColor: "#ffffff",
          borderBottom: "1px solid #e2e8f0",
          padding: "16px 24px",
        }}
      >
        <div
          style={{
            maxWidth: 1120,
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                display: "inline-block",
                width: 10,
                height: 10,
                borderRadius: "50%",
                backgroundColor: "#0284c7",
              }}
            />
            <strong style={{ fontSize: 18, letterSpacing: "-0.01em" }}>
              CredenClear
            </strong>
          </div>
          <nav style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 14 }}>
            <a href="#how-it-works" style={{ color: "#334155", textDecoration: "none" }}>
              How It Works
            </a>
            <a href="#free-demo" style={{ color: "#334155", textDecoration: "none" }}>
              1-Free-Demo
            </a>
            <a
              href="#request-quote"
              style={{
                backgroundColor: "#0f172a",
                color: "#ffffff",
                padding: "8px 14px",
                borderRadius: 8,
                textDecoration: "none",
                fontWeight: 600,
              }}
            >
              Get a Quote
            </a>
          </nav>
        </div>
      </header>

      <main style={{ maxWidth: 1120, margin: "0 auto", padding: "48px 24px 72px" }}>
        {/* Hero */}
        <section style={{ maxWidth: 760, marginBottom: 48 }}>
          <div
            style={{
              display: "inline-block",
              backgroundColor: "#e0f2fe",
              color: "#0369a1",
              fontSize: 12,
              fontWeight: 700,
              padding: "4px 10px",
              borderRadius: 999,
              marginBottom: 14,
            }}
          >
            FREIGHT &amp; CARRIER COMPLIANCE AUTOMATION
          </div>
          <h1
            style={{
              fontSize: "clamp(2rem, 4vw, 3rem)",
              lineHeight: 1.12,
              margin: "0 0 16px",
              letterSpacing: "-0.02em",
            }}
          >
            Automate COI collection, compliance checks, and TMS updates.
          </h1>
          <p style={{ fontSize: 17, lineHeight: 1.6, color: "#475569", margin: 0 }}>
            Ingest carrier onboarding events, request certificates naming your
            company as Certificate Holder, extract and validate coverage from
            incoming PDFs, and push approved records straight into your
            customer&apos;s TMS.
          </p>
        </section>

        {/* Workflow Strip */}
        <section
          id="how-it-works"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 16,
            marginBottom: 48,
          }}
        >
          {[
            {
              step: "01",
              title: "Onboarding Intake",
              desc: "Capture carrier events idempotently from onboarding webhooks and queue broker COI requests.",
            },
            {
              step: "02",
              title: "PDF Extraction & Rules",
              desc: "Parse ACORD 25 and cargo coverages, verify limits and endorsements, and flag exceptions.",
            },
            {
              step: "03",
              title: "1-Way TMS Push",
              desc: "Send validated carrier insurance data and audit logs directly to the customer's TMS webhook.",
            },
          ].map((item) => (
            <div
              key={item.step}
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: 12,
                padding: 20,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: "#0284c7", marginBottom: 6 }}>
                STEP {item.step}
              </div>
              <h2 style={{ fontSize: 16, margin: "0 0 8px" }}>{item.title}</h2>
              <p style={{ fontSize: 14, color: "#475569", lineHeight: 1.5, margin: 0 }}>
                {item.desc}
              </p>
            </div>
          ))}
        </section>

        {/* 1-Free-Demo + Quote Grid */}
        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
            gap: 28,
            alignItems: "start",
          }}
        >
          {/* 1-Free-Demo Card */}
          <div
            id="free-demo"
            style={{
              backgroundColor: "#ffffff",
              border: "1px solid #cbd5e1",
              borderRadius: 14,
              padding: 24,
              boxShadow: "0 4px 16px rgba(15, 23, 42, 0.04)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                marginBottom: 8,
              }}
            >
              <h2 style={{ fontSize: 20, margin: 0 }}>1-Free-Demo COI Check</h2>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  padding: "4px 10px",
                  borderRadius: 999,
                  backgroundColor: remaining > 0 ? "#dcfce7" : "#fee2e2",
                  color: remaining > 0 ? "#166534" : "#991b1b",
                }}
              >
                {remaining} free left
              </span>
            </div>
            <p style={{ fontSize: 14, color: "#475569", margin: "0 0 18px" }}>
              Enter your work email to unlock 1 free live COI PDF extraction and
              compliance check.
            </p>

            {/* Step A: Email Gate */}
            <form onSubmit={handleUnlockDemo} style={{ marginBottom: 20 }}>
              <label
                htmlFor="demo-email"
                style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}
              >
                Work Email
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  id="demo-email"
                  type="email"
                  required
                  placeholder="you@freightcompany.com"
                  value={demoEmail}
                  onChange={(e) => setDemoEmail(e.target.value)}
                  style={{
                    flex: 1,
                    padding: "10px 12px",
                    borderRadius: 8,
                    border: "1px solid #cbd5e1",
                    fontSize: 14,
                  }}
                />
                <button
                  type="submit"
                  disabled={unlockLoading}
                  style={{
                    padding: "10px 16px",
                    borderRadius: 8,
                    border: "none",
                    backgroundColor: "#0284c7",
                    color: "#ffffff",
                    fontWeight: 600,
                    fontSize: 14,
                    cursor: "pointer",
                  }}
                >
                  {unlockLoading ? "Checking..." : "Unlock Demo"}
                </button>
              </div>
              {unlockError && (
                <p style={{ color: "#b91c1c", fontSize: 13, margin: "8px 0 0" }}>
                  {unlockError}
                </p>
              )}
              {demoSession && (
                <p style={{ color: "#15803d", fontSize: 13, margin: "8px 0 0" }}>
                  Unlocked for <strong>{demoSession.email}</strong> (
                  {demoSession.extracts_used}/{demoSession.max_free_extracts} used).
                </p>
              )}
            </form>

            {/* Step B: PDF Upload */}
            <form onSubmit={handleExtractSubmit}>
              <label
                htmlFor="coi-pdf"
                style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}
              >
                Upload COI (PDF)
              </label>
              <input
                id="coi-pdf"
                type="file"
                accept="application/pdf,.pdf"
                disabled={!demoSession || remaining <= 0 || extractLoading}
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                style={{
                  display: "block",
                  width: "100%",
                  marginBottom: 12,
                  fontSize: 13,
                }}
              />
              <button
                type="submit"
                disabled={!demoSession || remaining <= 0 || !selectedFile || extractLoading}
                style={{
                  width: "100%",
                  padding: "11px 16px",
                  borderRadius: 8,
                  border: "none",
                  backgroundColor:
                    !demoSession || remaining <= 0 || !selectedFile ? "#94a3b8" : "#0f172a",
                  color: "#ffffff",
                  fontWeight: 600,
                  fontSize: 14,
                  cursor:
                    !demoSession || remaining <= 0 || !selectedFile ? "not-allowed" : "pointer",
                }}
              >
                {extractLoading ? "Extracting & Validating..." : "Run Free COI Extraction"}
              </button>

              {extractError && (
                <div
                  style={{
                    marginTop: 12,
                    padding: 12,
                    borderRadius: 8,
                    backgroundColor: "#fef2f2",
                    border: "1px solid #fecaca",
                    color: "#991b1b",
                    fontSize: 13,
                  }}
                >
                  {extractError}{" "}
                  <a href="#request-quote" style={{ color: "#991b1b", fontWeight: 700 }}>
                    Request a quote →
                  </a>
                </div>
              )}
            </form>

            {/* Extraction Result */}
            {extractResult && (
              <div
                style={{
                  marginTop: 18,
                  padding: 14,
                  borderRadius: 10,
                  backgroundColor: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  fontSize: 13,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 8,
                  }}
                >
                  <strong>Extraction Summary</strong>
                  <span
                    style={{
                      fontWeight: 700,
                      color: extractResult.validation?.passed ? "#15803d" : "#b45309",
                    }}
                  >
                    {extractResult.validation?.passed ? "COMPLIANT" : "REVIEW NEEDED"}
                  </span>
                </div>
                <div style={{ display: "grid", gap: 4, color: "#334155" }}>
                  <div>
                    <strong>Insured:</strong>{" "}
                    {extractResult.extracted_data?.insured_name || "—"}
                  </div>
                  <div>
                    <strong>Producer:</strong>{" "}
                    {extractResult.extracted_data?.producer_name || "—"}
                  </div>
                  <div>
                    <strong>GL Occurrence / Exp:</strong>{" "}
                    {gl?.limits?.each_occurrence || "—"} ·{" "}
                    {gl?.expiration_date || "—"}
                  </div>
                  {al && (
                    <div>
                      <strong>Auto Liability:</strong>{" "}
                      {al.combined_single_limit || "—"} (Exp:{" "}
                      {al.expiration_date || "—"})
                    </div>
                  )}
                  {cargo && (
                    <div>
                      <strong>Motor Truck Cargo:</strong>{" "}
                      {cargo.cargo_limit || "—"} (Exp:{" "}
                      {cargo.expiration_date || "—"})
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Quote / Onboarding Request Form */}
          <div
            id="request-quote"
            style={{
              backgroundColor: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: 14,
              padding: 24,
              boxShadow: "0 4px 16px rgba(15, 23, 42, 0.04)",
            }}
          >
            <h2 style={{ fontSize: 20, margin: "0 0 8px" }}>
              Request Custom Quote &amp; TMS Setup
            </h2>
            <p style={{ fontSize: 14, color: "#475569", margin: "0 0 18px" }}>
              Need ongoing automated COI collection, broker outreach, and 1-way
              TMS webhook sync? Tell us about your operation.
            </p>

            <form onSubmit={handleQuoteSubmit} style={{ display: "grid", gap: 12 }}>
              <div>
                <label
                  htmlFor="quote-company"
                  style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}
                >
                  Company Name *
                </label>
                <input
                  id="quote-company"
                  type="text"
                  required
                  placeholder="Northstar Freight Lines"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "9px 12px",
                    borderRadius: 8,
                    border: "1px solid #cbd5e1",
                    fontSize: 14,
                  }}
                />
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                  gap: 12,
                }}
              >
                <div>
                  <label
                    htmlFor="quote-contact"
                    style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}
                  >
                    Your Name *
                  </label>
                  <input
                    id="quote-contact"
                    type="text"
                    required
                    placeholder="Alex Rivera"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "9px 12px",
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      fontSize: 14,
                    }}
                  />
                </div>

                <div>
                  <label
                    htmlFor="quote-email"
                    style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}
                  >
                    Work Email *
                  </label>
                  <input
                    id="quote-email"
                    type="email"
                    required
                    placeholder="alex@northstarfreight.com"
                    value={quoteEmail}
                    onChange={(e) => setQuoteEmail(e.target.value)}
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "9px 12px",
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      fontSize: 14,
                    }}
                  />
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                  gap: 12,
                }}
              >
                <div>
                  <label
                    htmlFor="quote-volume"
                    style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}
                  >
                    Estimated Monthly COIs
                  </label>
                  <select
                    id="quote-volume"
                    value={monthlyCois}
                    onChange={(e) => setMonthlyCois(e.target.value)}
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "9px 12px",
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      fontSize: 14,
                      backgroundColor: "#ffffff",
                    }}
                  >
                    <option value="Under 100 COIs / mo">Under 100 COIs / mo</option>
                    <option value="100–500 COIs / mo">100–500 COIs / mo</option>
                    <option value="500–2,500 COIs / mo">500–2,500 COIs / mo</option>
                    <option value="2,500+ COIs / mo">2,500+ COIs / mo</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="quote-tms"
                    style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}
                  >
                    TMS / Onboarding System
                  </label>
                  <input
                    id="quote-tms"
                    type="text"
                    placeholder="McLeod, Tai, Highway, Custom"
                    value={tmsSystem}
                    onChange={(e) => setTmsSystem(e.target.value)}
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "9px 12px",
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      fontSize: 14,
                    }}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="quote-notes"
                  style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}
                >
                  Compliance Rules or Notes
                </label>
                <textarea
                  id="quote-notes"
                  rows={3}
                  placeholder="Minimum GL limits, additional insured wording, Canadian NSC/DOT needs..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "9px 12px",
                    borderRadius: 8,
                    border: "1px solid #cbd5e1",
                    fontSize: 14,
                    resize: "vertical",
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={quoteLoading}
                style={{
                  marginTop: 4,
                  padding: "11px 16px",
                  borderRadius: 8,
                  border: "none",
                  backgroundColor: "#0f172a",
                  color: "#ffffff",
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: "pointer",
                }}
              >
                {quoteLoading ? "Submitting..." : "Submit Quote Request"}
              </button>

              {quoteError && (
                <p style={{ color: "#b91c1c", fontSize: 13, margin: 0 }}>{quoteError}</p>
              )}
              {quoteId !== null && (
                <div
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    backgroundColor: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    color: "#166534",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  Quote request #{quoteId} received. We'll follow up shortly.
                </div>
              )}
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}