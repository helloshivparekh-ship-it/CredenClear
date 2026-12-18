import { ArrowUpRight } from "lucide-react";

export const GROUP_URL = "https://rianslegacy.com";
export const GROUP_EMAIL = "info@rianslegacy.com";

/** Slim bar above the header that ties CredenClear to its holding company. */
export function GroupStrip() {
  return (
    <div className="brand-dark border-b border-line/60 bg-sunken">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-1.5 text-xs text-muted sm:px-6">
        <span>
          A <strong className="font-semibold text-ink">Rianslegacy</strong> company
        </span>
        <a
          href={GROUP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-accent-ink hover:underline"
        >
          rianslegacy.com <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
