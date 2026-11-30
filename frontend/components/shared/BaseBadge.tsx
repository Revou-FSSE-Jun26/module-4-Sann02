import type { ReactNode } from 'react';

type BadgeColor = 'gray' | 'blue' | 'green' | 'red' | 'amber';

interface BaseBadgeProps {
  color?: BadgeColor;
  children: ReactNode;
  className?: string;
}

const COLOR_CLASSES: Record<BadgeColor, string> = {
  gray: 'bg-paper-2 text-ink-2 ring-rule-2',
  blue: 'bg-info-bg text-info ring-info',
  green: 'bg-success-bg text-success ring-success font-semibold',
  red: 'bg-error-bg text-error ring-error',
  amber: 'bg-warning-bg text-warning ring-warning',
};

function BaseBadge({ color = 'gray', children, className = '' }: BaseBadgeProps) {
  return (
    <span className={`inline-flex items-center rounded-pill px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${COLOR_CLASSES[color]} ${className}`}>
      {children}
    </span>
  );
}

export default BaseBadge;
