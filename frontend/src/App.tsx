import React, { useCallback, useEffect, useRef, useState } from "react";

const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? "http://127.0.0.1:8000"
    : "https://credenclear-api.onrender.com");

const ACCESS_CODE = String(import.meta.env.VITE_ACCESS_CODE || "").trim();

type TabKey = "audit" | "rules" | "history";

interface CertificateRecord {
  id: number;
  file_name: string;
  producer_name: string | null;
  insured_name: string | null;
  gl_limit: number | null;
  gl_expiration_date: string | null;
  has_additional_insured: boolean;
  has_subrogation_waived: boolean;
  compliance_status: string;
  violations: unknown[];
  confidence_score: number | string | null;
  created_at: string;
}

interface ExtractResponse {
  status?: string;
  source_file?: string;
  latency_ms?: number;
  confidence_score?: number;
  document_type?: string;
  record_id?: number;
  extracted_data?: {
    producer_name?: string | null;
    producer_email?: string | null;
    insured_name?: string | null;
    insured_email?: string | null;
    certificate_holder?: string | null;
    description_of_operations?: string | null;
    policies?: {
      general_liability?: {
        policy_number?: string | null;
        effective_date?: string | null;
        expiration_date?: string | null;
        addl_insr?: boolean;
        subr_wvd?: boolean;
        limits?: {
          each_occurrence?: string | null;
          general_aggregate?: string | null;
          damage_to_rented_premises?: string | null;
        };
      } | null;
      automobile_liability?: {
        policy_number?: string | null;
        effective_date?: string | null;
        expiration_date?: string | null;
        any_auto?: boolean;
        combined_single_limit?: string | null;
      } | null;
      motor_truck_cargo?: {
        policy_number?: string | null;
        effective_date?: string | null;
        expiration_date?: string | null;
        cargo_limit?: string | null;
        deductible?: string | null;
        status?: string | null;
      } | null;
    };
  };
  validation?: {
    passed?: boolean;
    summary?: string;
    violations?: unknown[];
    rules?: Array<{
      name?: string;
      rule?: string;
      passed?: boolean;
      ok?: boolean;
      message?: string;
    }>;
  };
  alert_status?: unknown;
}

function displayVal(val: unknown): { text: string; empty: boolean } {
  if (val === null || val === undefined || String(val).trim() === "") {
    return { text: "Not listed", empty: true };
  }
  return { text: String(val), empty: false };
}

function formatRuleItem(item: unknown): string {
  if (typeof item === "string") return item;
  if (item && typeof item === "object") {
    const obj = item as Record<string, unknown>;
    return String(obj.message || obj.reason || obj.rule || JSON.stringify(obj));
  }
  return String(item);
}

function formatAlertText(alertStatus: unknown): string | null {
  if (!alertStatus) return null;
  if (typeof alertStatus === "string") return alertStatus;
  if (typeof alertStatus === "object") {
    const obj = alertStatus as Record<string, unknown>;
    if (Array.isArray(obj.alerts) && obj.alerts.length > 0) {
      return obj.alerts.map(formatRuleItem).join(" • ");
    }
    if (obj.message) return String(obj.message);
    if (obj.status && String(obj.status).toUpperCase() !== "NONE") {
      return `Expiration Alert: ${obj.status}`;
    }
  }
  return null;
}

export default function App() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (!ACCESS_CODE) return true;
    try {
      return sessionStorage.getItem("credenclear-unlocked") === "1";
    } catch {
      return false;
    }
  });
  const [passcodeInput, setPasscodeInput] = useState("");
  const [passcodeError, setPasscodeError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>("audit");
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      const saved = localStorage.getItem("credenclear-theme");
      return saved === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

  const [apiState, setApiState] = useState<"checking" | "online" | "offline">("checking");
  const [apiLabel, setApiLabel] = useState("Connecting...");

  const [isProcessing, setIsProcessing] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState<string>("No PDF selected");
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [result, setResult] = useState<ExtractResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [history, setHistory] = useState<CertificateRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeBlobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("credenclear-theme", theme);
    } catch {
      // Ignore storage restrictions
    }
  }, [theme]);

  const checkHealth = useCallback(async () => {
    setApiState("checking");
    setApiLabel("Checking API...");
    try {
      const res = await fetch(`${API_BASE_URL}/`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setApiState("online");
      setApiLabel(data.use_mock_extraction ? "API Online (Mock)" : `API Online • ${data.model || "Gemini"}`);
    } catch {
      setApiState("offline");
      setApiLabel("API Offline");
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/certificates`);
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) {
        setHistory(data);
      }
    } catch {
      // Keep existing history if offline
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    void checkHealth();
    void loadHistory();
  }, [unlocked, checkHealth, loadHistory]);

  useEffect(() => {
    return () => {
      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
      }
    };
  }, []);

  if (!unlocked) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          padding: "1.5rem",
          background: "var(--bg)",
          color: "var(--text)",
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (passcodeInput.trim() === ACCESS_CODE) {
              try {
                sessionStorage.setItem("credenclear-unlocked", "1");
              } catch {
                // Ignore storage restrictions
              }
              setUnlocked(true);
              setPasscodeError(null);
            } else {
              setPasscodeError("Incorrect access code. Try again.");
            }
          }}
          style={{
            width: "100%",
            maxWidth: "380px",
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-lg)",
            padding: "1.5rem",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.75rem" }}>
            <span className="brand-pill">Private Preview</span>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
            >
              {theme === "light" ? "Dark" : "Light"}
            </button>
          </div>
          <h1 className="page-title" style={{ fontSize: "1.2rem", marginBottom: "0.35rem" }}>
            CredenClear Access Gate
          </h1>
          <p className="page-desc" style={{ marginBottom: "1rem" }}>
            Enter your access code to view the COI verification dashboard.
          </p>
          <input
            type="password"
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder="Access code"
            autoFocus
            style={{
              width: "100%",
              padding: "0.6rem 0.75rem",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--border-strong)",
              background: "var(--surface-alt)",
              color: "var(--text)",
              marginBottom: "0.75rem",
              boxSizing: "border-box",
            }}
          />
          {passcodeError && (
            <p style={{ fontSize: "0.82rem", color: "var(--fail-solid)", margin: "0 0 0.75rem" }}>
              {passcodeError}
            </p>
          )}
          <button type="submit" className="btn btn-primary" style={{ width: "100%" }}>
            Unlock Dashboard
          </button>
        </form>
      </div>
    );
  }

  const handleUploadFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setErrorMessage("Please upload a valid PDF (.pdf) Certificate of Insurance.");
      return;
    }

    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
    }
    const nextUrl = URL.createObjectURL(file);
    activeBlobUrlRef.current = nextUrl;

    setPdfPreviewUrl(nextUrl);
    setSelectedFileName(file.name);
    setErrorMessage(null);
    setIsProcessing(true);
    setActiveTab("audit");

    try {
      const formData = new FormData();
      formData.append("file", file, file.name);

      const res = await fetch(`${API_BASE_URL}/api/extract`, {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`HTTP ${res.status}: ${text}`);
      }

      const payload: ExtractResponse = await res.json();
      setResult(payload);
      setApiState("online");
      await loadHistory();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Extraction request failed.";
      setErrorMessage(msg);
      setResult(null);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleUploadFile(file);
    }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleUploadFile(file);
    }
  };

  const handleExportJson = () => {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedFileName.replace(/\.pdf$/i, "") || "coi"}-audit.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalAudited = history.length || (result ? 1 : 0);
  const compliantCount =
    history.length > 0
      ? history.filter((r) => String(r.compliance_status).toUpperCase() === "COMPLIANT").length
      : result?.validation?.passed
      ? 1
      : 0;
  const nonCompliantCount =
    history.length > 0
      ? history.filter((r) => String(r.compliance_status).toUpperCase() !== "COMPLIANT").length
      : result && result.validation?.passed === false
      ? 1
      : 0;
  const reviewNeededCount = history.filter((r) => {
    const score = Number(r.confidence_score);
    return !Number.isNaN(score) && score > 0 && score < 0.85;
  }).length;

  const extracted = result?.extracted_data;
  const policies = extracted?.policies;
  const gl = policies?.general_liability;
  const al = policies?.automobile_liability;
  const cargo = policies?.motor_truck_cargo;

  const glLimitSummary =
    gl?.limits?.each_occurrence && gl?.limits?.general_aggregate
      ? `${gl.limits.each_occurrence} Occ / ${gl.limits.general_aggregate} Agg`
      : gl?.limits?.each_occurrence || gl?.limits?.general_aggregate || null;

  const violations = Array.isArray(result?.validation?.violations)
    ? result!.validation!.violations!
    : [];
  const rules = Array.isArray(result?.validation?.rules) ? result!.validation!.rules! : [];
  const isPassed =
    result !== null
      ? typeof result.validation?.passed === "boolean"
        ? result.validation.passed
        : violations.length === 0
      : null;

  const alertMessage = formatAlertText(result?.alert_status);

  let verdictClass = "verdict-bar";
  let verdictBadgeText = "READY FOR AUDIT";
  let verdictDescription =
    "Upload an ACORD 25 Certificate of Insurance PDF to extract policy coverage and verify carrier compliance.";

  if (isProcessing) {
    verdictBadgeText = "ANALYZING PDF";
    verdictDescription = `Extracting policy limits, dates, and endorsements from ${selectedFileName}...`;
  } else if (errorMessage) {
    verdictClass = "verdict-bar fail";
    verdictBadgeText = "AUDIT ERROR";
    verdictDescription = errorMessage;
  } else if (result) {
    if (isPassed) {
      verdictClass = "verdict-bar pass";
      verdictBadgeText = "COMPLIANT • APPROVED";
      verdictDescription =
        result.validation?.summary || "All mandatory limits, dates, and endorsements meet dispatch standards.";
    } else {
      verdictClass = "verdict-bar fail";
      verdictBadgeText = "NON-COMPLIANT • HOLD";
      verdictDescription =
        result.validation?.summary ||
        `${violations.length} compliance violation(s) detected. Hold carrier dispatch.`;
    }
  }

  return (
    <div>
      <header className="navbar">
        <div className="navbar-inner">
          <div className="brand-group">
            <div className="brand-logo">CC</div>
            <div>
              <div className="brand-title">
                CredenClear
                <span className="brand-pill">Enterprise</span>
              </div>
              <p className="brand-sub">Automated ACORD 25 Insurance Verification</p>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Main sections">
            <button
              type="button"
              className={`nav-tab ${activeTab === "audit" ? "active" : ""}`}
              onClick={() => setActiveTab("audit")}
            >
              COI Audit Workspace
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === "rules" ? "active" : ""}`}
              onClick={() => setActiveTab("rules")}
            >
              Compliance Standards
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === "history" ? "active" : ""}`}
              onClick={() => {
                setActiveTab("history");
                void loadHistory();
              }}
            >
              Audit Log ({history.length})
            </button>
          </nav>

          <div className="nav-actions">
            <button
              type="button"
              className="theme-toggle"
              onClick={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            >
              {theme === "light" ? "Dark" : "Light"}
            </button>

            <span className={`api-pill ${apiState}`}>
              <span className="dot" />
              {apiLabel}
            </span>
          </div>
        </div>
      </header>

      <main className="main-wrap">
        <div className="page-header">
          <div>
            <h1 className="page-title">Certificate of Insurance (COI) Compliance</h1>
            <p className="page-desc">
              Extract General Liability, Auto Liability, Cargo limits, and endorsements against freight dispatch rules.
            </p>
          </div>

          <div className="header-buttons">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf"
              style={{ display: "none" }}
              onChange={handleFileInputChange}
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={isProcessing}
              onClick={() => fileInputRef.current?.click()}
            >
              {isProcessing ? "Processing..." : "Upload COI PDF"}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!result}
              onClick={handleExportJson}
            >
              Export JSON
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={loadingHistory}
              onClick={() => void loadHistory()}
            >
              {loadingHistory ? "Refreshing..." : "Refresh Log"}
            </button>
          </div>
        </div>

        <section className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Total Audited</div>
            <div className="kpi-value">{totalAudited}</div>
            <div className="kpi-sub">Processed certificates</div>
          </div>
          <div className="kpi-card kpi-pass">
            <div className="kpi-label">Compliant</div>
            <div className="kpi-value">{compliantCount}</div>
            <div className="kpi-sub">Cleared for dispatch</div>
          </div>
          <div className="kpi-card kpi-warn">
            <div className="kpi-label">Review Needed</div>
            <div className="kpi-value">{reviewNeededCount}</div>
            <div className="kpi-sub">Confidence &lt; 85%</div>
          </div>
          <div className="kpi-card kpi-fail">
            <div className="kpi-label">Non-Compliant</div>
            <div className="kpi-value">{nonCompliantCount}</div>
            <div className="kpi-sub">Failed policy rules</div>
          </div>
        </section>

        <section className={verdictClass} aria-live="polite">
          <div className="verdict-left">
            <span className="verdict-badge">{verdictBadgeText}</span>
            <p className="verdict-text">{verdictDescription}</p>
          </div>
          {result && (
            <div className="verdict-meta">
              {typeof result.confidence_score === "number" && (
                <span>Confidence: {(result.confidence_score * 100).toFixed(1)}%</span>
              )}
              {typeof result.latency_ms === "number" && <span> • {result.latency_ms} ms</span>}
              {result.record_id ? <span> • ID #{result.record_id}</span> : null}
            </div>
          )}
        </section>

        {activeTab === "audit" && (
          <>
            <section className="workspace">
              <div className="panel">
                <div className="panel-head">
                  <h2 className="panel-title">Source Certificate Document</h2>
                  <span className="panel-tag">{selectedFileName}</span>
                </div>

                <div
                  className={`dropzone ${isDragOver ? "dragover" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <div className="dropzone-icon">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="17 8 12 3 7 8" />
                      <line x1="12" y1="3" x2="12" y2="15" />
                    </svg>
                  </div>
                  <p className="dropzone-title">Drag &amp; drop an ACORD 25 PDF here</p>
                  <p className="dropzone-hint">or click to browse local files (PDF up to 25MB)</p>
                  <button type="button" className="btn btn-secondary">
                    Select PDF File
                  </button>
                </div>

                {pdfPreviewUrl && (
                  <div className="pdf-viewer-wrap">
                    <iframe
                      className="pdf-iframe"
                      src={pdfPreviewUrl}
                      title="Uploaded Certificate PDF"
                    />
                  </div>
                )}
              </div>

              <div className="stack-col">
                <div className="panel">
                  <div className="panel-head">
                    <h2 className="panel-title">Extracted Policy &amp; Party Details</h2>
                    <span className="panel-tag">{result?.document_type || "ACORD 25"}</span>
                  </div>

                  <div className="policy-body">
                    <div>
                      <p className="section-label">Named Parties</p>
                      <div className="info-grid">
                        {[
                          ["Insured Carrier", extracted?.insured_name],
                          ["Insurance Producer", extracted?.producer_name],
                          ["Certificate Holder", extracted?.certificate_holder],
                        ].map(([label, raw]) => {
                          const { text, empty } = displayVal(raw);
                          return (
                            <div className="info-item" key={String(label)}>
                              <div className="info-key">{label}</div>
                              <div className={`info-val ${empty ? "empty" : ""}`}>{text}</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <p className="section-label">Commercial General Liability (GL)</p>
                      <div className="info-grid">
                        {[
                          ["Policy Number", gl?.policy_number],
                          ["Expiration Date", gl?.expiration_date],
                          ["Coverage Limits", glLimitSummary],
                        ].map(([label, raw]) => {
                          const { text, empty } = displayVal(raw);
                          return (
                            <div className="info-item" key={String(label)}>
                              <div className="info-key">{label}</div>
                              <div className={`info-val ${empty ? "empty" : ""}`}>{text}</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <p className="section-label">Automobile Liability &amp; Motor Truck Cargo</p>
                      <div className="info-grid">
                        {[
                          ["Auto Policy #", al?.policy_number],
                          ["Auto Expiration", al?.expiration_date],
                          ["Auto CSL Limit", al?.combined_single_limit],
                          ["Cargo Policy #", cargo?.policy_number],
                          ["Cargo Expiration", cargo?.expiration_date],
                          ["Cargo Limit", cargo?.cargo_limit],
                        ].map(([label, raw]) => {
                          const { text, empty } = displayVal(raw);
                          return (
                            <div className="info-item" key={String(label)}>
                              <div className="info-key">{label}</div>
                              <div className={`info-val ${empty ? "empty" : ""}`}>{text}</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <p className="section-label">Required Endorsements</p>
                      <div className="endorsement-row">
                        <span className={`chip ${gl ? (gl.addl_insr ? "yes" : "no") : ""}`}>
                          Additional Insured: {gl ? (gl.addl_insr ? "Verified" : "Missing") : "—"}
                        </span>
                        <span className={`chip ${gl ? (gl.subr_wvd ? "yes" : "no") : ""}`}>
                          Waiver of Subrogation: {gl ? (gl.subr_wvd ? "Verified" : "Missing") : "—"}
                        </span>
                        <span className={`chip ${al ? (al.any_auto ? "yes" : "") : ""}`}>
                          Any Auto: {al ? (al.any_auto ? "Yes" : "Scheduled Only") : "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="panel">
                  <div className="panel-head">
                    <h2 className="panel-title">Compliance Rules &amp; Expiration Checks</h2>
                    <span className="panel-tag">
                      {result ? `${violations.length} violation(s)` : "Awaiting PDF"}
                    </span>
                  </div>

                  <div className="rules-stack">
                    {!result && (
                      <div className="rule-row">
                        <span className="rule-status">IDLE</span>
                        <span>Upload a certificate to evaluate coverage thresholds and expiration dates.</span>
                      </div>
                    )}

                    {result &&
                      violations.length > 0 &&
                      violations.map((v, idx) => (
                        <div className="rule-row fail" key={idx}>
                          <span className="rule-status">FAIL</span>
                          <span>{formatRuleItem(v)}</span>
                        </div>
                      ))}

                    {result &&
                      rules.length > 0 &&
                      rules.map((r, idx) => {
                        const ok = Boolean(r.passed ?? r.ok);
                        return (
                          <div className={`rule-row ${ok ? "pass" : "fail"}`} key={idx}>
                            <span className="rule-status">{ok ? "PASS" : "FAIL"}</span>
                            <span>
                              <strong>{r.name || r.rule || "Rule"}:</strong> {r.message || (ok ? "Passed" : "Failed")}
                            </span>
                          </div>
                        );
                      })}

                    {result && violations.length === 0 && rules.length === 0 && (
                      <div className="rule-row pass">
                        <span className="rule-status">PASS</span>
                        <span>All active policy limits, expiration dates, and endorsements passed validation.</span>
                      </div>
                    )}
                  </div>

                  {alertMessage && <div className="alert-banner">{alertMessage}</div>}
                </div>
              </div>
            </section>

            <details className="json-details">
              <summary>Inspect Raw API JSON Response</summary>
              <pre className="json-pre">
                {result ? JSON.stringify(result, null, 2) : "// Upload a certificate to view raw extraction JSON"}
              </pre>
            </details>
          </>
        )}

        {activeTab === "rules" && (
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Active Carrier Compliance Thresholds</h2>
              <span className="panel-tag">Rules_Validation.py</span>
            </div>
            <div className="policy-body">
              <div className="info-grid">
                <div className="info-item">
                  <div className="info-key">General Liability Minimum</div>
                  <div className="info-val">$1,000,000 Each Occurrence</div>
                </div>
                <div className="info-item">
                  <div className="info-key">Auto Liability Minimum</div>
                  <div className="info-val">$1,000,000 Combined Single Limit</div>
                </div>
                <div className="info-item">
                  <div className="info-key">Motor Truck Cargo Minimum</div>
                  <div className="info-val">$100,000 per Load</div>
                </div>
                <div className="info-item">
                  <div className="info-key">Additional Insured</div>
                  <div className="info-val">Required on General Liability</div>
                </div>
                <div className="info-item">
                  <div className="info-key">Waiver of Subrogation</div>
                  <div className="info-val">Required on General Liability</div>
                </div>
                <div className="info-item">
                  <div className="info-key">Expiration Monitoring</div>
                  <div className="info-val">Flags expired &amp; policies expiring within 30 days</div>
                </div>
              </div>
            </div>
          </section>
        )}

        {activeTab === "history" && (
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Database Audit Log</h2>
              <span className="panel-tag">{history.length} total records</span>
            </div>
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Document</th>
                    <th>Insured Carrier</th>
                    <th>GL Limit</th>
                    <th>GL Expiration</th>
                    <th>Endorsements</th>
                    <th>Status</th>
                    <th>Confidence</th>
                  </tr>
                </thead>
                <tbody>
                  {history.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ color: "var(--text-muted)" }}>
                        No certificate records saved in database yet.
                      </td>
                    </tr>
                  ) : (
                    history.map((rec) => {
                      const passed = String(rec.compliance_status).toUpperCase() === "COMPLIANT";
                      const conf =
                        rec.confidence_score !== null && rec.confidence_score !== undefined
                          ? `${(Number(rec.confidence_score) * 100).toFixed(1)}%`
                          : "—";
                      return (
                        <tr key={rec.id}>
                          <td>#{rec.id}</td>
                          <td>{rec.file_name}</td>
                          <td>{rec.insured_name || "Not listed"}</td>
                          <td>
                            {typeof rec.gl_limit === "number"
                              ? `$${rec.gl_limit.toLocaleString()}`
                              : "—"}
                          </td>
                          <td>{rec.gl_expiration_date || "—"}</td>
                          <td>
                            {rec.has_additional_insured ? "AI" : "—"} /{" "}
                            {rec.has_subrogation_waived ? "WOS" : "—"}
                          </td>
                          <td>
                            <span className={`status-tag ${passed ? "pass" : "fail"}`}>
                              {rec.compliance_status}
                            </span>
                          </td>
                          <td>{conf}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}