import React, { useEffect, useState } from "react";
import type { AuditRecord } from "./types.ts";
import { Sidebar } from "./components/Sidebar";
import { DashboardTab, type DemoSessionInfo } from "./components/DashboardTab";
import { RulesTab } from "./components/RulesTab";
import { InspectionModal } from "./components/InspectionModal";
import { LoadingOverlay } from "./components/LoadingOverlay";
import { Sun, Moon, X, Send, Sparkles, ArrowUpRight } from "lucide-react";

const API_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env
    ?.VITE_API_BASE_URL?.trim() || "http://127.0.0.1:8002";

type ThemeMode = "dark" | "light";

const cleanText = (val?: unknown): string => {
  if (val === null || val === undefined) return "—";
  return (
    String(val)
      .replace(/[\r\n]+/g, " · ")
      .replace(/\s{2,}/g, " ")
      .trim() || "—"
  );
};

// Phase 2: Pre-loaded sample records for immediate workbench visibility
const SAMPLE_RECORDS: AuditRecord[] = [
  {
    id: 101,
    file_name: "acord-25-compliant-carrier.pdf",
    filename: "acord-25-compliant-carrier.pdf",
    insured_name: "Apex Transcontinental Freight LLC",
    producer_name: "Summit Risk & Logistics Insurance Agency",
    gl_limit: 1000000,
    gl_expiration_date: "2027-04-15",
    has_additional_insured: true,
    has_subrogation_waived: true,
    has_workers_comp: true,
    flagged_for_human_review: false,
    confidence_score: 0.99,
    compliance_status: "COMPLIANT",
    violations: [],
    warnings: [],
  },
  {
    id: 102,
    file_name: "acord-25-missing-addl-insured.pdf",
    filename: "acord-25-missing-addl-insured.pdf",
    insured_name: "Harborline Intermodal Transport Inc.",
    producer_name: "Keystone Commercial Brokers",
    gl_limit: 1000000,
    gl_expiration_date: "2027-02-28",
    has_additional_insured: false,
    has_subrogation_waived: false,
    has_workers_comp: true,
    flagged_for_human_review: true,
    confidence_score: 0.95,
    compliance_status: "FLAGGED_FOR_REVIEW",
    violations: ["Missing Additional Insured endorsement on General Liability"],
    warnings: ["Subrogation waiver not checked"],
  },
  {
    id: 103,
    file_name: "cargo-coi-expired-policy.pdf",
    filename: "cargo-coi-expired-policy.pdf",
    insured_name: "Redwood Regional Hauling Co.",
    producer_name: "Pacific Freight Underwriting",
    gl_limit: 500000,
    gl_expiration_date: "2025-11-01",
    has_additional_insured: false,
    has_subrogation_waived: false,
    has_workers_comp: false,
    flagged_for_human_review: true,
    confidence_score: 0.92,
    compliance_status: "NON_COMPLIANT",
    violations: [
      "General Liability limit ($500,000) is below the $1,000,000 threshold",
      "Policy expiration date is in the past",
    ],
    warnings: ["Workers' Compensation coverage not detected"],
  },
];

export default function App() {
  // Phase 1: Multi-tab workspace shell state
  const [activeTab, setActiveTab] = useState<string>("dashboard");
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem("credenclear_theme");
    return saved === "light" || saved === "dark" ? saved : "dark";
  });

  // 1-Free-Demo state (4-field unlock payload)
  const [demoSession, setDemoSession] = useState<DemoSessionInfo | null>(null);
  const [unlockLoading, setUnlockLoading] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [auditingFile, setAuditingFile] = useState<string | null>(null);

  // Phase 2: Seeded audit records & modal/rules state
  const [auditedRecords, setAuditedRecords] =
    useState<AuditRecord[]>(SAMPLE_RECORDS);
  const [inspectedRecord, setInspectedRecord] = useState<AuditRecord | null>(
    null
  );
  const [rules, setRules] = useState({
    glLimit: "1000000",
    addlInsr: true,
    subrWvd: false,
    workersComp: false,
  });

  // Quote modal state
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [contactName, setContactName] = useState("");
  const [quoteEmail, setQuoteEmail] = useState("");
  const [monthlyCois, setMonthlyCois] = useState("100–500 COIs / mo");
  const [tmsSystem, setTmsSystem] = useState("");
  const [notes, setNotes] = useState("");
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteId, setQuoteId] = useState<number | null>(null);

  useEffect(() => {
    localStorage.setItem("credenclear_theme", theme);
    document.documentElement.classList.toggle("light", theme === "light");
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  async function handleUnlockDemo(payload: {
    first_name: string;
    last_name: string;
    company_name: string;
    email: string;
  }) {
    setUnlockError(null);
    setExtractError(null);
    setUnlockLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/v1/demo/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setUnlockError(data?.detail || "Could not unlock free demo.");
        return;
      }
      setDemoSession(data);
      if (!quoteEmail) setQuoteEmail(data.email);
      if (!companyName) setCompanyName(payload.company_name);
      if (!contactName) {
        setContactName(`${payload.first_name} ${payload.last_name}`.trim());
      }
    } catch {
      setUnlockError(
        `Unable to reach API at ${API_BASE}. Check that uvicorn is running on port 8002.`
      );
    } finally {
      setUnlockLoading(false);
    }
  }

  function parseCurrency(val?: string | number | null): number {
    if (typeof val === "number") return val;
    if (!val) return 0;
    const num = Number(String(val).replace(/[^0-9.]/g, ""));
    return Number.isFinite(num) ? num : 0;
  }

  async function handleAuditFile(file: File) {
    setExtractError(null);
    if (!demoSession) {
      setExtractError("Unlock your 1-free-demo session with your details first.");
      return;
    }
    if (demoSession.remaining_free_extracts <= 0) {
      setExtractError(
        "Your 1 free demo extraction has been used. Request a custom quote to continue."
      );
      return;
    }

    setAuditingFile(file.name);
    const localPreviewUrl = URL.createObjectURL(file);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("demo_email", demoSession.email);

      const res = await fetch(`${API_BASE}/api/extract`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        if (res.status === 402) {
          setDemoSession((prev) =>
            prev
              ? {
                  ...prev,
                  extracts_used: prev.max_free_extracts,
                  remaining_free_extracts: 0,
                }
              : prev
          );
        }
        setExtractError(data?.detail || "COI extraction failed.");
        return;
      }

      const extracted = data.extracted_data || {};
      const gl = extracted.policies?.general_liability || {};
      const glLimitNum = parseCurrency(
        gl.limits?.each_occurrence || gl.each_occurrence
      );
      const passedBackend = data.validation?.passed ?? true;
      const minGlRequired = Number(rules.glLimit || "1000000");

      const failsThreshold =
        (glLimitNum > 0 && glLimitNum < minGlRequired) ||
        (rules.addlInsr && !gl.addl_insr) ||
        (rules.subrWvd && !gl.subr_wvd) ||
        (rules.workersComp && !extracted.policies?.workers_compensation);

      const compliance_status =
        !passedBackend || failsThreshold
          ? glLimitNum === 0 && !passedBackend
            ? "NON_COMPLIANT"
            : "FLAGGED_FOR_REVIEW"
          : "COMPLIANT";

      const rawViolations = Array.isArray(data.validation?.violations)
        ? data.validation.violations.map((v: unknown) =>
            typeof v === "string" ? cleanText(v) : cleanText(JSON.stringify(v))
          )
        : [];

      const newRecord: AuditRecord = {
        ...(data as AuditRecord),
        filename: file.name,
        file_name: file.name,
        insured_name: cleanText(extracted.insured_name || file.name),
        producer_name: cleanText(extracted.producer_name || "N/A"),
        gl_limit: glLimitNum,
        gl_expiration_date: gl.expiration_date || undefined,
        has_additional_insured: Boolean(gl.addl_insr),
        has_subrogation_waived: Boolean(gl.subr_wvd),
        has_workers_comp: Boolean(extracted.policies?.workers_compensation),
        confidence_score:
          typeof data.confidence_score === "number"
            ? data.confidence_score
            : 0.96,
        compliance_status,
        preview_image: localPreviewUrl,
        violations: rawViolations,
      };

      setAuditedRecords((prev) => [newRecord, ...prev]);
      setInspectedRecord(newRecord);

      setDemoSession((prev) => {
        if (!prev) return prev;
        const remaining =
          typeof data.demo_remaining === "number"
            ? data.demo_remaining
            : Math.max(0, prev.remaining_free_extracts - 1);
        return {
          ...prev,
          extracts_used: prev.max_free_extracts - remaining,
          remaining_free_extracts: remaining,
        };
      });
    } catch {
      setExtractError(
        `Network error reaching ${API_BASE}/api/extract. Verify the backend is running.`
      );
    } finally {
      setAuditingFile(null);
    }
  }

  async function handleQuoteSubmit(e: React.FormEvent) {
    e.preventDefault();
    setQuoteError(null);
    setQuoteId(null);

    if (!companyName.trim() || !contactName.trim() || !quoteEmail.trim()) {
      setQuoteError("Company name, contact name, and work email are required.");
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
          estimated_monthly_cois: monthlyCois,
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
      setQuoteError("Unable to reach the server to save your quote request.");
    } finally {
      setQuoteLoading(false);
    }
  }

  const isLight = theme === "light";
  const remainingFreeExtracts = demoSession?.remaining_free_extracts ?? 1;

  const compliantSample =
    auditedRecords.find((r) => r.compliance_status === "COMPLIANT") ||
    SAMPLE_RECORDS[0];
  const reviewSample =
    auditedRecords.find((r) => r.compliance_status === "FLAGGED_FOR_REVIEW") ||
    SAMPLE_RECORDS[1];
  const nonCompliantSample =
    auditedRecords.find((r) => r.compliance_status === "NON_COMPLIANT") ||
    SAMPLE_RECORDS[2];

  return (
    <div
      className={`min-h-screen flex flex-col lg:flex-row transition-colors duration-200 ${
        isLight
          ? "bg-stone-100 text-neutral-900"
          : "bg-neutral-950 text-neutral-100"
      }`}
    >
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />

      <div className="flex-1 flex flex-col min-w-0">
        <header
          className={`sticky top-0 z-30 border-b backdrop-blur-md px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 ${
            isLight
              ? "bg-white/95 border-neutral-200"
              : "bg-neutral-900/95 border-neutral-800"
          }`}
        >
          <div>
            <h2 className="text-base font-bold capitalize leading-tight">
              {activeTab === "dashboard"
                ? "Compliance Audit Dashboard"
                : `${activeTab} Configuration`}
            </h2>
            <p className="text-xs text-neutral-400">
              API: {API_BASE.replace(/^https?:\/\//, "")}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTheme(isLight ? "dark" : "light")}
              aria-label="Toggle Light or Dark Theme"
              className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                isLight
                  ? "bg-neutral-100 hover:bg-neutral-200 border-neutral-300 text-neutral-800"
                  : "bg-neutral-800 hover:bg-neutral-700 border-neutral-700 text-neutral-100"
              }`}
            >
              {isLight ? (
                <>
                  <Moon className="w-3.5 h-3.5" /> Dark
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5" /> Light
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setQuoteModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-rose-900 hover:bg-rose-800 text-white text-xs font-semibold border border-rose-700/60 shadow-md shadow-rose-950/40 transition-colors cursor-pointer"
            >
              Request Quote &amp; TMS Sync
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          {activeTab === "rules" ? (
            <RulesTab />
          ) : (
            <>
              {/* Phase 3: Compact Enterprise Hero & Quick Sample Strip */}
              <section
                className={`rounded-2xl border p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${
                  isLight
                    ? "bg-white border-neutral-200 shadow-sm"
                    : "bg-neutral-900/90 border-neutral-800 shadow-sm"
                }`}
              >
                <div className="space-y-1.5 max-w-2xl">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-950 text-rose-300 border border-rose-800/70">
                    <Sparkles className="w-3 h-3" /> ACORD 25 IDP · Carrier
                    Compliance · 1-Way TMS Sync
                  </div>
                  <h1 className="text-lg sm:text-xl font-bold tracking-tight">
                    Automated Certificate of Insurance Extraction &amp; Rule
                    Verification
                  </h1>
                  <p className="text-xs text-neutral-400 leading-relaxed">
                    1. Intake &amp; Unlock Demo → 2. Extract Limits, Dates &amp;
                    Endorsements → 3. Flag Gaps &amp; Sync to TMS
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setInspectedRecord(compliantSample)}
                    className="px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/25 inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    Inspect Compliant <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectedRecord(reviewSample)}
                    className="px-3 py-2 rounded-xl text-xs font-semibold bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/25 inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    Inspect Review <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectedRecord(nonCompliantSample)}
                    className="px-3 py-2 rounded-xl text-xs font-semibold bg-rose-950 hover:bg-rose-900 text-rose-300 border border-rose-800/70 inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    Inspect Non-Compliant{" "}
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </section>

              <DashboardTab
                auditedRecords={auditedRecords}
                onAuditFile={handleAuditFile}
                onClearTable={() => {
                  setAuditedRecords([]);
                  setInspectedRecord(null);
                }}
                onInspectRecord={(record) => setInspectedRecord(record)}
                rules={rules}
                setRules={setRules}
                theme={theme}
                demoSession={demoSession}
                remainingFreeExtracts={remainingFreeExtracts}
                unlockLoading={unlockLoading}
                unlockError={unlockError}
                extractError={extractError}
                onUnlockDemo={handleUnlockDemo}
                onOpenQuoteModal={() => setQuoteModalOpen(true)}
              />
            </>
          )}
        </main>
      </div>

      <LoadingOverlay
        isLoading={Boolean(auditingFile)}
        title="Extracting & Auditing COI"
        subtitle={
          auditingFile
            ? `Analyzing ${auditingFile} against policy thresholds...`
            : "Processing certificate..."
        }
      />

      <InspectionModal
        record={inspectedRecord}
        isOpen={Boolean(inspectedRecord)}
        onClose={() => setInspectedRecord(null)}
      />

      {quoteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            className={`w-full max-w-lg rounded-2xl border p-6 shadow-2xl ${
              isLight
                ? "bg-white border-neutral-200 text-neutral-900"
                : "bg-neutral-900 border-neutral-800 text-neutral-100"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-base font-bold">
                Request Custom Quote &amp; TMS Setup
              </h2>
              <button
                type="button"
                onClick={() => setQuoteModalOpen(false)}
                className="p-1 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-neutral-400 mb-4">
              Automate broker COI collection, compliance rule checks, and 1-way
              TMS webhook sync for your carrier onboarding workflow.
            </p>

            <form onSubmit={handleQuoteSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Company Name *</label>
                <input
                  type="text"
                  required
                  placeholder="Northstar Freight Lines"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className={`w-full rounded-xl border px-3 py-2 focus:outline-none focus:border-rose-600 ${
                    isLight
                      ? "bg-neutral-50 border-neutral-300 text-neutral-900"
                      : "bg-neutral-950 border-neutral-800 text-white"
                  }`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Your Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="Alex Rivera"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className={`w-full rounded-xl border px-3 py-2 focus:outline-none focus:border-rose-600 ${
                      isLight
                        ? "bg-neutral-50 border-neutral-300 text-neutral-900"
                        : "bg-neutral-950 border-neutral-800 text-white"
                    }`}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Work Email *</label>
                  <input
                    type="email"
                    required
                    placeholder="alex@company.com"
                    value={quoteEmail}
                    onChange={(e) => setQuoteEmail(e.target.value)}
                    className={`w-full rounded-xl border px-3 py-2 focus:outline-none focus:border-rose-600 ${
                      isLight
                        ? "bg-neutral-50 border-neutral-300 text-neutral-900"
                        : "bg-neutral-950 border-neutral-800 text-white"
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">
                    Monthly COI Volume
                  </label>
                  <select
                    value={monthlyCois}
                    onChange={(e) => setMonthlyCois(e.target.value)}
                    className={`w-full rounded-xl border px-3 py-2 focus:outline-none focus:border-rose-600 ${
                      isLight
                        ? "bg-neutral-50 border-neutral-300 text-neutral-900"
                        : "bg-neutral-950 border-neutral-800 text-white"
                    }`}
                  >
                    <option value="Under 100 COIs / mo">Under 100 COIs / mo</option>
                    <option value="100–500 COIs / mo">100–500 COIs / mo</option>
                    <option value="500–2,500 COIs / mo">500–2,500 COIs / mo</option>
                    <option value="2,500+ COIs / mo">2,500+ COIs / mo</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    TMS / Onboarding System
                  </label>
                  <input
                    type="text"
                    placeholder="McLeod, Tai, Highway..."
                    value={tmsSystem}
                    onChange={(e) => setTmsSystem(e.target.value)}
                    className={`w-full rounded-xl border px-3 py-2 focus:outline-none focus:border-rose-600 ${
                      isLight
                        ? "bg-neutral-50 border-neutral-300 text-neutral-900"
                        : "bg-neutral-950 border-neutral-800 text-white"
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">
                  Compliance Rules / Notes
                </label>
                <textarea
                  rows={3}
                  placeholder="Minimum GL/Cargo limits, Certificate Holder wording, Canadian NSC..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={`w-full rounded-xl border px-3 py-2 focus:outline-none focus:border-rose-600 ${
                    isLight
                      ? "bg-neutral-50 border-neutral-300 text-neutral-900"
                      : "bg-neutral-950 border-neutral-800 text-white"
                  }`}
                />
              </div>

              <button
                type="submit"
                disabled={quoteLoading}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-900 hover:bg-rose-800 text-white font-semibold border border-rose-700/60 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {quoteLoading ? "Submitting..." : "Submit Quote Request"}
              </button>

              {quoteError && (
                <p className="text-rose-400 font-medium">{quoteError}</p>
              )}
              {quoteId !== null && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 font-semibold">
                  Quote request #{quoteId} received. Our team will reach out shortly.
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
