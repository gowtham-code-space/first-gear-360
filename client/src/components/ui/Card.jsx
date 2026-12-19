export function Card({ className = '', children }) {
  return (
    <div
      className={[
        'overflow-hidden rounded-xl border border-border bg-surface',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </div>
  );
}

export function CardHeader({ title, description, actions, className = '' }) {
  return (
    <div
      className={[
        'flex flex-wrap items-center justify-between gap-4 border-b border-border px-6 py-4',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div>
        {title ? <h2 className="font-headings text-lg font-bold text-foreground">{title}</h2> : null}
        {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function CardBody({ className = '', children }) {
  return <div className={['p-6', className].filter(Boolean).join(' ')}>{children}</div>;
}
