import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

interface PrimaryButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  variant?: "teal" | "blue" | "danger";
}

const variantClasses: Record<NonNullable<PrimaryButtonProps["variant"]>, string> = {
  teal: "bg-accent-600 text-white hover:bg-accent-700 focus-visible:ring-accent-600",
  blue: "bg-navy-900 text-white hover:bg-navy-700 focus-visible:ring-navy-900",
  danger: "bg-rose-600 text-white hover:bg-rose-700 focus-visible:ring-rose-600",
};

export function PrimaryButton({
  children,
  loading = false,
  fullWidth = false,
  leftIcon,
  rightIcon,
  variant = "teal",
  disabled,
  className = "",
  type = "button",
  ...props
}: PrimaryButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-soft transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
        variantClasses[variant]
      } ${fullWidth ? "w-full" : ""} ${className}`}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : leftIcon}
      <span>{children}</span>
      {!loading && rightIcon}
    </button>
  );
}
