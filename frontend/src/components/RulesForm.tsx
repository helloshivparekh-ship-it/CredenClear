import { inputCls } from "../ui";

export type Rules = {
  glLimit: string;
  addlInsr: boolean;
  subrWvd: boolean;
  workersComp: boolean;
};

export const DEFAULT_RULES: Rules = {
  glLimit: "1000000",
  addlInsr: true,
  subrWvd: false,
  workersComp: false,
};

interface RulesFormProps {
  rules: Rules;
  setRules: (r: Rules) => void;
}

export function RulesForm({ rules, setRules }: RulesFormProps) {
  const check = (key: "addlInsr" | "subrWvd" | "workersComp", label: string) => (
    <label className="flex cursor-pointer items-center gap-3 text-sm">
      <input
        type="checkbox"
        checked={rules[key]}
        onChange={(e) => setRules({ ...rules, [key]: e.target.checked })}
        className="h-4 w-4 accent-[var(--accent)]"
      />
      {label}
    </label>
  );

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="gl-min" className="mb-1.5 block text-sm font-medium">
          Minimum general liability, each occurrence
        </label>
        <select
          id="gl-min"
          value={rules.glLimit}
          onChange={(e) => setRules({ ...rules, glLimit: e.target.value })}
          className={inputCls}
        >
          <option value="500000">$500,000</option>
          <option value="1000000">$1,000,000 (standard)</option>
          <option value="2000000">$2,000,000</option>
          <option value="5000000">$5,000,000</option>
        </select>
      </div>
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-medium">Require on the certificate</legend>
        {check("addlInsr", "Additional insured (ADDL INSR)")}
        {check("subrWvd", "Subrogation waived (SUBR WVD)")}
        {check("workersComp", "Workers\u2019 compensation")}
      </fieldset>
    </div>
  );
}
