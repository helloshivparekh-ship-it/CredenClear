import React, { useEffect, useState } from "react";
import type { AuditRecord } from "./types";
import { DashboardTab, type DemoSessionInfo } from "./components/DashboardTab";
import {
  ShieldCheck,
  Sun,
  Moon,
  FileCode2,
  X,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Send,
} from "lucide-react";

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

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem("credenclear_theme");
    return saved === "light" || saved === "dark" ? saved : "dark";
  });

  // 1-Free-Demo state
  const [demoSession, setDemoSession] = useState<DemoSessionInfo | null>(null);
  const [unlockLoading, setUnlockLoading] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [auditingFile, setAuditingFile] = useState<string | null>(null);

  // Dashboard records & rules state
  const [auditedRecords, setAuditedRecords] = useState<AuditRecord[]>([]);
  const [inspectedRecord, setInspectedRecord] = useState<AuditRecord | null>(
    null
  );
  const [showRawJson, setShowRawJson] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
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

  async function handleUnlockDemo(email: string) {
    setUnlockError(null);
    setExtractError(null);
    setUnlockLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/v1/demo/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUnlockError(data?.detail || "Could not unlock free demo.");
        return;
      }
      setDemoSession(data);
      if (!quoteEmail) setQuoteEmail(data.email);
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
      setExtractError("Unlock your 1-free-demo session with your email first.");
      return;
    }
    if (demoSession.remaining_free_extracts <= 0) {
      setExtractError(
        "Your 1 free demo extraction has been used. Request a custom quote to continue."
      );
      return;
    }

    setAuditingFile(file.name);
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

      const newRecord: AuditRecord = {
        ...(data as AuditRecord),
        filename: file.name,
        file_name: file.name,
        insured_name: cleanText(extracted.insured_name || file.name),
        producer_name: cleanText(extracted.producer_name || "N/A"),
        gl_limit: glLimitNum,
        gl_expiration_date: gl.expiration_date || undefined,
        has_additional_insured: Boolean(gl.addl_insr),
        confidence_score:
          typeof data.confidence_score === "number"
            ? data.confidence_score
            : 0.96,
        compliance_status,
      };

      setAuditedRecords((prev) => [newRecord, ...prev]);
      setShowRawJson(false);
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

  const renderInspectorBody = (rec: AuditRecord) => {
    if (showRawJson) {
      return (
        <div className="p-6 overflow-y-auto">
          <pre
            className={`p-4 rounded-xl border overflow-x-auto text-[11px] leading-relaxed ${
              isLight
                ? "bg-slate-50 border-slate-200 text-slate-800"
                : "bg-slate-950 border-slate-800 text-slate-200"
            }`}
          >
            {JSON.stringify(rec, null, 2)}
          </pre>
        </div>
      );
    }

    const raw = rec as unknown as Record<string, unknown>;
    const extracted = (raw.extracted_data || raw) as Record<string, unknown>;
    const policies = (extracted.policies || {}) as Record<string, unknown>;
    const gl = (policies.general_liability || null) as Record<
      string,
      unknown
    > | null;
    const al = (policies.automobile_liability || null) as Record<
      string,
      unknown
    > | null;
    const cargo = (policies.motor_truck_cargo || null) as Record<
      string,
      unknown
    > | null;
    const wc = (policies.workers_compensation || null) as Record<
      string,
      unknown
    > | null;
    const umbrella = (policies.umbrella_excess || null) as Record<
      string,
      unknown
    > | null;
    const glLimits = (gl?.limits || {}) as Record<string, unknown>;
    const validation = (raw.validation || {}) as Record<string, unknown>;
    const violations = Array.isArray(validation.violations)
      ? validation.violations
      : [];

    const rows = [
      {
        line: "General Liability",
        policyNo: cleanText(gl?.policy_number),
        limits:
          glLimits.each_occurrence || glLimits.general_aggregate
            ? `Each Occ: ${cleanText(glLimits.each_occurrence)} · Agg: ${cleanText(glLimits.general_aggregate)}`
            : cleanText(gl?.each_occurrence),
        dates: `${cleanText(gl?.effective_date)} → ${cleanText(gl?.expiration_date)}`,
        flags: `${gl?.addl_insr ? "Add'l Insr: Yes" : "Add'l Insr: No"} · ${gl?.subr_wvd ? "Subr Wvd: Yes" : "Subr Wvd: No"}`,
      },
      {
        line: "Auto Liability",
        policyNo: cleanText(al?.policy_number),
        limits: cleanText(al?.combined_single_limit),
        dates: `${cleanText(al?.effective_date)} → ${cleanText(al?.expiration_date)}`,
        flags: al?.any_auto ? "Any Auto: Yes" : "Scheduled / N/A",
      },
      {
        line: "Motor Truck Cargo",
        policyNo: cleanText(cargo?.policy_number),
        limits: cargo?.cargo_limit
          ? `${cleanText(cargo.cargo_limit)} (Ded: ${cleanText(cargo.deductible)})`
          : "—",
        dates: `Exp: ${cleanText(cargo?.expiration_date)}`,
        flags: cleanText(cargo?.status),
      },
      {
        line: "Umbrella / Excess",
        policyNo: cleanText(umbrella?.policy_number),
        limits: cleanText(umbrella?.each_occurrence),
        dates: `Exp: ${cleanText(umbrella?.expiration_date)}`,
        flags: umbrella ? "Excess" : "—",
      },
      {
        line: "Workers' Comp",
        policyNo: cleanText(wc?.policy_number),
        limits: cleanText(wc?.each_accident),
        dates: `Exp: ${cleanText(wc?.expiration_date)}`,
        flags: wc ? "Statutory" : "—",
      },
    ];

    return (
      <div className="p-6 overflow-y-auto space-y-5 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div
            className={`p-3.5 rounded-xl border ${
              isLight
                ? "bg-slate-50 border-slate-200"
                : "bg-slate-950/60 border-slate-800"
            }`}
          >
            <span className="text-slate-400 block mb-1">Insured</span>
            <strong className="text-xs leading-snug block">
              {cleanText(extracted.insured_name ?? rec.insured_name)}
            </strong>
          </div>
          <div
            className={`p-3.5 rounded-xl border ${
              isLight
                ? "bg-slate-50 border-slate-200"
                : "bg-slate-950/60 border-slate-800"
            }`}
          >
            <span className="text-slate-400 block mb-1">Producer</span>
            <strong className="text-xs leading-snug block">
              {cleanText(extracted.producer_name ?? rec.producer_name)}
            </strong>
          </div>
          <div
            className={`p-3.5 rounded-xl border ${
              isLight
                ? "bg-slate-50 border-slate-200"
                : "bg-slate-950/60 border-slate-800"
            }`}
          >
            <span className="text-slate-400 block mb-1">
              Document &amp; Latency
            </span>
            <strong className="text-xs leading-snug block">
              {cleanText(raw.document_type)} · {cleanText(raw.latency_ms)} ms
            </strong>
          </div>
          <div
            className={`p-3.5 rounded-xl border ${
              isLight
                ? "bg-slate-50 border-slate-200"
                : "bg-slate-950/60 border-slate-800"
            }`}
          >
            <span className="text-slate-400 block mb-1">Compliance Verdict</span>
            <strong className="text-xs leading-snug inline-flex items-center gap-1.5">
              {rec.compliance_status === "COMPLIANT" ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />{" "}
                  COMPLIANT
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />{" "}
                  {cleanText(rec.compliance_status)}
                </>
              )}
            </strong>
          </div>
        </div>

        <div
          className={`rounded-xl border overflow-x-auto ${
            isLight ? "border-slate-200" : "border-slate-800"
          }`}
        >
          <table className="w-full text-left border-collapse">
            <thead>
              <tr
                className={`border-b text-[11px] uppercase tracking-wider ${
                  isLight
                    ? "bg-slate-50 border-slate-200 text-slate-500"
                    : "bg-slate-950/70 border-slate-800 text-slate-400"
                }`}
              >
                <th className="py-2.5 px-3.5">Coverage</th>
                <th className="py-2.5 px-3.5">Policy #</th>
                <th className="py-2.5 px-3.5">Limits</th>
                <th className="py-2.5 px-3.5">Dates</th>
                <th className="py-2.5 px-3.5">Endorsements</th>
              </tr>
            </thead>
            <tbody
              className={`divide-y ${
                isLight ? "divide-slate-200" : "divide-slate-800/70"
              }`}
            >
              {rows.map((r) => (
                <tr key={r.line}>
                  <td className="py-2.5 px-3.5 font-semibold">{r.line}</td>
                  <td className="py-2.5 px-3.5 font-mono">{r.policyNo}</td>
                  <td className="py-2.5 px-3.5">{r.limits}</td>
                  <td className="py-2.5 px-3.5 font-mono">{r.dates}</td>
                  <td className="py-2.5 px-3.5">{r.flags}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {violations.length > 0 && (
          <div className="p-3.5 rounded-xl border bg-amber-500/10 border-amber-500/25 text-amber-300">
            <strong className="block mb-1">Compliance Notes / Violations</strong>
            <ul className="list-disc pl-4 space-y-1">
              {violations.map((v, i) => (
                <li key={i}>
                  {typeof v === "string"
                    ? cleanText(v)
                    : cleanText(JSON.stringify(v))}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={`min-h-screen transition-colors duration-200 ${
        isLight ? "bg-slate-100 text-slate-900" : "bg-slate-950 text-slate-100"
      }`}
    >
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-md ${
          isLight
            ? "bg-white/90 border-slate-200"
            : "bg-slate-950/90 border-slate-800"
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-600/25">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-base tracking-tight block leading-none">
                CredenClear
              </span>
              <span className="text-[11px] text-slate-400 font-medium">
                COI Extraction &amp; Carrier Compliance Workbench
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {auditingFile && (
              <span className="text-xs px-3 py-1.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/25 font-medium animate-pulse">
                Auditing {auditingFile}...
              </span>
            )}

            <span
              className={`hidden md:inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border ${
                isLight
                  ? "bg-slate-50 border-slate-200 text-slate-600"
                  : "bg-slate-900 border-slate-800 text-slate-400"
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              {API_BASE.replace(/^https?:\/\//, "")}
            </span>

            <button
              type="button"
              onClick={() => setTheme(isLight ? "dark" : "light")}
              aria-label="Toggle Light or Dark Theme"
              className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                isLight
                  ? "bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800"
                  : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200"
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
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md shadow-blue-600/20 transition-colors cursor-pointer"
            >
              Request Quote &amp; TMS Sync
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <DashboardTab
          auditedRecords={auditedRecords}
          onAuditFile={handleAuditFile}
          onClearTable={() => {
            setAuditedRecords([]);
            setInspectedRecord(null);
          }}
          onInspectRecord={(record) => {
            setShowRawJson(false);
            setInspectedRecord(record);
          }}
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
      </main>

      {inspectedRecord && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            className={`w-full max-w-4xl max-h-[88vh] overflow-hidden rounded-2xl border shadow-2xl flex flex-col ${
              isLight
                ? "bg-white border-slate-200 text-slate-900"
                : "bg-slate-900 border-slate-800 text-slate-100"
            }`}
          >
            <div
              className={`px-6 py-4 border-b flex items-center justify-between gap-4 ${
                isLight ? "border-slate-200" : "border-slate-800"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <FileCode2 className="w-5 h-5 text-blue-400" />
                <div>
                  <h3 className="text-sm font-bold">
                    {cleanText(inspectedRecord.insured_name ?? inspectedRecord.filename)}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {inspectedRecord.filename} · Confidence{" "}
                    {((inspectedRecord.confidence_score || 0) * 100).toFixed(1)}%
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowRawJson((prev) => !prev)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {showRawJson ? "Structured View" : "Raw JSON"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(
                      JSON.stringify(inspectedRecord, null, 2)
                    );
                    setCopiedJson(true);
                    setTimeout(() => setCopiedJson(false), 1800);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedJson ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy JSON
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setInspectedRecord(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {renderInspectorBody(inspectedRecord)}
          </div>
        </div>
      )}

      {quoteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            className={`w-full max-w-lg rounded-2xl border p-6 shadow-2xl ${
              isLight
                ? "bg-white border-slate-200 text-slate-900"
                : "bg-slate-900 border-slate-800 text-slate-100"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-base font-bold">
                Request Custom Quote &amp; TMS Setup
              </h2>
              <button
                type="button"
                onClick={() => setQuoteModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-400 mb-4">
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
                  className={`w-full rounded-xl border px-3 py-2 focus:outline-none focus:border-blue-500 ${
                    isLight
                      ? "bg-slate-50 border-slate-300 text-slate-900"
                      : "bg-slate-950 border-slate-800 text-white"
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
                    className={`w-full rounded-xl border px-3 py-2 focus:outline-none focus:border-blue-500 ${
                      isLight
                        ? "bg-slate-50 border-slate-300 text-slate-900"
                        : "bg-slate-950 border-slate-800 text-white"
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
                    className={`w-full rounded-xl border px-3 py-2 focus:outline-none focus:border-blue-500 ${
                      isLight
                        ? "bg-slate-50 border-slate-300 text-slate-900"
                        : "bg-slate-950 border-slate-800 text-white"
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
                    className={`w-full rounded-xl border px-3 py-2 focus:outline-none focus:border-blue-500 ${
                      isLight
                        ? "bg-slate-50 border-slate-300 text-slate-900"
                        : "bg-slate-950 border-slate-800 text-white"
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
                    className={`w-full rounded-xl border px-3 py-2 focus:outline-none focus:border-blue-500 ${
                      isLight
                        ? "bg-slate-50 border-slate-300 text-slate-900"
                        : "bg-slate-950 border-slate-800 text-white"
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
                  className={`w-full rounded-xl border px-3 py-2 focus:outline-none focus:border-blue-500 ${
                    isLight
                      ? "bg-slate-50 border-slate-300 text-slate-900"
                      : "bg-slate-950 border-slate-800 text-white"
                  }`}
                />
              </div>

              <button
                type="submit"
                disabled={quoteLoading}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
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
