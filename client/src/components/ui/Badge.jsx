import { AlertCircle, CheckCircle2, Clock, CircleDot, Minus } from 'lucide-react';

const STATUS_MAP = {
  running: {
    classes: 'bg-primary/15 border-primary/30 text-foreground',
    icon: CircleDot,
    iconClass: 'text-primary',
  },
  queued: {
    classes: 'bg-warning/15 border-warning/30 text-warning',
    icon: Clock,
    iconClass: 'text-warning',
  },
  completed: {
    classes: 'bg-success/15 border-success/30 text-success',
    icon: CheckCircle2,
    iconClass: 'text-success',
  },
  failed: {
    classes: 'bg-error/15 border-error/30 text-error',
    icon: AlertCircle,
    iconClass: 'text-error',
  },
  neutral: {
    classes: 'bg-muted border-border text-muted-foreground',
    icon: Minus,
    iconClass: 'text-muted-foreground',
  },
};

export function StatusBadge({ status = 'neutral', label, className = '' }) {
  const config = STATUS_MAP[status] || STATUS_MAP.neutral;
  const Icon = config.icon;

  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium',
        config.classes,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <Icon className={`h-3.5 w-3.5 ${config.iconClass}`} strokeWidth={1.8} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
