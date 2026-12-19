import { Fragment } from 'react';
import { ChevronRight } from 'lucide-react';

/**
 * Reusable accessible breadcrumb trail for authenticated school modules and modals.
 * Each item has `{ label, onClick? }`. Items without `onClick` (or the last item)
 * render as non-clickable text with `aria-current="page"` on the active item.
 */
export function Breadcrumbs({ items = [] }) {
  if (items.length < 2) return null;

  return (
    <nav aria-label="Breadcrumb" className="breadcrumbs">
      <ol>
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          const clickable = !isLast && typeof item.onClick === 'function';

          return (
            <Fragment key={`${item.label}-${index}`}>
              {index > 0 && (
                <li aria-hidden="true" className="separator">
                  <ChevronRight size={14} strokeWidth={1.75} />
                </li>
              )}
              <li>
                {clickable ? (
                  <button type="button" onClick={item.onClick}>
                    {item.label}
                  </button>
                ) : (
                  <span
                    aria-current={isLast ? 'page' : undefined}
                    className={isLast ? 'current' : undefined}
                  >
                    {item.label}
                  </span>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
