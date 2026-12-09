/** An open frame and an upward corner: an identity with room to act. */
export function Logo({ size = 32 }: { size?: number }) {
  return <svg aria-hidden height={size} viewBox="0 0 40 40" width={size} fill="none">
    <path d="M24 7H8v25h25V17" stroke="#F0B90B" strokeWidth="5" />
    <path d="M22 7h11v11M32 8 18 22" stroke="#F0B90B" strokeWidth="5" />
  </svg>
}
