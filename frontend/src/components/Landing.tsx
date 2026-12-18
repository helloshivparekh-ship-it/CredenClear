import { useState } from "react";
import type { ReactNode } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Logo } from "./Logo";
import { SAMPLE_RECORDS } from "../sampleData";
import { btnPrimary, btnSecondary } from "../ui";

interface LandingProps {
  onTry: () => void;
  onQuote: () => void;
}

const SAMPLE_LABELS = ["Passes", "Missing endorsement", "Expired, low limit"];

const VERDICT: Record<string, { label: string; box: string }> = {
  COMPLIANT: { label: "Compliant", box: "border-pass/40 bg-pass-soft text-pass" },
  FLAGGED_FOR_REVIEW: { label: "Needs review", box: "border-warn/40 bg-warn-soft text-warn" },
  NON_COMPLIANT: { label: "Non-compliant", box: "border-fail/40 bg-fail-soft text-fail" },
};

function Cell({ label, bad, children, className = "" }: { label: string; bad?: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={`p-3 ${bad ? "bg-fail-soft" : "bg-surface"} ${className}`}>
      <div className="text-[11px] leading-none text-muted">{label}</div>
      <div className={`mt-1.5 break-words text-sm font-semibold ${bad ? "text-fail" : ""}`}>{children}</div>
    </div>
  );
}

function Box({ checked, bad }: { checked?: boolean; bad?: boolean }) {
  return (
    <span
      className={`inline-grid h-[18px] w-[18px] place-items-center border text-[12px] font-bold leading-none ${
        bad ? "border-fail" : "border-ink"
      }`}
      aria-label={checked ? "Checked" : "Not checked"}
    >
      {checked ? "X" : ""}
    </span>
  );
}

function CertificateDemo() {
  const [idx, setIdx] = useState(1);
  const r = SAMPLE_RECORDS[idx];
  const v = VERDICT[r.compliance_status];
  const expired = r.gl_expiration_date ? new Date(r.gl_expiration_date) < new Date() : false;
  const lowGl = (r.gl_limit ?? 0) < 1000000;

  return (
    <div className="w-full max-w-xl">
      <div role="tablist" aria-label="Sample certificates" className="mb-3 flex flex-wrap gap-1.5">
        {SAMPLE_LABELS.map((label, i) => (
          <button
            key={label}
            role="tab"
            type="button"
            aria-selected={idx === i}
            onClick={() => setIdx(i)}
            className={`cursor-pointer rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
              idx === i ? "border-ink bg-ink text-canvas" : "border-line bg-surface text-muted hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-lg border border-ink/80 bg-surface shadow-[6px_6px_0_0_var(--line)]">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <span className="text-sm font-semibold">Certificate of liability insurance</span>
          <span className="font-mono text-xs text-muted">ACORD 25</span>
        </div>
        <div className="grid grid-cols-2 gap-px bg-line">
          <Cell label="Insured" className="col-span-2">{r.insured_name}</Cell>
          <Cell label="Producer" className="col-span-2">{r.producer_name}</Cell>
          <Cell label="General liability, each occurrence" bad={lowGl}>
            <span className="font-mono">${(r.gl_limit ?? 0).toLocaleString()}</span>
          </Cell>
          <Cell label="Policy expires" bad={expired}>
            <span className="font-mono">{r.gl_expiration_date}</span>
          </Cell>
          <Cell label="Additional insured" bad={!r.has_additional_insured}>
            <span className="inline-flex items-center gap-2"><Box checked={r.has_additional_insured} bad={!r.has_additional_insured} /> ADDL INSR</span>
          </Cell>
          <Cell label="Subrogation waived">
            <span className="inline-flex items-center gap-2"><Box checked={r.has_subrogation_waived} /> SUBR WVD</span>
          </Cell>
        </div>
        <div className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t px-4 py-3 ${v.box}`}>
          <div>
            <div className="font-display text-lg font-semibold leading-tight">{v.label}</div>
            <div className="text-sm">
              {r.violations && r.violations.length > 0 ? r.violations[0] : "Every check passed against the default rules."}
            </div>
          </div>
          <div className="font-mono text-sm">Confidence {((r.confidence_score ?? 0) * 100).toFixed(0)}%</div>
        </div>
      </div>
    </div>
  );
}

const STEPS = [
  { t: "Send the certificate", d: "Upload a PDF today. Automatic intake from your onboarding platform is on the roadmap." },
  { t: "We read it and check your rules", d: "CredenClear pulls the limits, dates and endorsements from the ACORD 25 and compares each one with the minimums you set." },
  { t: "You get a clear answer", d: "Compliant, needs review or non-compliant, with the reasons listed. Results we are unsure about go to a person." },
];

const CHECKS = [
  "General liability, each occurrence, against your minimum",
  "Policy expiration date",
  "Additional insured (ADDL INSR)",
  "Subrogation waived (SUBR WVD)",
  "Workers’ compensation",
];

export function Landing({ onTry, onQuote }: LandingProps) {
  return (
    <div>
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:py-24">
        <div>
          <h1 className="font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
            Know a carrier’s insurance is in order before you book the load.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-muted">
            CredenClear reads each ACORD 25 certificate of insurance, checks it against your rules, and tells you whether the
            carrier is compliant. No retyping, no squinting at checkboxes.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" onClick={onTry} className={btnPrimary}>
              Check a sample certificate <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={onQuote} className={btnSecondary}>Request a quote</button>
          </div>
        </div>
        <CertificateDemo />
      </section>

      <section id="how" className="border-y border-line bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <h2 className="max-w-2xl font-display text-3xl font-semibold tracking-tight">What happens to each certificate</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.t} className="border-t-2 border-ink pt-4">
                <span className="font-mono text-sm text-muted">Step {i + 1}</span>
                <h3 className="mt-1 font-display text-xl font-semibold">{s.t}</h3>
                <p className="mt-2 text-muted">{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="rules" className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
        <div>
          <h2 className="font-display text-3xl font-semibold tracking-tight">Set your minimums once. Every certificate gets the same check.</h2>
          <p className="mt-4 max-w-lg text-muted">
            Choose the general liability limit you require and which endorsements must be present. CredenClear applies those
            rules to every certificate and lists exactly what failed.
          </p>
        </div>
        <ul className="divide-y divide-line border-y border-line">
          {CHECKS.map((c) => (
            <li key={c} className="flex items-center gap-3 py-3.5">
              <span className="grid h-5 w-5 place-items-center border border-ink"><Check className="h-3.5 w-3.5" aria-hidden="true" /></span>
              <span>{c}</span>
            </li>
          ))}
        </ul>
      </section>

      <section id="integrations" className="border-y border-line bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <h2 className="max-w-2xl font-display text-3xl font-semibold tracking-tight">Built to sit between your onboarding platform and your TMS</h2>
          <p className="mt-4 max-w-2xl text-muted">
            You should not have to replace either one. Certificates come in from where you already collect them, and clean data
            goes out to where you already work.
          </p>
          <div className="mt-10 grid items-center gap-4 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
            <div className="rounded-lg border border-line p-5">
              <h3 className="font-semibold">Onboarding platforms</h3>
              <p className="mt-1 text-sm text-muted">RMIS, MyCarrierPortal, Highway</p>
              <p className="mt-3 inline-block rounded-full bg-sunken px-2.5 py-0.5 text-xs font-semibold text-muted">On the roadmap</p>
            </div>
            <ArrowRight className="mx-auto hidden h-5 w-5 text-muted md:block" aria-hidden="true" />
            <div className="flex flex-col items-center gap-2 rounded-lg border-2 border-ink p-5 text-center">
              <Logo size={40} />
              <h3 className="font-display text-lg font-semibold">CredenClear</h3>
              <p className="text-sm text-muted">Read, check, flag</p>
              <p className="inline-block rounded-full bg-pass-soft px-2.5 py-0.5 text-xs font-semibold text-pass">Live today</p>
            </div>
            <ArrowRight className="mx-auto hidden h-5 w-5 text-muted md:block" aria-hidden="true" />
            <div className="rounded-lg border border-line p-5">
              <h3 className="font-semibold">Your TMS</h3>
              <p className="mt-1 text-sm text-muted">A signed webhook with the parsed data and a link to the original certificate</p>
              <p className="mt-3 inline-block rounded-full bg-sunken px-2.5 py-0.5 text-xs font-semibold text-muted">On the roadmap</p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <h2 className="max-w-2xl font-display text-3xl font-semibold tracking-tight">Made so a person can step in</h2>
        <dl className="mt-10 grid gap-8 md:grid-cols-3">
          {[
            ["A confidence score on every certificate", "You see how sure the reading was, not just the answer."],
            ["Unsure results go to a reviewer", "Low-confidence certificates are flagged so nothing slips through on a guess."],
            ["A record of every check", "Every result stays in a searchable list you can open again, with the reasons."],
          ].map(([t, d]) => (
            <div key={t} className="border-l-2 border-accent-ink pl-4">
              <dt className="font-display text-lg font-semibold">{t}</dt>
              <dd className="mt-1 text-muted">{d}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="border-t border-line bg-ink text-canvas">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center">
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-tight">See it on a real certificate</h2>
            <p className="mt-2 opacity-80">Your first check is free. Upload an ACORD 25 and get a result in the workbench.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={onTry} className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-canvas px-4 py-2.5 text-sm font-semibold text-ink hover:opacity-90">
              Open the workbench
            </button>
            <button type="button" onClick={onQuote} className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-canvas/40 px-4 py-2.5 text-sm font-semibold text-canvas hover:bg-canvas/10">
              Request a quote
            </button>
          </div>
        </div>
      </section>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted sm:px-6">
          <span className="flex items-center gap-2"><Logo size={22} /> © 2026 CredenClear</span>
          <span>Certificate of insurance checks for freight brokers</span>
        </div>
      </footer>
    </div>
  );
}
