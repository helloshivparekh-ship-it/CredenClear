import type { AuditRecord } from "../types";
import { StatusBadge } from "./StatusBadge";
import { btnSecondary, panel } from "../ui";

interface SamplesTabProps {
  records: AuditRecord[];
  onInspect: (record: AuditRecord) => void;
}

export function SamplesTab({ records, onInspect }: SamplesTabProps) {
  return (
    <div className="space-y-6">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Sample certificates</h1>
        <p className="mt-2 text-muted">
          Three prepared examples, one for each result CredenClear can give. Open one to see the
          extracted fields and the reasons behind the result.
        </p>
      </div>
      <ul className="grid gap-4 md:grid-cols-3">
        {records.map((r) => (
          <li key={r.id} className={`${panel} flex flex-col gap-4 p-5`}>
            <StatusBadge status={r.compliance_status} />
            <div className="flex-1">
              <h2 className="font-display text-lg font-semibold leading-snug">{r.insured_name}</h2>
              <p className="mt-1 break-all font-mono text-xs text-muted">{r.filename}</p>
              {r.violations && r.violations.length > 0 && (
                <p className="mt-3 text-sm text-muted">{r.violations[0]}</p>
              )}
            </div>
            <button type="button" onClick={() => onInspect(r)} className={btnSecondary}>
              Open result
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
