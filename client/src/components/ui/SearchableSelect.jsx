import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';

/**
 * Dropdown that renders a native <select> for <= 10 options and switches to a
 * searchable listbox when there are more than 10 options.
 */
export function SearchableSelect({
  options = [],
  value = '',
  onChange,
  placeholder = 'Select an option',
  disabled = false,
  required = false,
  ariaLabel,
  id,
  className = '',
  searchableThreshold = 10,
}) {
  const generatedId = useId();
  const controlId = id || generatedId;
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const searchInputRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const normalizedOptions = useMemo(
    () =>
      options.map((opt) =>
        typeof opt === 'string' ? { value: opt, label: opt } : opt,
      ),
    [options],
  );

  const isSearchable = normalizedOptions.length > searchableThreshold;

  const selectedOption = normalizedOptions.find((opt) => opt.value === value);

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return normalizedOptions;
    return normalizedOptions.filter((opt) =>
      String(opt.label).toLowerCase().includes(term),
    );
  }, [normalizedOptions, query]);

  useEffect(() => {
    if (!open) return;
    searchInputRef.current?.focus();

    function handlePointerDown(event) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
        setQuery('');
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        setQuery('');
        triggerRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!isSearchable) {
    return (
      <select
        id={controlId}
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        required={required}
        className={className}
        onChange={(e) => onChange?.(e.target.value)}
      >
        {normalizedOptions.map((opt) => (
          <option
            key={opt.value}
            value={opt.value}
            disabled={Boolean(opt.disabled)}
          >
            {opt.label}
          </option>
        ))}
      </select>
    );
  }

  function handleSelect(nextValue) {
    onChange?.(nextValue);
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  }

  return (
    <div ref={containerRef} className="relative w-full">
      {required ? (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
        />
      ) : null}

      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => {
            if (prev) setQuery('');
            return !prev;
          });
        }}
        className={`w-full justify-between text-left ${className}`.trim()}
      >
        <span className="truncate">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown size={16} className="shrink-0 text-muted-foreground" />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label={ariaLabel || 'Options'}
          className="absolute left-0 right-0 z-50 mt-1 rounded-md border border-border bg-surface p-1.5 shadow-xl"
        >
          <div className="relative mb-1.5 flex items-center">
            <Search
              size={14}
              className="pointer-events-none absolute left-2.5 text-muted-foreground"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search…"
              aria-label="Filter options"
              className="w-full rounded-md border border-border bg-input py-1.5 pl-8 pr-2.5 text-sm text-foreground"
              style={{ minHeight: '34px' }}
            />
          </div>

          <div className="max-h-56 overflow-y-auto">
            {filteredOptions.length === 0 ? (
              <div
                role="status"
                className="px-3 py-2 text-sm text-muted-foreground"
              >
                No matching results
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={Boolean(opt.disabled)}
                    onClick={() => {
                      if (!opt.disabled) handleSelect(opt.value);
                    }}
                    className={`w-full justify-start text-left text-sm ${
                      isSelected ? 'selected' : ''
                    }`}
                    style={{
                      border: 'none',
                      minHeight: '34px',
                      padding: '6px 10px',
                      opacity: opt.disabled ? 0.5 : 1,
                      cursor: opt.disabled ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
