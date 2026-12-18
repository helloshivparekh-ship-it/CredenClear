import { useState } from "react";
import type { ReactNode } from "react";
import { ArrowRight, ArrowUpRight, Check, X, Mail, ChevronDown } from "lucide-react";
import { Logo } from "./Logo";
import { RulesForm, DEFAULT_RULES, type Rules } from "./RulesForm";
import { GROUP_URL, GROUP_EMAIL } from "./GroupStrip";
import { SAMPLE_RECORDS } from "../sampleData";
import type { AuditRecord } from "../types";
import { btnPrimary, btnSecondary } from "../ui";

interface LandingProps {
  onTry: () => void;
  onQuote: () => void;
}

/* ---------- example logic used by the interactive certificate ---------- */

type Verdict = "COMPLIANT" | "FLAGGED_FOR_REVIEW" | "NON_COMPLIANT";

function evaluate(r: AuditRecord, rules: Rules) {
  const min = Number(rules.glLimit);
  const gl = r.gl_limit ?? 0;
  const expired = r.gl_expiration_date ? new Date(r.gl_expiration_date) < new Date() : false;
  const lowGl = gl < min;
  const issues: string[] = [];
  if (lowGl) issues.push(`General liability ($${gl.toLocaleString()}) is below your $${min.toLocaleString()} minimum`);
  if (expired) issues.push("The policy has expired");
  const noAddl = rules.addlInsr && !r.has_additional_insured;
  const noSubr = rules.subrWvd && !r.has_subrogation_waived;
  const noWc = rules.workersComp && !r.has_workers_comp;
  if (noAddl) issues.push("Additional insured is not checked");
  if (noSubr) issues.push("Subrogation waiver is not checked");
  if (noWc) issues.push("Workers\u2019 compensation is not listed");
  const status: Verdict = issues.length === 0 ? "COMPLIANT" : lowGl || expired ? "NON_COMPLIANT" : "FLAGGED_FOR_REVIEW";
  return { status, issues, expired, lowGl, noAddl, noSubr, noWc };
}

const VERDICT: Record<Verdict, { label: string; box: string }> = {
  COMPLIANT: { label: "Compliant", box: "border-pass/40 bg-pass-soft text-pass" },
  FLAGGED_FOR_REVIEW: { label: "Needs review", box: "border-warn/40 bg-warn-soft text-warn" },
  NON_COMPLIANT: { label: "Non-compliant", box: "border-fail/40 bg-fail-soft text-fail" },
};

const SAMPLE_LABELS = ["Passes", "Missing endorsement", "Expired, low limit"];

function Cell({ label, bad, children, className = "" }: { label: string; bad?: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 p-3 ${bad ? "bg-fail-soft" : "bg-surface"} ${className}`}>
      <div className="text-[11px] leading-none text-muted">{label}</div>
      <div className={`mt-1.5 break-words text-[13px] font-semibold sm:text-sm ${bad ? "text-fail" : ""}`}>{children}</div>
    </div>
  );
}

function Box({ checked, bad }: { checked?: boolean; bad?: boolean }) {
  return (
    <span
      className={`inline-grid h-[18px] w-[18px] shrink-0 place-items-center border text-[12px] font-bold leading-none ${bad ? "border-fail" : "border-ink"}`}
      aria-label={checked ? "Checked" : "Not checked"}
    >
      {checked ? "X" : ""}
    </span>
  );
}

function SampleTabs({ idx, onChange }: { idx: number; onChange: (i: number) => void }) {
  return (
    <div role="tablist" aria-label="Sample certificates" className="mb-4 flex flex-wrap gap-2">
      {SAMPLE_LABELS.map((label, i) => (
        <button
          key={label}
          role="tab"
          type="button"
          aria-selected={idx === i}
          onClick={() => onChange(i)}
          className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
            idx === i ? "border-ink bg-ink text-canvas" : "border-line bg-surface text-muted hover:text-ink"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** A certificate drawn like the real form, graded live against the given rules. */
function CertificateCard({ record, rules }: { record: AuditRecord; rules: Rules }) {
  const e = evaluate(record, rules);
  const v = VERDICT[e.status];
  return (
    <div className="relative">
      <div aria-hidden="true" className="paper absolute inset-0 -rotate-2 rounded-lg border border-line opacity-60" />
      <div aria-hidden="true" className="paper absolute inset-0 rotate-1 rounded-lg border border-line opacity-80" />
      <div className="paper relative overflow-hidden rounded-lg border border-line shadow-2xl shadow-black/40">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <span className="text-sm font-semibold">Certificate of liability insurance</span>
          <span className="font-mono text-xs text-muted">ACORD 25</span>
        </div>
        <div className="grid grid-cols-2 gap-px bg-line">
          <Cell label="Insured" className="col-span-2">{record.insured_name}</Cell>
          <Cell label="Producer" className="col-span-2">{record.producer_name}</Cell>
          <Cell label="General liability, each occurrence" bad={e.lowGl}>
            <span className="font-mono">${(record.gl_limit ?? 0).toLocaleString()}</span>
          </Cell>
          <Cell label="Policy expires" bad={e.expired}>
            <span className="font-mono">{record.gl_expiration_date}</span>
          </Cell>
          <Cell label="Additional insured" bad={e.noAddl}>
            <span className="inline-flex items-center gap-2"><Box checked={record.has_additional_insured} bad={e.noAddl} /> ADDL INSR</span>
          </Cell>
          <Cell label="Subrogation waived" bad={e.noSubr}>
            <span className="inline-flex items-center gap-2"><Box checked={record.has_subrogation_waived} bad={e.noSubr} /> SUBR WVD</span>
          </Cell>
          <Cell label="Workers’ compensation" bad={e.noWc}>
            <span className="inline-flex items-center gap-2"><Box checked={record.has_workers_comp} bad={e.noWc} /> Listed</span>
          </Cell>
          <Cell label="Reading confidence">
            <span className="font-mono">{((record.confidence_score ?? 0) * 100).toFixed(0)}%</span>
          </Cell>
        </div>
        <div className={`border-t px-4 py-3 ${v.box}`} aria-live="polite">
          <div className="font-display text-lg font-semibold leading-tight">{v.label}</div>
          <div className="mt-0.5 text-sm">{e.issues.length ? e.issues.join(". ") : "Every check passed against your rules."}</div>
        </div>
      </div>
    </div>
  );
}

/* ---------- page content ---------- */

const BY_HAND = [
  "Open each PDF and hunt for the limits",
  "Squint at the endorsement checkboxes",
  "Retype the numbers into your TMS",
  "Hope nothing was misread",
];
const WITH_US = [
  "Upload the certificate",
  "Limits, dates and endorsements are read for you",
  "Checked against your minimums, with reasons",
  "Anything unsure goes to a person",
];

const STEPS = [
  { t: "Send the certificate", d: "Upload a PDF today. Automatic intake from your onboarding platform is on the roadmap." },
  { t: "We read it and check your rules", d: "CredenClear pulls the limits, dates and endorsements from the ACORD 25 and compares each one with your minimums." },
  { t: "You get a clear answer", d: "Compliant, needs review or non-compliant, with the reasons listed. Results we are unsure about go to a person." },
];

const FAQ = [
  ["Which certificates can it read?", "ACORD 25 certificates of liability insurance saved as PDFs. They can come from any agent or source."],
  ["Does it replace our onboarding platform or TMS?", "No. CredenClear is built to sit between them. Today you upload a PDF in the workbench. Platform connections and delivery to your TMS are on the roadmap."],
  ["What if it is not sure about a value?", "Every certificate gets a confidence score. Low-confidence results are flagged so a person can look at them before anyone relies on them."],
  ["Can I set my own requirements?", "Yes. Choose the minimum general liability limit and which endorsements must be present. Every certificate is checked against the same rules."],
  ["What does it cost?", "Your first check is free. After that, request a quote and we will price it around your volume and the systems you use."],
];

export function Landing({ onTry, onQuote }: LandingProps) {
  const [heroIdx, setHeroIdx] = useState(1);
  const [labIdx, setLabIdx] = useState(1);
  const [labRules, setLabRules] = useState<Rules>(DEFAULT_RULES);

  return (
    <div>
      {/* HERO */}
      <section className="brand-dark relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_70%_at_80%_15%,rgba(148,25,63,0.38),transparent_70%)]" />
        <img
          src="/logo-icon.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-16 w-[420px] opacity-[0.06] sm:w-[560px]"
        />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:py-24">
          <div>
            <p className="rise wordmark text-[11px] !font-medium !tracking-[0.28em] text-accent-ink sm:text-xs">
              Your roadmap to the future of compliance
            </p>
            <h1 className="rise rise-2 mt-5 font-display text-[2.15rem] font-semibold leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.4rem]">
              Know a carrier’s insurance is in order before you book the load.
            </h1>
            <p className="rise rise-3 mt-6 max-w-xl text-base text-muted sm:text-lg">
              CredenClear reads each ACORD 25 certificate of insurance, checks it against your rules, and tells you whether
              the carrier is compliant. No retyping, no squinting at checkboxes.
            </p>
            <div className="rise rise-3 mt-8 flex flex-col gap-3 sm:flex-row">
              <button type="button" onClick={onTry} className={btnPrimary}>
                Check a certificate free <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" onClick={onQuote} className={btnSecondary}>Request a quote</button>
            </div>
            <ul className="rise rise-3 mt-10 grid gap-3 text-sm text-muted sm:grid-cols-3">
              {["Reads ACORD 25 PDFs", "Checks your own rules", "Flags what it is unsure of"].map((t) => (
                <li key={t} className="flex items-center gap-2 border-t border-line pt-3">
                  <Check className="h-4 w-4 shrink-0 text-accent-ink" aria-hidden="true" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="rise rise-2 mx-auto w-full max-w-xl px-1 sm:px-3">
            <SampleTabs idx={heroIdx} onChange={setHeroIdx} />
            <CertificateCard record={SAMPLE_RECORDS[heroIdx]} rules={DEFAULT_RULES} />
          </div>
        </div>
      </section>

      {/* BY HAND VS CREDENCLEAR */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
        <h2 className="max-w-2xl font-display text-2xl font-semibold tracking-tight sm:text-3xl">
          Reading certificates by hand does not scale
        </h2>
        <p className="mt-3 max-w-2xl text-muted">
          Built for freight brokers, logistics operators and carrier onboarding teams who handle certificates every day.
        </p>
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-line bg-surface p-6">
            <h3 className="font-display text-lg font-semibold text-muted">Reviewing by hand</h3>
            <ul className="mt-4 space-y-3">
              {BY_HAND.map((t) => (
                <li key={t} className="flex items-start gap-3 text-muted">
                  <X className="mt-0.5 h-4 w-4 shrink-0 text-fail" aria-hidden="true" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border-2 border-accent-ink bg-surface p-6">
            <h3 className="font-display text-lg font-semibold">With CredenClear</h3>
            <ul className="mt-4 space-y-3">
              {WITH_US.map((t) => (
                <li key={t} className="flex items-start gap-3">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-pass" aria-hidden="true" /> {t}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* RULES LAB */}
      <section id="rules" className="brand-dark border-y border-line">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
          <div className="order-2 lg:order-1">
            <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
              Change the rules. Watch the answer change.
            </h2>
            <p className="mt-3 max-w-lg text-muted">
              Set the minimum limit and the endorsements you require. The same certificate gets a different result under
              different rules. Try it on the certificate.
            </p>
            <div className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-6">
              <RulesForm rules={labRules} setRules={setLabRules} />
            </div>
          </div>
          <div className="order-1 mx-auto w-full max-w-xl px-1 sm:px-3 lg:order-2">
            <SampleTabs idx={labIdx} onChange={setLabIdx} />
            <CertificateCard record={SAMPLE_RECORDS[labIdx]} rules={labRules} />
            <p className="mt-4 text-xs text-muted">An illustration of how rules change the result. Your real results come from the workbench.</p>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
        <h2 className="max-w-2xl font-display text-2xl font-semibold tracking-tight sm:text-3xl">
          What happens to each certificate
        </h2>
        <ol className="mt-10 grid gap-8 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.t} className="border-t-2 border-accent-ink pt-4">
              <span className="font-display text-4xl font-semibold text-accent-ink">0{i + 1}</span>
              <h3 className="mt-2 font-display text-xl font-semibold">{s.t}</h3>
              <p className="mt-2 text-muted">{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* INTEGRATIONS */}
      <section id="integrations" className="border-y border-line bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
          <h2 className="max-w-2xl font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            Built to sit between your onboarding platform and your TMS
          </h2>
          <p className="mt-3 max-w-2xl text-muted">
            You should not have to replace either one. Certificates come in from where you already collect them, and clean
            data goes out to where you already work.
          </p>
          <div className="mt-10 grid items-center gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
            <div className="rounded-lg border border-line p-5">
              <h3 className="font-semibold">Onboarding platforms</h3>
              <p className="mt-1 text-sm text-muted">RMIS, MyCarrierPortal, Highway</p>
              <p className="mt-3 inline-block rounded-full bg-sunken px-2.5 py-0.5 text-xs font-semibold text-muted">On the roadmap</p>
            </div>
            <ArrowRight className="mx-auto h-5 w-5 rotate-90 text-muted md:rotate-0" aria-hidden="true" />
            <div className="flex flex-col items-center gap-2 rounded-lg border-2 border-accent-ink p-5 text-center">
              <Logo size={44} />
              <h3 className="wordmark text-sm">CredenClear</h3>
              <p className="text-sm text-muted">Read, check, flag</p>
              <p className="inline-block rounded-full bg-pass-soft px-2.5 py-0.5 text-xs font-semibold text-pass">Live today</p>
            </div>
            <ArrowRight className="mx-auto h-5 w-5 rotate-90 text-muted md:rotate-0" aria-hidden="true" />
            <div className="rounded-lg border border-line p-5">
              <h3 className="font-semibold">Your TMS</h3>
              <p className="mt-1 text-sm text-muted">A signed webhook with the parsed data and a link to the original certificate</p>
              <p className="mt-3 inline-block rounded-full bg-sunken px-2.5 py-0.5 text-xs font-semibold text-muted">On the roadmap</p>
            </div>
          </div>
        </div>
      </section>

      {/* BUILT FOR REVIEW */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
        <h2 className="max-w-2xl font-display text-2xl font-semibold tracking-tight sm:text-3xl">Made so a person can step in</h2>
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

      {/* FAQ */}
      <section className="border-t border-line bg-surface">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-20">
          <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Questions people ask</h2>
          <div className="mt-8 divide-y divide-line border-y border-line">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-4">
                <summary className="flex cursor-pointer items-center justify-between gap-4 font-medium">
                  {q}
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="mt-3 text-muted">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* GROUP */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="grid items-center gap-6 rounded-xl border border-line bg-surface p-6 sm:p-8 md:grid-cols-[1fr_auto]">
          <div>
            <p className="text-sm font-semibold text-accent-ink">Part of the group</p>
            <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight">CredenClear is a Rianslegacy company</h2>
            <p className="mt-2 max-w-2xl text-muted">
              Rianslegacy is a holding company building lasting businesses through trusted enterprise. CredenClear is its logistics
              and compliance company.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row md:flex-col">
            <a href={GROUP_URL} target="_blank" rel="noopener noreferrer" className={btnSecondary}>
              Visit rianslegacy.com <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <a href={`mailto:${GROUP_EMAIL}`} className={btnSecondary}>
              <Mail className="h-4 w-4" aria-hidden="true" /> {GROUP_EMAIL}
            </a>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="brand-dark relative overflow-hidden border-t border-line">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_90%_at_15%_100%,rgba(148,25,63,0.3),transparent_70%)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 sm:py-20 md:grid-cols-2">
          <img src="/logo-lockup.png" alt="CredenClear: your roadmap to the future of compliance" className="w-full max-w-lg rounded-lg" />
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">See it on a real certificate</h2>
            <p className="mt-2 text-muted">Your first check is free. Upload an ACORD 25 and get a result in the workbench.</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button type="button" onClick={onTry} className={btnPrimary}>Open the workbench</button>
              <button type="button" onClick={onQuote} className={btnSecondary}>Request a quote</button>
            </div>
          </div>
        </div>
      </section>

      <footer className="brand-dark border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span className="flex items-center gap-2">
            <Logo size={22} /> © 2026 CredenClear, a Rianslegacy company
          </span>
          <span className="flex flex-wrap gap-x-5 gap-y-1">
            <a href={GROUP_URL} target="_blank" rel="noopener noreferrer" className="hover:text-ink">rianslegacy.com</a>
            <a href={`mailto:${GROUP_EMAIL}`} className="hover:text-ink">{GROUP_EMAIL}</a>
          </span>
        </div>
      </footer>
    </div>
  );
}
