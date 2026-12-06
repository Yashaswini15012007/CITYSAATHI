import type { LucideIcon } from "lucide-react";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { StatusBadge, type BadgeTone } from "@/components/StatusBadge";

interface FeatureCardProps {
  title: string;
  subtitle?: string;
  description: string;
  to: string;
  icon: LucideIcon;
  badgeText?: string;
  badgeTone?: BadgeTone;
  accent?: "teal" | "blue" | "saffron";
  statText?: string;
  ctaLabel?: string;
}

export function FeatureCard({
  title,
  subtitle,
  description,
  to,
  icon: Icon,
  badgeText,
  badgeTone = "neutral",
  accent = "teal",
  statText,
  ctaLabel = "Explore",
}: FeatureCardProps) {
  const iconColors =
    accent === "teal"
      ? "bg-accent-50 text-accent-600 ring-1 ring-accent-600/15 group-hover:bg-accent-600 group-hover:text-white"
      : accent === "saffron"
      ? "bg-saffron-50 text-navy-900 ring-1 ring-saffron-400/50 group-hover:bg-saffron-500 group-hover:text-navy-900"
      : "bg-navy-50 text-navy-900 ring-1 ring-navy-900/10 group-hover:bg-navy-900 group-hover:text-white";

  return (
    <Link
      to={to}
      className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-soft transition-all duration-150 hover:-translate-y-0.5 hover:border-accent-600/50 hover:shadow-card"
    >
      <div>
        <div className="mb-3.5 flex items-center justify-between gap-2">
          <div
            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${iconColors}`}
          >
            <Icon className="h-5 w-5" />
          </div>
          {badgeText && <StatusBadge label={badgeText} tone={badgeTone} />}
        </div>
        <h3 className="text-base font-bold tracking-tight text-navy-900">{title}</h3>
        {subtitle && (
          <p className="mt-0.5 text-xs font-semibold text-accent-700">{subtitle}</p>
        )}
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{description}</p>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
        {statText ? (
          <span className="truncate text-[11px] font-medium text-slate-500">
            {statText}
          </span>
        ) : (
          <span />
        )}
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-accent-700 group-hover:text-accent-600">
          {ctaLabel}
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
