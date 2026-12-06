import { Loader2 } from "lucide-react";

interface LoadingIndicatorProps {
  label?: string;
  inline?: boolean;
}

export function LoadingIndicator({
  label = "Loading...",
  inline = false,
}: LoadingIndicatorProps) {
  if (inline) {
    return (
      <span className="inline-flex items-center gap-2 text-sm text-navy-700">
        <Loader2 className="h-4 w-4 animate-spin text-accent-600" />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center shadow-soft">
      <Loader2 className="h-7 w-7 animate-spin text-accent-600" />
      <p className="text-sm font-medium text-navy-700">{label}</p>
    </div>
  );
}
