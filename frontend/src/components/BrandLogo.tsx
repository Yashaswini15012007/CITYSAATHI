interface BrandMarkProps {
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandMarkProps["size"]>, string> = {
  sm: "h-8 w-8",
  md: "h-9 w-9",
  lg: "h-12 w-12",
  xl: "h-14 w-14",
};

export function BrandMark({ size = "md", className = "" }: BrandMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      fill="none"
      role="img"
      aria-label="CitySaathi Emblem"
      className={`${SIZE_CLASSES[size]} shrink-0 ${className}`}
    >
      <rect x="16" y="16" width="480" height="480" rx="116" fill="#12304A" />
      <rect x="24" y="24" width="464" height="464" rx="108" stroke="#1E476B" strokeWidth="4" />
      <path
        d="M256 74C174.26 74 108 140.26 108 222C108 308.5 204.6 398.4 242.8 430.5C250.4 436.9 261.6 436.9 269.2 430.5C307.4 398.4 404 308.5 404 222C404 140.26 337.74 74 256 74Z"
        fill="#0F766E"
        stroke="#DDF3EF"
        strokeWidth="14"
        strokeLinejoin="round"
      />
      <circle cx="256" cy="218" r="96" fill="#12304A" />
      <path
        d="M210 302C210 264 294 258 294 220C294 196 276 184 258 176"
        stroke="#DDF3EF"
        strokeWidth="28"
        strokeLinecap="round"
      />
      <path
        d="M210 302C210 264 294 258 294 220C294 196 276 184 258 176"
        stroke="#FFFFFF"
        strokeWidth="12"
        strokeLinecap="round"
      />
      <path
        d="M256 130L294 194L256 178L218 194L256 130Z"
        fill="#F4A340"
        stroke="#FFFFFF"
        strokeWidth="6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  subtitle?: string;
}

export function BrandLogo({ size = "md", subtitle }: BrandLogoProps) {
  const titleClass =
    size === "lg"
      ? "text-xl font-bold tracking-tight text-navy-900"
      : "text-base font-bold tracking-tight text-navy-900";

  return (
    <div className="flex items-center gap-2.5">
      <BrandMark size={size === "lg" ? "lg" : size === "sm" ? "sm" : "md"} />
      <div className="leading-tight">
        <span className={`block ${titleClass}`}>CitySaathi</span>
        {subtitle && (
          <span className="block text-[11px] font-medium text-slate-500">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
