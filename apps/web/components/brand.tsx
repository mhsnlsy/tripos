/** TripOS mark: a route from where you saw it to where it is. */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="logo-mark">
      <rect width="24" height="24" rx="6.5" fill="var(--ink)" />
      <path d="M7 17.2c0-3.6 3.2-3.4 5-5.2s1.4-4.1 4.9-4.6" fill="none" stroke="var(--onInk)" strokeWidth="1.9" strokeLinecap="round" strokeDasharray="0.1 3.4" />
      <circle cx="7" cy="17.2" r="1.9" fill="var(--onInk)" />
      <circle cx="17.2" cy="7.1" r="2.6" fill="var(--accent)" />
    </svg>
  );
}
export function Logo() {
  return <><Mark /><span>TripOS</span></>;
}
