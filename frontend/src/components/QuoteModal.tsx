import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { X, Send, CheckCircle2 } from "lucide-react";
import { btnPrimary, inputCls } from "../ui";

export interface QuotePrefill {
  company: string;
  contact: string;
  email: string;
}

interface QuoteModalProps {
  apiBase: string;
  prefill: QuotePrefill;
  onClose: () => void;
}

export function QuoteModal({ apiBase, prefill, onClose }: QuoteModalProps) {
  const [companyName, setCompanyName] = useState(prefill.company);
  const [contactName, setContactName] = useState(prefill.contact);
  const [email, setEmail] = useState(prefill.email);
  const [monthlyCois, setMonthlyCois] = useState("100–500 COIs / mo");
  const [tmsSystem, setTmsSystem] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quoteId, setQuoteId] = useState<number | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setQuoteId(null);
    if (!companyName.trim() || !contactName.trim() || !email.trim()) {
      setError("Add your company name, your name and your work email.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/v1/quotes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_name: companyName.trim(),
          contact_name: contactName.trim(),
          email: email.trim().toLowerCase(),
          estimated_monthly_cois: monthlyCois,
          tms_system: tmsSystem.trim() || null,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.detail || "We could not save your request. Please try again.");
        return;
      }
      setQuoteId(data.quote_id ?? 1);
    } catch {
      setError("We could not reach CredenClear. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  const label = "mb-1 block text-sm font-medium";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quote-h"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-line bg-surface p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-1 flex items-start justify-between gap-4">
          <h2 id="quote-h" className="font-display text-xl font-semibold">
            Request a quote
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-8 w-8 cursor-pointer place-items-center rounded-md text-muted hover:bg-sunken hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-5 text-sm text-muted">
          Tell us how many certificates you handle and which systems you use. We will reply with
          pricing and a plan for connecting to your TMS.
        </p>

        {quoteId !== null ? (
          <div className="flex items-start gap-3 rounded-lg border border-pass/30 bg-pass-soft p-4 text-sm text-pass">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p>
              <strong>Request #{quoteId} received.</strong> We will email you at {email} soon.
            </p>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <div>
              <label htmlFor="q-company" className={label}>Company name</label>
              <input id="q-company" required autoFocus value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Northstar Freight Lines" className={inputCls} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="q-name" className={label}>Your name</label>
                <input id="q-name" required value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Alex Rivera" className={inputCls} />
              </div>
              <div>
                <label htmlFor="q-email" className={label}>Work email</label>
                <input id="q-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="alex@company.com" className={inputCls} />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="q-vol" className={label}>Certificates per month</label>
                <select id="q-vol" value={monthlyCois} onChange={(e) => setMonthlyCois(e.target.value)} className={inputCls}>
                  <option>Under 100 COIs / mo</option>
                  <option>100–500 COIs / mo</option>
                  <option>500–2,500 COIs / mo</option>
                  <option>2,500+ COIs / mo</option>
                </select>
              </div>
              <div>
                <label htmlFor="q-tms" className={label}>TMS or onboarding system</label>
                <input id="q-tms" value={tmsSystem} onChange={(e) => setTmsSystem(e.target.value)} placeholder="McLeod, Tai, Highway…" className={inputCls} />
              </div>
            </div>
            <div>
              <label htmlFor="q-notes" className={label}>Your insurance requirements</label>
              <textarea id="q-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Minimum limits, certificate holder wording, Canadian NSC…" className={inputCls} />
            </div>
            {error && (
              <p role="alert" className="text-sm font-medium text-fail">{error}</p>
            )}
            <button type="submit" disabled={loading} className={`${btnPrimary} w-full`}>
              <Send className="h-4 w-4" aria-hidden="true" />
              {loading ? "Sending…" : "Send request"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
