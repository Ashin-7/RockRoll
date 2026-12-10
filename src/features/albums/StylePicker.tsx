import { useEffect, useId, useRef, useState } from 'react';

interface StylePickerProps {
  styles: string[];
  value: string;
  onChange: (style: string) => void;
}

export function StylePicker({ styles, value, onChange }: StylePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (styles.length === 0) return null;

  const trimmed = query.trim().toLowerCase();
  const filtered = trimmed ? styles.filter(item => item.toLowerCase().includes(trimmed)) : styles;
  const showSearch = styles.length > 8;
  const multiColumn = styles.length > 10;

  function choose(next: string) {
    onChange(next);
    setOpen(false);
    setQuery('');
  }

  return (
    <div className="style-picker" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={value ? 'style-picker__trigger is-active' : 'style-picker__trigger'}
        aria-label="曲风筛选"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(current => !current)}
      >
        <span className="style-picker__label">曲风</span>
        <span className="style-picker__divider" aria-hidden="true" />
        <span className="style-picker__value">{value || '全部'}</span>
        {!value && <span className="style-picker__count">{styles.length}</span>}
        <svg className={open ? 'style-picker__chevron is-open' : 'style-picker__chevron'}
          viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M4.2 6.2 8 10l3.8-3.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {value && (
        <button
          type="button"
          className="style-picker__clear"
          aria-label="清除曲风筛选"
          onClick={() => choose('')}
        >
          清除 ×
        </button>
      )}

      {open && (
        <div className="style-picker__panel" id={panelId}>
          {showSearch && (
            <div className="style-picker__search">
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="m10.6 10.6 3 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <input
                ref={searchRef}
                type="search"
                aria-label="搜索曲风"
                placeholder="搜索曲风…"
                value={query}
                onChange={event => setQuery(event.target.value)}
              />
              <span className="style-picker__meta">{filtered.length}/{styles.length}</span>
            </div>
          )}

          <div
            className={multiColumn ? 'style-picker__list is-grid' : 'style-picker__list'}
            role="listbox"
            aria-label="曲风选项"
          >
            {!trimmed && (
              <button
                type="button"
                role="option"
                aria-selected={value === ''}
                className={value === '' ? 'style-picker__option style-picker__option--all is-selected' : 'style-picker__option style-picker__option--all'}
                onClick={() => choose('')}
              >
                <span>全部曲风</span>
                {value === '' && <span className="style-picker__check" aria-hidden="true">✓</span>}
              </button>
            )}
            {filtered.map(genre => {
              const selected = value === genre;
              return (
                <button
                  key={genre}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  title={genre}
                  className={selected ? 'style-picker__option is-selected' : 'style-picker__option'}
                  onClick={() => choose(genre)}
                >
                  <span>{genre}</span>
                  {selected && <span className="style-picker__check" aria-hidden="true">✓</span>}
                </button>
              );
            })}
            {filtered.length === 0 && <p className="style-picker__empty">没有匹配的曲风</p>}
          </div>
        </div>
      )}
    </div>
  );
}
