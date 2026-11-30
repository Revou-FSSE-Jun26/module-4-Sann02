import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'destructive';
type ButtonSize = 'md' | 'sm';

interface BaseButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'btn--ink',
  secondary: 'btn--card',
  destructive: 'btn--danger bg-red-600 hover:bg-red-700',
};

/** Class list shared with links that must look like a button. */
export function buttonClasses(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', className = ''): string {
  return `btn ${size === 'sm' ? 'btn--sm ' : ''}${VARIANT_CLASSES[variant]} ${className}`.trim();
}

function BaseButton({ variant = 'primary', size = 'md', isLoading = false, className = '', disabled, children, type = 'button', ...rest }: BaseButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={buttonClasses(variant, size, className)}
      {...rest}
    >
      {isLoading ? 'Please wait…' : children}
    </button>
  );
}

export default BaseButton;
