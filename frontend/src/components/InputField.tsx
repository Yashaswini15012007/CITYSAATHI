import { useId, type InputHTMLAttributes, type ReactNode } from "react";

interface InputFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  helperText?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightElement?: ReactNode;
}

export function InputField({
  label,
  helperText,
  error,
  leftIcon,
  rightElement,
  id,
  className = "",
  ...props
}: InputFieldProps) {
  const generatedId = useId();
  const inputId = id || generatedId;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={inputId}
        className="block text-sm font-medium text-navy-800"
      >
        {label}
      </label>
      <div className="relative flex items-center">
        {leftIcon && (
          <span className="pointer-events-none absolute left-3.5 text-slate-400">
            {leftIcon}
          </span>
        )}
        <input
          id={inputId}
          aria-invalid={Boolean(error)}
          className={`min-h-[44px] w-full rounded-xl border bg-white py-2.5 text-sm text-navy-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 ${
            leftIcon ? "pl-10" : "pl-3.5"
          } ${rightElement ? "pr-11" : "pr-3.5"} ${
            error
              ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500/20"
              : "border-slate-200 focus:border-accent-600 focus:ring-accent-600/20"
          } ${className}`}
          {...props}
        />
        {rightElement && (
          <div className="absolute right-2.5 flex items-center">{rightElement}</div>
        )}
      </div>
      {error ? (
        <p className="text-xs font-medium text-rose-600">{error}</p>
      ) : (
        helperText && <p className="text-xs text-slate-500">{helperText}</p>
      )}
    </div>
  );
}
