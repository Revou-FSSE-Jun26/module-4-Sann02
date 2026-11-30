import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

function Icon({ children, ...rest }: IconProps) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 256 256"
      fill="none"
      stroke="currentColor"
      strokeWidth="16"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export function BellIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M56 104a72 72 0 0 1 144 0c0 35 7 54 14 65a8 8 0 0 1-7 12H49a8 8 0 0 1-7-12c7-11 14-30 14-65Z" />
      <path d="M96 205a32 32 0 0 0 64 0" />
    </Icon>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="112" cy="112" r="72" />
      <path d="m164 164 52 52" />
    </Icon>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="40" y="56" width="176" height="160" rx="16" />
      <path d="M80 32v48M176 32v48M40 104h176" />
    </Icon>
  );
}

export function MoreHorizontalIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="56" cy="128" r="12" />
      <circle cx="128" cy="128" r="12" />
      <circle cx="200" cy="128" r="12" />
    </Icon>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M128 48v160M48 128h160" />
    </Icon>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m48 132 48 48L208 68" />
    </Icon>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m56 56 144 144M200 56 56 200" />
    </Icon>
  );
}

export function BoardMarkIcon(props: IconProps) {
  return (
    <Icon strokeWidth="0" fill="currentColor" width="26" height="26" {...props}>
      <rect x="28" y="40" width="56" height="176" rx="14" />
      <rect x="100" y="40" width="56" height="116" rx="14" />
      <rect x="172" y="40" width="56" height="78" rx="14" />
    </Icon>
  );
}
