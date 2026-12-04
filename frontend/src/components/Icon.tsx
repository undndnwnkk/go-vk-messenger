import type { ReactNode } from "react";

const icons = {
  compose: (
    <>
      <path d="M11 4H7a3 3 0 00-3 3v10a3 3 0 003 3h10a3 3 0 003-3v-4" />
      <path d="M17.2 3.8a1.9 1.9 0 012.7 2.7L12 14.4 8.5 15.5l1.1-3.5 7.6-8.2z" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 019.5 4 8.5 8.5 0 1020 14.5z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" />
    </>
  ),
  signOut: (
    <>
      <path d="M10 5H6.5A2.5 2.5 0 004 7.5v9A2.5 2.5 0 006.5 19H10" />
      <path d="M15 8l4 4-4 4M19 12H9.5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  group: (
    <>
      <circle cx="9" cy="9" r="3.3" />
      <path d="M3 19.5c.6-3 3-4.8 6-4.8s5.4 1.8 6 4.8" />
      <circle cx="17" cy="9.5" r="2.6" />
      <path d="M16.5 14.8c2.4.2 4.1 1.7 4.5 4" />
    </>
  ),
  back: <path d="M14.5 6L8.5 12l6 6" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
      <path d="M4 4l16 16" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.8v5" />
      <path d="M12 16.2h.01" strokeWidth={2.4} />
    </>
  ),
  retry: (
    <>
      <path d="M20 11a8 8 0 10-2.3 5.7" />
      <path d="M20 5v6h-6" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16.5V11a6 6 0 0112 0v5.5l1.5 2h-15l1.5-2z" />
      <path d="M10 21h4" />
    </>
  ),
  muted: (
    <>
      <path d="M6 16.5V11a6 6 0 0112 0v5.5l1.5 2h-15l1.5-2z" />
      <path d="M10 21h4" />
      <path d="M4 4l16 16" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  send: (
    <>
      <path d="M12 19V6" />
      <path d="M6.5 11.5L12 6l5.5 5.5" />
    </>
  ),
  reply: (
    <>
      <path d="M9.5 6L4 11.5 9.5 17" />
      <path d="M4.5 11.5H14a6 6 0 016 6v1" />
    </>
  ),
  trash: (
    <>
      <path d="M5 7h14" />
      <path d="M10 7V5h4v2" />
      <path d="M7 7l.8 11.2A2 2 0 009.8 20h4.4a2 2 0 002-1.8L17 7" />
      <path d="M10.5 11v5M13.5 11v5" />
    </>
  ),
  spinner: <path d="M12 3.5a8.5 8.5 0 108.5 8.5" />,
  edit: (
    <>
      <path d="M4 20l1.1-4.3L16.4 4.4a2.1 2.1 0 013 0l.2.2a2.1 2.1 0 010 3L8.3 18.9 4 20z" />
      <path d="M14.2 6.6l3.2 3.2" />
    </>
  ),
  react: (
    <>
      <circle cx="11" cy="13" r="8" />
      <path d="M7.6 15.2c.9 1 2 1.6 3.4 1.6s2.5-.6 3.4-1.6" />
      <path d="M8.4 11h.01M13.6 11h.01" strokeWidth={2.6} />
      <path d="M19 2.5v5M16.5 5h5" />
    </>
  ),
  smile: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.4 14.3c.9 1.1 2 1.7 3.6 1.7s2.7-.6 3.6-1.7" />
      <path d="M9.2 9.8h.01M14.8 9.8h.01" strokeWidth={2.6} />
    </>
  ),
  checks: (
    <>
      <path d="M2.5 12.5l4.5 4.5L16.5 7.5" />
      <path d="M11.5 16.5l.5.5 9.5-9.5" />
    </>
  ),
  chevronUp: <path d="M6 14.5l6-6 6 6" />,
  chevronDown: <path d="M6 9.5l6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  leave: (
    <>
      <path d="M10 5H6.5A2.5 2.5 0 004 7.5v9A2.5 2.5 0 006.5 19H10" />
      <path d="M15 8l4 4-4 4M19 12H9.5" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof icons;

interface IconProps {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

export function Icon({ name, size = 20, strokeWidth = 1.7, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={["block flex-none", className].filter(Boolean).join(" ")}
    >
      {icons[name]}
    </svg>
  );
}
