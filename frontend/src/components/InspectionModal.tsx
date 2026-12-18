import { useEffect } from "react";
import type { ReactNode } from "react";
import type { AuditRecord } from "../types";
import { X, CheckCircle2, XCircle, FileText, AlertTriangle } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import { btnSecondary } from "../ui";

interface InspectionModalProps {
  record: AuditRecord | null;
  isOpen: boolean;
  onClose: () => void;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bg-surface p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-semibold">{children}</dd>
    </div>
  );
}

function Mark({ yes, yesText, noText }: { yes?: boolean; yesText: string; noText: string }) {
  return yes ? (
    <span className="inline-flex items-center gap-1.5 text-pass">
      <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> {yesText}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-muted">
      <XCircle className="h-4 w-4" aria-hidden="true" /> {noText}
    </span>
  );
}

export function InspectionModal({ record, isOpen, onClose }: InspectionModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !record) return null;

  const name = record.filename || record.file_name || "Certificate";
  const issues = [
    ...(record.violations || []).map((v: unknown) => ({
      text: typeof v === "string" ? v : JSON.stringify(v),
      kind: "violation" as const,
    })),
    ...(record.warnings || []).map((w: unknown) => ({
      text: typeof w === "string" ? w : JSON.stringify(w),
      kind: "warning" as const,
    })),
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Result for ${record.insured_name || name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-line bg-canvas shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line bg-surface px-5 py-4">
          <div className="space-y-1.5">
            <StatusBadge status={record.compliance_status} />
            <h2 className="font-display text-xl font-semibold leading-tight">
              {record.insured_name || name}
            </h2>
            <p className="font-mono text-xs text-muted">{name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-md border border-line text-muted hover:bg-sunken hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 gap-5 overflow-y-auto p-5 lg:grid-cols-2">
          <section aria-label="Document preview" className="flex min-h-[320px] flex-col">
            <div className="flex-1 overflow-hidden rounded-lg border border-line bg-surface">
              {record.preview_image ? (
                <iframe
                  src={`${record.preview_image}#toolbar=0&navpanes=0&view=FitH`}
                  title="Certificate preview"
                  className="h-full min-h-[460px] w-full border-0 bg-white"
                />
              ) : (
                <div className="grid h-full min-h-[320px] place-items-center p-8 text-center">
                  <div className="max-w-xs space-y-2 text-muted">
                    <FileText className="mx-auto h-8 w-8" aria-hidden="true" />
                    <p className="text-sm font-semibold text-ink">No PDF attached to this sample</p>
                    <p className="text-sm">
                      Upload your own certificate in the workbench to see it next to the extracted
                      fields.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </section>

          <div className="space-y-5">
            <section aria-labelledby="issues-h">
              <h3 id="issues-h" className="mb-2 font-display text-base font-semibold">
                Findings
              </h3>
              {issues.length === 0 ? (
                <p className="flex items-center gap-2 rounded-lg border border-pass/30 bg-pass-soft p-3 text-sm font-medium text-pass">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Nothing to fix. Every check passed.
                </p>
              ) : (
                <ul className="space-y-2">
                  {issues.map((issue, i) => (
                    <li
                      key={i}
                      className={`flex items-start gap-2.5 rounded-lg border p-3 text-sm ${
                        issue.kind === "violation"
                          ? "border-fail/30 bg-fail-soft text-fail"
                          : "border-warn/30 bg-warn-soft text-warn"
                      }`}
                    >
                      {issue.kind === "violation" ? (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>{issue.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="fields-h">
              <h3 id="fields-h" className="mb-2 font-display text-base font-semibold">
                What we read from the certificate
              </h3>
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
                <Field label="Insured">{record.insured_name || "N/A"}</Field>
                <Field label="Producer">{record.producer_name || "N/A"}</Field>
                <Field label="General liability, each occurrence">
                  <span className="font-mono">
                    {record.gl_limit ? `$${record.gl_limit.toLocaleString()}` : "N/A"}
                  </span>
                </Field>
                <Field label="Expires">
                  <span className="font-mono">{record.gl_expiration_date || "N/A"}</span>
                </Field>
                <Field label="Additional insured (ADDL INSR)">
                  <Mark yes={record.has_additional_insured} yesText="Checked" noText="Not checked" />
                </Field>
                <Field label="Subrogation waived (SUBR WVD)">
                  <Mark yes={record.has_subrogation_waived} yesText="Checked" noText="Not checked" />
                </Field>
                <Field label="Workers’ compensation">
                  <Mark yes={record.has_workers_comp} yesText="Listed" noText="Not listed" />
                </Field>
                <Field label="Confidence">
                  <span className="font-mono">{((record.confidence_score || 0) * 100).toFixed(1)}%</span>
                  {record.flagged_for_human_review && (
                    <span className="ml-2 text-xs font-medium text-warn">Sent to a reviewer</span>
                  )}
                </Field>
              </dl>
            </section>
          </div>
        </div>

        <div className="flex justify-end border-t border-line bg-surface px-5 py-3">
          <button type="button" onClick={onClose} className={btnSecondary}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
