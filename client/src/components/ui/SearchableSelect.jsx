import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search } from 'lucide-react';

export const SEARCH_THRESHOLD = 10;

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
  searchableThreshold = SEARCH_THRESHOLD,
  allowLearnerId = false,
}) {
  const generatedId = useId();
  const controlId = id || generatedId;
  const dialogRef = useRef(null);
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
    const matches = normalizedOptions.filter((opt) =>
      String(opt.label).toLowerCase().includes(term),
    );
    if (allowLearnerId && /^[1-9][0-9]{0,18}$/.test(term) &&
        !normalizedOptions.some((opt) => opt.value === term)) {
      matches.push({ value: term, label: 'Use learner ID ' + term });
    }
    return matches;
  }, [normalizedOptions, query, allowLearnerId]);

  useEffect(() => {
    if (!open || !isSearchable) return;
    const dialog = dialogRef.current;
    dialog.showModal();
    searchInputRef.current.focus();
    return () => dialog.close();
  }, [open, isSearchable]);

  function dismiss() {
    dialogRef.current?.close();
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  }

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

  function handleKeys(event) {
    if (!open) return;
    const { key, target } = event;
    if (key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
      return;
    }
    if (target === searchInputRef.current && key === 'Enter') {
      event.preventDefault();
      const match = filteredOptions.find((option) => !option.disabled);
      if (match) handleSelect(match.value);
      return;
    }
    if (key !== 'ArrowDown' && key !== 'ArrowUp') return;
    event.preventDefault();
    const options = [...dialogRef.current.querySelectorAll('[role="option"]:enabled')];
    const index = options.indexOf(target);
    if (key === 'ArrowUp') {
      (options[index - 1] || searchInputRef.current).focus();
    } else {
      options[index + 1]?.focus();
    }
  }

  function handleSelect(nextValue) {
    dismiss();
    onChange?.(nextValue);
  }

  return (
    <div className="searchable relative w-full">
      {required ? (
        <input
          tabIndex={-1}
          aria-hidden="true"
          disabled={disabled}
          onInvalid={() => triggerRef.current?.focus()}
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
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? controlId + '-picker' : undefined}
        onClick={() => setOpen(true)}
        className={`w-full justify-between text-left ${className}`.trim()}
      >
        <span className="truncate">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown size={16} className="shrink-0 text-muted-foreground" />
      </button>

      {open && createPortal(
        <dialog
          ref={dialogRef}
          id={controlId + '-picker'}
          className="option-picker"
          aria-label={ariaLabel || placeholder}
          onKeyDown={handleKeys}
          onCancel={(event) => {
            event.preventDefault();
            event.stopPropagation();
            dismiss();
          }}
          onClick={(event) => {
            event.stopPropagation();
            if (event.target === event.currentTarget) {
              const rect = event.currentTarget.getBoundingClientRect();
              if (event.clientX < rect.left || event.clientX > rect.right ||
                  event.clientY < rect.top || event.clientY > rect.bottom) dismiss();
            }
          }}
        >
          <div className="row">
            <h2>{ariaLabel || placeholder}</h2>
            <button type="button" onClick={dismiss}>Close</button>
          </div>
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
              aria-controls={controlId + '-options'}
              className="w-full rounded-md border border-border bg-input py-1.5 pl-8 pr-2.5 text-sm text-foreground"
            />
          </div>

          <div
            role="listbox"
            id={controlId + '-options'}
            aria-label={ariaLabel || 'Options'}
            className="max-h-56 overflow-y-auto"
          >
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
                  >
                    {opt.label}
                  </button>
                );
              })
            )}
          </div>
        </dialog>,
        document.body,
      )}
    </div>
  );
}
