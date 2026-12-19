import { Loader2 } from 'lucide-react';

const VARIANT_CLASSES = {
  primary:
    'bg-primary text-primary-foreground hover:opacity-85 disabled:bg-muted disabled:text-muted-foreground',
  secondary:
    'bg-secondary text-secondary-foreground border border-border hover:bg-surface-raised disabled:bg-muted disabled:text-muted-foreground',
  ghost:
    'border border-border text-foreground hover:bg-surface-raised disabled:text-muted-foreground disabled:opacity-50',
  destructive:
    'bg-error text-error-foreground hover:opacity-85 disabled:bg-muted disabled:text-muted-foreground',
};

const SIZE_CLASSES = {
  sm: 'px-3 py-1.5 text-sm',
  default: 'px-4 py-2 text-sm',
  lg: 'px-6 py-3 text-sm',
  icon: 'h-10 w-10 p-0',
};

export function Button({
  type = 'button',
  variant = 'primary',
  size = 'default',
  loading = false,
  disabled = false,
  className = '',
  children,
  ...props
}) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={[
        'inline-flex items-center justify-center gap-2 rounded-md font-medium',
        'transition-[opacity,background-color,transform] duration-150',
        'active:scale-[0.98] disabled:pointer-events-none disabled:active:scale-100',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
        SIZE_CLASSES[size] || SIZE_CLASSES.default,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : children}
    </button>
  );
}
