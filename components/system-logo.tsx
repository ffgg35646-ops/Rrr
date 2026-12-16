type SystemLogoProps = { className?: string };

export default function SystemLogo({ className }: SystemLogoProps) {
  return (
    <svg
      className={["system-logo-svg", className].filter(Boolean).join(" ")}
      viewBox="0 0 128 128"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="شعار السيستم"
      focusable="false"
    >
      <defs>
        <linearGradient id="system-logo-navy" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1B3553" />
          <stop offset="1" stopColor="#091827" />
        </linearGradient>
        <linearGradient id="system-logo-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F5D98E" />
          <stop offset="1" stopColor="#C49436" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="30" fill="url(#system-logo-navy)" />
      <path d="M64 8 112 35.5v57L64 120 16 92.5v-57L64 8Z" stroke="url(#system-logo-gold)" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M88 37H57.5C46.7 37 38 45 38 55s8.7 18 19.5 18h13C81.3 73 90 81 90 91s-8.7 18-19.5 18H40" stroke="#F8FAFC" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M88 37h9M31 109h9" stroke="url(#system-logo-gold)" strokeWidth="6" strokeLinecap="round" />
      <circle cx="97" cy="37" r="5" fill="#E9C66D" />
      <circle cx="31" cy="109" r="5" fill="#E9C66D" />
    </svg>
  );
}
