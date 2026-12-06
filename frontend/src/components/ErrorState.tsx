import { AlertTriangle, RefreshCw } from "lucide-react";
import { SecondaryButton } from "@/components/SecondaryButton";

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50/70 p-5 sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-navy-900">{title}</h3>
          <p className="mt-0.5 text-sm text-slate-700">{message}</p>
        </div>
      </div>
      {onRetry && (
        <SecondaryButton
          onClick={onRetry}
          leftIcon={<RefreshCw className="h-4 w-4" />}
        >
          Retry
        </SecondaryButton>
      )}
    </div>
  );
}
