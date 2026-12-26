export function MarksmithLogo({
  className = 'w-7 h-7',
  variant = 'color',
}: {
  className?: string;
  variant?: 'color' | 'mono';
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
    >
      <path
        d="M32 6L15 30L21.5 47H29.2V23C29.2 21.8 30 21 31.2 21H32.8C34 21 34.8 21.8 34.8 23V47H42.5L49 30L32 6Z"
        fill="#242522"
      />
      <rect x="20" y="50.5" width="24" height="5.5" rx="1" fill="#242522" />
      <path
        d="M24 35.5L31.5 43L51 22"
        stroke="#F6F3EC"
        strokeWidth="7.5"
        strokeLinecap="square"
      />
      <path
        d="M25 35.5L31.5 42L50 22.5"
        stroke={variant === 'mono' ? '#242522' : '#BE554D'}
        strokeWidth="4"
        strokeLinecap="square"
      />
    </svg>
  );
}
