import { useState, useRef } from "react";
import type { ChangeEvent, DragEvent, FormEvent } from "react";
import type { AuditRecord } from "../types";
import { Upload, FileText, Search, Trash2, Eye, Wand2, X, CheckCircle2, XCircle, Lock, Unlock } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import { RulesForm, DEFAULT_RULES, type Rules } from "./RulesForm";
import { btnPrimary, btnSecondary, inputCls, panel } from "../ui";

export interface DemoSessionInfo {
  email: string;
  extracts_used: number;
  max_free_extracts: number;
  remaining_free_extracts: number;
}

interface DashboardTabProps {
  auditedRecords: AuditRecord[];
  onAuditFile: (file: File) => void;
  onClearTable: () => void;
  onInspectRecord: (record: AuditRecord) => void;
  rules: Rules;
  setRules: (r: Rules) => void;
  demoSession?: DemoSessionInfo | null;
  remainingFreeExtracts?: number;
  unlockLoading?: boolean;
  unlockError?: string | null;
  extractError?: string | null;
  onUnlockDemo?: (payload: {
    first_name: string;
    last_name: string;
    company_name: string;
    email: string;
  }) => void;
  onOpenQuoteModal?: () => void;
}

export function DashboardTab({
  auditedRecords,
  onAuditFile,
  onClearTable,
  onInspectRecord,
  rules,
  setRules,
  demoSession = null,
  remainingFreeExtracts = 1,
  unlockLoading = false,
  unlockError = null,
  extractError = null,
  onUnlockDemo,
  onOpenQuoteModal,
}: DashboardTabProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [emailInput, setEmailInput] = useState(demoSession?.email || "");
  const [editingGate, setEditingGate] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isGateActive = typeof onUnlockDemo === "function";
  const canUpload = !isGateActive || (Boolean(demoSession) && remainingFreeExtracts > 0);
  const showGateForm = isGateActive && (!demoSession || editingGate);

  const count = (s: string) => auditedRecords.filter((r) => r.compliance_status === s).length;
  const stats = [
    { label: "Checked", value: auditedRecords.length, tone: "text-ink" },
    { label: "Compliant", value: count("COMPLIANT"), tone: "text-pass" },
    { label: "Needs review", value: count("FLAGGED_FOR_REVIEW"), tone: "text-warn" },
    { label: "Non-compliant", value: count("NON_COMPLIANT"), tone: "text-fail" },
  ];

  function takeFile(file?: File) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setFileError("That file is not a PDF. Choose a certificate of insurance saved as a .pdf.");
      return;
    }
    setFileError(null);
    setSelectedFile(file);
  }

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (canUpload) takeFile(e.dataTransfer.files?.[0]);
  };

  const handleSelect = (e: ChangeEvent<HTMLInputElement>) => {
    if (canUpload) takeFile(e.target.files?.[0]);
  };

  const handleUnlock = (e: FormEvent) => {
    e.preventDefault();
    if (!onUnlockDemo) return;
    onUnlockDemo({
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      company_name: companyName.trim(),
      email: emailInput.trim().toLowerCase(),
    });
    setEditingGate(false);
  };

  const q = searchQuery.toLowerCase();
  const filtered = auditedRecords.filter(
    (r) =>
      (r.insured_name || "").toLowerCase().includes(q) ||
      (r.producer_name || "").toLowerCase().includes(q) ||
      (r.filename || r.file_name || "").toLowerCase().includes(q)
  );

  const stepNo =
    "grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-canvas";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight">Workbench</h1>
        <p className="mt-1 text-muted">Check a certificate against your rules and keep a record of every result.</p>
      </div>

      <dl className={`${panel} grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x`}>
        {stats.map((s) => (
          <div key={s.label} className="border-b border-line p-4 sm:border-b-0 sm:p-5 [&:nth-child(odd)]:border-r sm:[&:nth-child(odd)]:border-r-0">
            <dt className="text-sm text-muted">{s.label}</dt>
            <dd className={`mt-1 font-display text-4xl font-semibold tracking-tight ${s.tone}`}>{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section className={`${panel} p-6`} aria-labelledby="check-h">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <h2 id="check-h" className="flex items-center gap-2 font-display text-lg font-semibold">
              <Upload className="h-4 w-4 text-accent-ink" aria-hidden="true" /> Check a certificate
            </h2>
            {isGateActive && (
              <span
                className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${
                  remainingFreeExtracts > 0
                    ? "border-pass/30 bg-pass-soft text-pass"
                    : "border-fail/30 bg-fail-soft text-fail"
                }`}
              >
                {remainingFreeExtracts} free check left
              </span>
            )}
          </div>

          {isGateActive && (
            <div className="mb-5 flex gap-3">
              <span className={stepNo}>1</span>
              <div className="min-w-0 flex-1">
                <h3 className="mb-2 text-sm font-semibold">Tell us who you are to unlock your free check</h3>
                {showGateForm ? (
                  <form onSubmit={handleUnlock} className="space-y-2.5">
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <input required aria-label="First name" placeholder="First name" value={firstName} onChange={(e) => setFirstName(e.target.value)} className={inputCls} />
                      <input required aria-label="Last name" placeholder="Last name" value={lastName} onChange={(e) => setLastName(e.target.value)} className={inputCls} />
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <input required aria-label="Company name" placeholder="Company name" value={companyName} onChange={(e) => setCompanyName(e.target.value)} className={inputCls} />
                      <input required type="email" aria-label="Work email" placeholder="Work email" value={emailInput} onChange={(e) => setEmailInput(e.target.value)} className={inputCls} />
                    </div>
                    <button type="submit" disabled={unlockLoading} className={btnPrimary}>
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      {unlockLoading ? "Unlocking…" : "Unlock free check"}
                    </button>
                    {unlockError && <p role="alert" className="text-sm font-medium text-fail">{unlockError}</p>}
                  </form>
                ) : (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="inline-flex items-center gap-1.5 font-medium text-pass">
                      <Unlock className="h-4 w-4" aria-hidden="true" /> Unlocked for {demoSession?.email}
                    </span>
                    <span className="text-muted">
                      {demoSession?.extracts_used}/{demoSession?.max_free_extracts} used
                    </span>
                    <button type="button" onClick={() => setEditingGate(true)} className="cursor-pointer text-accent-ink underline underline-offset-2">
                      Use a different email
                    </button>
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flex gap-3">
            {isGateActive && <span className={stepNo}>2</span>}
            <div className="min-w-0 flex-1">
              {isGateActive && <h3 className="mb-2 text-sm font-semibold">Add the certificate</h3>}
              <div
                onDragOver={(e) => {
                  if (!canUpload) return;
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
                  !canUpload
                    ? "border-line opacity-60"
                    : isDragging
                    ? "border-accent-ink bg-accent-soft"
                    : "border-line bg-sunken/50"
                }`}
              >
                <input ref={fileInputRef} type="file" accept=".pdf" disabled={!canUpload} className="hidden" onChange={handleSelect} />
                {selectedFile ? (
                  <div className="flex items-center justify-between gap-3 text-left">
                    <div className="flex min-w-0 items-center gap-3">
                      <FileText className="h-6 w-6 shrink-0 text-accent-ink" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{selectedFile.name}</p>
                        <p className="text-xs text-muted">Ready to check</p>
                      </div>
                    </div>
                    <button type="button" onClick={() => setSelectedFile(null)} aria-label="Remove file" className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-md text-muted hover:bg-sunken hover:text-ink">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="text-sm font-semibold">
                      {canUpload
                        ? "Drop an ACORD 25 PDF here"
                        : demoSession && remainingFreeExtracts <= 0
                        ? "You have used your free check"
                        : "Unlock your free check first"}
                    </p>
                    <p className="mb-4 mt-1 text-xs text-muted">PDF only, up to 25 MB</p>
                    {canUpload ? (
                      <button type="button" onClick={() => fileInputRef.current?.click()} className={btnSecondary}>
                        Choose a file
                      </button>
                    ) : (
                      onOpenQuoteModal && demoSession && (
                        <button type="button" onClick={onOpenQuoteModal} className={btnPrimary}>
                          Request a quote to keep going
                        </button>
                      )
                    )}
                  </>
                )}
              </div>

              {(fileError || extractError) && (
                <div role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-fail/30 bg-fail-soft p-3 text-sm text-fail">
                  <span>{fileError || extractError}</span>
                  {extractError && onOpenQuoteModal && (
                    <button type="button" onClick={onOpenQuoteModal} className="shrink-0 cursor-pointer font-semibold underline">
                      Request a quote
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={!selectedFile || !canUpload}
                onClick={() => {
                  if (selectedFile && canUpload) {
                    onAuditFile(selectedFile);
                    setSelectedFile(null);
                  }
                }}
                className={`${btnPrimary} mt-4 w-full`}
              >
                <Wand2 className="h-4 w-4" aria-hidden="true" /> Check this certificate
              </button>
            </div>
          </div>
        </section>

        <section className={`${panel} p-6`} aria-labelledby="rules-h">
          <div className="mb-5 flex items-center justify-between gap-3">
            <h2 id="rules-h" className="font-display text-lg font-semibold">Your minimums</h2>
            <button type="button" onClick={() => setRules(DEFAULT_RULES)} className="cursor-pointer text-sm text-accent-ink underline underline-offset-2">
              Reset
            </button>
          </div>
          <RulesForm rules={rules} setRules={setRules} />
        </section>
      </div>

      <section className={panel} aria-labelledby="ledger-h">
        <div className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="ledger-h" className="font-display text-lg font-semibold">Results</h2>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input type="search" aria-label="Search results" placeholder="Search insured or producer" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className={`${inputCls} pl-9`} />
            </div>
            <button type="button" onClick={onClearTable} className={btnSecondary}>
              <Trash2 className="h-4 w-4" aria-hidden="true" /> Clear
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-muted">
                {["Result", "Insured", "Producer", "GL limit", "Expires", "Addl insured", "Confidence"].map((h) => (
                  <th key={h} scope="col" className="px-5 py-3 font-semibold">{h}</th>
                ))}
                <th scope="col" className="px-5 py-3"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-14 text-center text-muted">
                    {auditedRecords.length === 0
                      ? "No results yet. Unlock your free check, then add a certificate above."
                      : "Nothing matches that search."}
                  </td>
                </tr>
              ) : (
                filtered.map((r, i) => (
                  <tr key={r.id ?? i} className="hover:bg-sunken/60">
                    <td className="px-5 py-3.5"><StatusBadge status={r.compliance_status} /></td>
                    <td className="px-5 py-3.5 font-semibold">{r.insured_name || r.file_name || "Unknown"}</td>
                    <td className="px-5 py-3.5 text-muted">{r.producer_name || "N/A"}</td>
                    <td className="px-5 py-3.5 font-mono">{r.gl_limit ? `$${r.gl_limit.toLocaleString()}` : <span className="text-muted">N/A</span>}</td>
                    <td className="px-5 py-3.5 font-mono">{r.gl_expiration_date || <span className="text-muted">Missing</span>}</td>
                    <td className="px-5 py-3.5">
                      {r.has_additional_insured ? (
                        <span className="inline-flex items-center gap-1 font-medium text-pass"><CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Yes</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-fail"><XCircle className="h-4 w-4" aria-hidden="true" /> No</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-mono">{((r.confidence_score || 0) * 100).toFixed(0)}%</td>
                    <td className="px-5 py-3.5 text-right">
                      <button type="button" onClick={() => onInspectRecord(r)} className={`${btnSecondary} !px-3 !py-1.5`}>
                        <Eye className="h-4 w-4" aria-hidden="true" /> Open
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
