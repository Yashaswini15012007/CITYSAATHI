import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from "lucide-react";
import type { ToastTone } from "@/contexts/contextInstances";
import { useToast } from "@/hooks/useToast";

const toneStyles: Record<
  ToastTone,
  { container: string; icon: typeof Info; iconColor: string }
> = {
  success: {
    container: "border-emerald-200 bg-white",
    icon: CheckCircle2,
    iconColor: "text-emerald-600",
  },
  info: {
    container: "border-brand-200 bg-white",
    icon: Info,
    iconColor: "text-brand-600",
  },
  warning: {
    container: "border-amber-200 bg-white",
    icon: AlertTriangle,
    iconColor: "text-amber-600",
  },
  error: {
    container: "border-rose-200 bg-white",
    icon: AlertCircle,
    iconColor: "text-rose-600",
  },
};

export function ToastNotifications() {
  const { toasts, dismissToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-20 right-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 lg:bottom-6"
    >
      {toasts.map((toast) => {
        const style = toneStyles[toast.tone];
        const Icon = style.icon;
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border p-4 shadow-card ${style.container}`}
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconColor}`} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-navy-900">{toast.title}</p>
              {toast.message && (
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  {toast.message}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-navy-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
