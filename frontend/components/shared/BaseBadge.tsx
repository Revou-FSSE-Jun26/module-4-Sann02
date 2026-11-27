import type { ReactNode } from 'react';

type BadgeColor = 'gray' | 'blue' | 'green' | 'red' | 'amber';

interface BaseBadgeProps {
  color?: BadgeColor;
  children: ReactNode;
  className?: string;
}

const COLOR_CLASSES: Record<BadgeColor, string> = {
  gray: 'bg-slate-100 text-slate-700',
  blue: 'bg-blue-100 text-blue-800',
  green: 'bg-green-100 text-green-800',
  red: 'bg-red-100 text-red-800',
  amber: 'bg-amber-100 text-amber-800',
};

function BaseBadge({ color = 'gray', children, className = '' }: BaseBadgeProps) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${COLOR_CLASSES[color]} ${className}`}>
      {children}
    </span>
  );
}

export default BaseBadge;
