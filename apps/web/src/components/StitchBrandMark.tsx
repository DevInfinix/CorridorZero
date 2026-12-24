export function StitchBrandMark({
  className = "w-6 h-4",
}: {
  className?: string;
}) {
  return (
    <svg
      className={`${className} text-alabaster shrink-0`}
      viewBox="0 0 32 22"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M5 19L11 3"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M11 19L17 3"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M24 4.5C27.5 4.5 29.5 7.2 29.5 11C29.5 14.8 27.5 17.5 24 17.5C20.5 17.5 18.5 14.8 18.5 11C18.5 8.8 19.3 6.9 20.6 5.7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
