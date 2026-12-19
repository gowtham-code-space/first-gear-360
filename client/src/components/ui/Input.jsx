import { forwardRef, useId } from 'react';

export const Input = forwardRef(function Input(
  { label, error, hint, id, className = '', ...props },
  ref
) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  return (
    <div className="w-full">
      {label ? (
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-foreground">
          {label}
        </label>
      ) : null}

      <input
        ref={ref}
        id={inputId}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : hint ? hintId : undefined}
        className={[
          'w-full rounded-md border bg-input px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground',
          'transition-colors duration-150',
          'focus:outline-none focus:border-2 focus:border-primary',
          error ? 'border-error' : 'border-border',
          'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      />

      {error ? (
        <p id={errorId} className="mt-1 text-xs text-error">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="mt-1 text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
