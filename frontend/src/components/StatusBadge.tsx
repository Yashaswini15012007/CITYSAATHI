export type BadgeTone = "success" | "warning" | "error" | "info" | "neutral";

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  withDot?: boolean;
}

const toneClasses: Record<BadgeTone, string> = {
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-saffron-50 text-navy-900 border-saffron-400/70",
  error: "bg-rose-50 text-rose-700 border-rose-200",
  info: "bg-accent-50 text-accent-700 border-accent-100",
  neutral: "bg-slate-100 text-navy-800 border-slate-200",
};

const dotClasses: Record<BadgeTone, string> = {
  success: "bg-emerald-600",
  warning: "bg-saffron-500",
  error: "bg-rose-600",
  info: "bg-accent-600",
  neutral: "bg-slate-500",
};

export function StatusBadge({
  label,
  tone = "neutral",
  withDot = false,
}: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${toneClasses[tone]}`}
    >
      {withDot && (
        <span className={`h-1.5 w-1.5 rounded-full ${dotClasses[tone]}`} />
      )}
      {label}
    </span>
  );
}
