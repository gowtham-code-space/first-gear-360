import { AlertTriangle } from 'lucide-react';
import { Button } from '../ui/Button.jsx';

export function ErrorState({
  title = 'Unable to load data',
  description = 'Check that the backend server is running and try again.',
  requestId,
  onRetry,
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-md border border-error/40 bg-error/10 p-5"
    >
      <div className="flex items-center gap-2 text-error">
        <AlertTriangle className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
      </div>
      <p className="text-sm text-muted-foreground">{description}</p>
      {requestId ? (
        <p className="font-mono text-xs text-muted-foreground">request-id: {requestId}</p>
      ) : null}
      {onRetry ? (
        <Button variant="ghost" size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}
