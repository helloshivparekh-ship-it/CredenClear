import { Loader2 } from "lucide-react";

interface LoadingOverlayProps {
  isLoading: boolean;
  title: string;
  subtitle: string;
}

export function LoadingOverlay({ isLoading, title, subtitle }: LoadingOverlayProps) {
  if (!isLoading) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 grid place-items-center bg-ink/60 p-4 backdrop-blur-sm"
    >
      <div className="flex max-w-sm flex-col items-center gap-3 rounded-xl border border-line bg-surface p-8 text-center shadow-2xl">
        <Loader2 className="h-8 w-8 animate-spin text-accent-ink" aria-hidden="true" />
        <h3 className="font-display text-lg font-semibold">{title}</h3>
        <p className="text-sm text-muted">{subtitle}</p>
      </div>
    </div>
  );
}
