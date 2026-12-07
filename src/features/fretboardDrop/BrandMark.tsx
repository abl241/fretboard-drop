/** Guitar-pick mark used for the app identity. */
export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <path
        d="M12 22.5c-1.1 0-2.1-.9-3.4-2.7C6.3 16.6 3 11.2 3 7.4 3 3.9 7.1 1.5 12 1.5s9 2.4 9 5.9c0 3.8-3.3 9.2-5.6 12.4-1.3 1.8-2.3 2.7-3.4 2.7Z"
        fill="#3d6df2"
      />
    </svg>
  );
}
