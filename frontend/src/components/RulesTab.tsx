import { RulesForm, DEFAULT_RULES, type Rules } from "./RulesForm";
import { btnSecondary, panel } from "../ui";

interface RulesTabProps {
  rules: Rules;
  setRules: (r: Rules) => void;
}

const OUTCOMES = [
  {
    name: "Compliant",
    tone: "text-pass",
    text: "The certificate passed our checks, the general liability limit meets your minimum, and every endorsement you require is present.",
  },
  {
    name: "Needs review",
    tone: "text-warn",
    text: "A limit or endorsement does not meet your rules, or the checks failed, but a general liability limit was found. A person should look at it.",
  },
  {
    name: "Non-compliant",
    tone: "text-fail",
    text: "No general liability limit was found and the checks failed.",
  },
];

export function RulesTab({ rules, setRules }: RulesTabProps) {
  return (
    <div className="space-y-8">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Compliance rules</h1>
        <p className="mt-2 text-muted">
          Set your minimums once. They apply to every certificate you check in the workbench.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,26rem)_1fr]">
        <section className={`${panel} p-6`} aria-labelledby="rules-h">
          <div className="mb-5 flex items-center justify-between gap-3">
            <h2 id="rules-h" className="font-display text-lg font-semibold">Your minimums</h2>
            <button type="button" onClick={() => setRules(DEFAULT_RULES)} className={`${btnSecondary} !px-3 !py-1.5`}>
              Reset
            </button>
          </div>
          <RulesForm rules={rules} setRules={setRules} />
        </section>

        <section aria-labelledby="outcomes-h">
          <h2 id="outcomes-h" className="font-display text-lg font-semibold">How a result is decided</h2>
          <dl className="mt-4 divide-y divide-line border-y border-line">
            {OUTCOMES.map((o) => (
              <div key={o.name} className="grid gap-1 py-4 sm:grid-cols-[9rem_1fr] sm:gap-6">
                <dt className={`font-semibold ${o.tone}`}>{o.name}</dt>
                <dd className="text-sm text-muted">{o.text}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}
