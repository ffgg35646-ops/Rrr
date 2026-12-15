type SystemLogoProps = {
  className?: string;
};

export default function SystemLogo({ className }: SystemLogoProps) {
  return (
    <svg
      className={["system-logo-svg", className].filter(Boolean).join(" ")}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M33 10.5H21.5C17.36 10.5 14 13.86 14 18s3.36 7.5 7.5 7.5h5C30.64 25.5 34 28.86 34 33s-3.36 7.5-7.5 7.5H14"
        stroke="currentColor"
        strokeWidth="5.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 10.5H10.5M37.5 40.5H34"
        stroke="#B9E1FF"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="36.5" cy="12" r="2.2" fill="#B9E1FF" />
    </svg>
  );
}
