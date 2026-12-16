type SystemLogoProps = { className?: string };

export default function SystemLogo({ className }: SystemLogoProps) {
  return (
    <svg
      className={["system-logo-svg", className].filter(Boolean).join(" ")}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="شعار السيستم"
      focusable="false"
    >
      <path d="M24 3.5 42 13.8v20.4L24 44.5 6 34.2V13.8L24 3.5Z" stroke="#E9C66D" strokeWidth="1.8" strokeLinejoin="round" opacity=".95"/>
      <path d="M32.8 13.4H21.1c-4.2 0-7.6 3.1-7.6 7s3.4 7 7.6 7h5.8c4.2 0 7.6 3.1 7.6 7s-3.4 7-7.6 7H15.2" stroke="currentColor" strokeWidth="4.1" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M32.8 13.4h3.1M12.1 34.4h3.1" stroke="#E9C66D" strokeWidth="3" strokeLinecap="round"/>
      <circle cx="36.1" cy="13.4" r="2.2" fill="#E9C66D"/>
      <circle cx="11.9" cy="34.4" r="2.2" fill="#E9C66D"/>
    </svg>
  );
}
