import { useEffect, useState } from "react";
import type { AuditRecord } from "./types.ts";
import { Header } from "./components/Header";
import { Landing } from "./components/Landing";
import { GroupStrip } from "./components/GroupStrip";
import { DashboardTab, type DemoSessionInfo } from "./components/DashboardTab";
import { RulesTab } from "./components/RulesTab";
import { SamplesTab } from "./components/SamplesTab";
import { InspectionModal } from "./components/InspectionModal";
import { LoadingOverlay } from "./components/LoadingOverlay";
import { QuoteModal, type QuotePrefill } from "./components/QuoteModal";
import { DEFAULT_RULES, type Rules } from "./components/RulesForm";
import { SAMPLE_RECORDS } from "./sampleData";
import type { ThemeMode, View } from "./ui";

const API_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL?.trim() ||
  "http://127.0.0.1:8002";

const cleanText = (val?: unknown): string => {
  if (val === null || val === undefined) return "—";
  return (
    String(val)
      .replace(/[\r\n]+/g, " · ")
      .replace(/\s{2,}/g, " ")
      .trim() || "—"
  );
};

function parseCurrency(val?: string | number | null): number {
  if (typeof val === "number") return val;
  if (!val) return 0;
  const num = Number(String(val).replace(/[^0-9.]/g, ""));
  return Number.isFinite(num) ? num : 0;
}

export default function App() {
  const [view, setView] = useState<View>("home");
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem("credenclear_theme");
    return saved === "light" || saved === "dark" ? saved : "dark";
  });

  const [demoSession, setDemoSession] = useState<DemoSessionInfo | null>(null);
  const [unlockLoading, setUnlockLoading] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [auditingFile, setAuditingFile] = useState<string | null>(null);

  const [auditedRecords, setAuditedRecords] = useState<AuditRecord[]>(SAMPLE_RECORDS);
  const [inspectedRecord, setInspectedRecord] = useState<AuditRecord | null>(null);
  const [rules, setRules] = useState<Rules>(DEFAULT_RULES);

  const [quoteOpen, setQuoteOpen] = useState(false);
  const [prefill, setPrefill] = useState<QuotePrefill>({ company: "", contact: "", email: "" });

  useEffect(() => {
    localStorage.setItem("credenclear_theme", theme);
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  function navigate(next: View) {
    setView(next);
    window.scrollTo({ top: 0 });
  }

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
        setUnlockError(data?.detail || "We could not unlock your free check. Please try again.");
        return;
      }
      setDemoSession(data);
      setPrefill((p) => ({
        company: p.company || payload.company_name,
        contact: p.contact || `${payload.first_name} ${payload.last_name}`.trim(),
        email: p.email || data.email,
      }));
    } catch {
      setUnlockError("We could not reach CredenClear. Check your connection and try again.");
    } finally {
      setUnlockLoading(false);
    }
  }

  async function handleAuditFile(file: File) {
    setExtractError(null);
    if (!demoSession) {
      setExtractError("Unlock your free check with your details first.");
      return;
    }
    if (demoSession.remaining_free_extracts <= 0) {
      setExtractError("You have used your free check. Request a quote to keep going.");
      return;
    }

    setAuditingFile(file.name);
    const localPreviewUrl = URL.createObjectURL(file);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("demo_email", demoSession.email);

      const res = await fetch(`${API_BASE}/api/extract`, { method: "POST", body: formData });
      const data = await res.json();

      if (!res.ok) {
        if (res.status === 402) {
          setDemoSession((prev) =>
            prev ? { ...prev, extracts_used: prev.max_free_extracts, remaining_free_extracts: 0 } : prev
          );
        }
        setExtractError(data?.detail || "We could not read that certificate. Please try another file.");
        return;
      }

      const extracted = data.extracted_data || {};
      const gl = extracted.policies?.general_liability || {};
      const glLimitNum = parseCurrency(gl.limits?.each_occurrence || gl.each_occurrence);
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
        confidence_score: typeof data.confidence_score === "number" ? data.confidence_score : 0.96,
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
        return { ...prev, extracts_used: prev.max_free_extracts - remaining, remaining_free_extracts: remaining };
      });
    } catch {
      setExtractError("We could not reach CredenClear. Check your connection and try again.");
    } finally {
      setAuditingFile(null);
    }
  }

  const openQuote = () => setQuoteOpen(true);

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <GroupStrip />
      <Header
        view={view}
        onNavigate={navigate}
        theme={theme}
        onToggleTheme={() => setTheme(theme === "dark" ? "light" : "dark")}
        onQuote={openQuote}
      />

      <main className="flex-1">
        {view === "home" ? (
          <Landing onTry={() => navigate("workbench")} onQuote={openQuote} />
        ) : (
          <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
            {view === "workbench" && (
              <DashboardTab
                auditedRecords={auditedRecords}
                onAuditFile={handleAuditFile}
                onClearTable={() => {
                  setAuditedRecords([]);
                  setInspectedRecord(null);
                }}
                onInspectRecord={setInspectedRecord}
                rules={rules}
                setRules={setRules}
                demoSession={demoSession}
                remainingFreeExtracts={demoSession?.remaining_free_extracts ?? 1}
                unlockLoading={unlockLoading}
                unlockError={unlockError}
                extractError={extractError}
                onUnlockDemo={handleUnlockDemo}
                onOpenQuoteModal={openQuote}
              />
            )}
            {view === "rules" && <RulesTab rules={rules} setRules={setRules} />}
            {view === "samples" && <SamplesTab records={SAMPLE_RECORDS} onInspect={setInspectedRecord} />}
          </div>
        )}
      </main>

      <LoadingOverlay
        isLoading={Boolean(auditingFile)}
        title="Checking your certificate"
        subtitle={auditingFile ? `Reading ${auditingFile} and comparing it with your rules…` : "Working…"}
      />

      <InspectionModal
        record={inspectedRecord}
        isOpen={Boolean(inspectedRecord)}
        onClose={() => setInspectedRecord(null)}
      />

      {quoteOpen && <QuoteModal apiBase={API_BASE} prefill={prefill} onClose={() => setQuoteOpen(false)} />}
    </div>
  );
}
