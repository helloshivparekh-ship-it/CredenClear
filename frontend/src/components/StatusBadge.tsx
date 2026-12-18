import { CheckCircle2, AlertTriangle, XCircle } from "lucide-react";

export function StatusBadge({ status }: { status: string }) {
  if (status === "COMPLIANT") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-pass/30 bg-pass-soft px-2.5 py-0.5 text-xs font-semibold text-pass">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Compliant
      </span>
    );
  }
  if (status === "FLAGGED_FOR_REVIEW") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-warn/30 bg-warn-soft px-2.5 py-0.5 text-xs font-semibold text-warn">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> Needs review
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-fail/30 bg-fail-soft px-2.5 py-0.5 text-xs font-semibold text-fail">
      <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Non-compliant
    </span>
  );
}
