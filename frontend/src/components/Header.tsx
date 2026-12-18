import { Sun, Moon } from "lucide-react";
import { Logo } from "./Logo";
import { btnPrimary, type ThemeMode, type View } from "../ui";

interface HeaderProps {
  view: View;
  onNavigate: (v: View) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onQuote: () => void;
}

const NAV: { id: View; label: string }[] = [
  { id: "home", label: "Product" },
  { id: "workbench", label: "Workbench" },
  { id: "rules", label: "Rules" },
  { id: "samples", label: "Samples" },
];

export function Header({ view, onNavigate, theme, onToggleTheme, onQuote }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => onNavigate("home")}
          className="flex cursor-pointer items-center gap-2.5"
          aria-label="CredenClear home"
        >
          <Logo size={30} />
          <span className="font-display text-xl font-semibold tracking-tight">
            Creden<span className="text-accent-ink">Clear</span>
          </span>
        </button>

        <nav aria-label="Main" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:mx-0 sm:w-auto">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={view === item.id ? "page" : undefined}
              className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                view === item.id
                  ? "bg-accent-soft text-accent-ink"
                  : "text-muted hover:bg-sunken hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="grid h-9 w-9 cursor-pointer place-items-center rounded-md border border-line text-muted transition-colors hover:bg-sunken hover:text-ink"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button type="button" onClick={onQuote} className={btnPrimary}>
            Request a quote
          </button>
        </div>
      </div>
    </header>
  );
}
