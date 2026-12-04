/** IKR mark: orange/amber diamond with a white four-point star. */
export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <path d="M50 4 96 50H4Z" fill="#E8642A" />
      <path d="M4 50H96L50 96Z" fill="#F29C38" />
      <path d="M50 27Q54 46 73 50Q54 54 50 73Q46 54 27 50Q46 46 50 27Z" fill="#fff" />
    </svg>
  );
}
