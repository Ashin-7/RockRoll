import { useEffect, useMemo, useRef, useState } from 'react';

export type TagCountEntry = readonly [tag: string, count: number];

interface NotesTagFilterProps {
  tags: TagCountEntry[];
  totalNotes: number;
  activeTag: string;
  onSelectTag: (tag: string) => void;
}

type TagCategoryKey = 'genre' | 'edition' | 'era' | 'topic';

interface TagGroup {
  key: TagCategoryKey;
  label: string;
  code: string;
  items: TagCountEntry[];
}

const QUICK_TAG_LIMIT = 4;

const ERA_PATTERN = /^(?:19|20)\d{2}s?$|^\d{2}年代$/;
const EDITION_PATTERN = /(?:黑胶|vinyl|lp|ep|cd|mix|remaster|版本|对比|现场|live|demo|box|套装|重混|重制|概念专辑|原声|ost|单曲|双张|ab面)/i;
const GENRE_PATTERN = /(?:摇滚|爵士|民谣|电子|朋克|金属|后摇|流行|布鲁斯|蓝调|古典|前卫|迷幻|融合|实验|独立|另类|说唱|嘻哈|灵魂|放克|雷鬼|氛围|新古典|艺术|华语|英伦|日系|硬核|rock|jazz|folk|prog|fusion|metal|punk|pop|indie|ambient|post)/i;

function classifyTag(tag: string): TagCategoryKey {
  if (ERA_PATTERN.test(tag)) return 'era';
  if (EDITION_PATTERN.test(tag)) return 'edition';
  if (GENRE_PATTERN.test(tag)) return 'genre';
  return 'topic';
}

const GROUP_META: ReadonlyArray<{ key: TagCategoryKey; label: string; code: string }> = [
  { key: 'genre', label: '曲风', code: 'GENRE' },
  { key: 'edition', label: '版本与载体', code: 'EDITION' },
  { key: 'era', label: '年代', code: 'ERA' },
  { key: 'topic', label: '主题与归档', code: 'ARCHIVE' },
];

export function NotesTagFilter({ tags, totalNotes, activeTag, onSelectTag }: NotesTagFilterProps) {
  const [open, setOpen] = useState(false);
  const [tagSearch, setTagSearch] = useState('');
  const [openUpward, setOpenUpward] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // 高频常用标签：优先展示有区分度且偏曲风/版本的高频标签，避免纯年份或全员共有泛标签占满前排
  const quickTags = useMemo(() => {
    const informative = tags.filter(([, count]) => count < totalNotes || tags.length <= QUICK_TAG_LIMIT);
    const pool = [...(informative.length > 0 ? informative : tags)].sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      const rank = (t: string) => (classifyTag(t) === 'genre' ? 0 : classifyTag(t) === 'edition' ? 1 : classifyTag(t) === 'topic' ? 2 : 3);
      return rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]);
    });
    const picked = pool.slice(0, QUICK_TAG_LIMIT);

    if (activeTag && !picked.some(([tag]) => tag === activeTag)) {
      const activeEntry = tags.find(([tag]) => tag === activeTag);
      if (activeEntry) {
        return [activeEntry, ...picked.slice(0, QUICK_TAG_LIMIT - 1)];
      }
    }
    return picked;
  }, [tags, totalNotes, activeTag]);

  const hiddenCount = Math.max(0, tags.length - quickTags.length);

  const groupedTags = useMemo<TagGroup[]>(() => {
    const keyword = tagSearch.trim().toLowerCase();
    const filtered = keyword
      ? tags.filter(([tag]) => tag.toLowerCase().includes(keyword))
      : tags;

    const buckets = new Map<TagCategoryKey, TagCountEntry[]>();
    for (const entry of filtered) {
      const key = classifyTag(entry[0]);
      const list = buckets.get(key) ?? [];
      list.push(entry);
      buckets.set(key, list);
    }

    return GROUP_META
      .map(meta => ({ ...meta, items: buckets.get(meta.key) ?? [] }))
      .filter(group => group.items.length > 0);
  }, [tags, tagSearch]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      setTagSearch('');
      return;
    }
    if (rootRef.current) {
      const rect = rootRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 260 && rect.top > spaceBelow);
    }
    if (tags.length >= 8) {
      window.requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [open, tags.length]);

  function handlePick(tag: string) {
    onSelectTag(activeTag === tag ? '' : tag);
    setOpen(false);
  }

  return (
    <div className="notes-tag-bar" ref={rootRef}>
      <div className="notes-tag-bar__row">
        <div className="notes-tag-bar__track" role="toolbar" aria-label="常用标签筛选">
          <button
            type="button"
            className={!activeTag ? 'notes-chip is-active' : 'notes-chip'}
            onClick={() => onSelectTag('')}
          >
            <span>全部</span>
            <span className="notes-chip__count">{totalNotes}</span>
          </button>

          {quickTags.map(([tag, count]) => (
            <button
              key={tag}
              type="button"
              className={activeTag === tag ? 'notes-chip is-active' : 'notes-chip'}
              onClick={() => onSelectTag(activeTag === tag ? '' : tag)}
            >
              <span>{tag}</span>
              <span className="notes-chip__count">{count}</span>
            </button>
          ))}
        </div>

        {tags.length > 0 && (
          <button
            type="button"
            className={open ? 'notes-tag-trigger is-open' : 'notes-tag-trigger'}
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-label={hiddenCount > 0 ? `展开全部 ${tags.length} 个标签索引` : `按分类查看全部 ${tags.length} 个标签`}
            onClick={() => setOpen(v => !v)}
            title="按曲风、版本、年代查看全部标签"
          >
            <span>{hiddenCount > 0 ? `+${hiddenCount}` : '索引'}</span>
            <span className="notes-tag-trigger__caret" aria-hidden="true">{open ? '▴' : '▾'}</span>
          </button>
        )}
      </div>

      {open && (
        <div
          className={openUpward ? 'notes-tag-popover is-upward' : 'notes-tag-popover'}
          role="dialog"
          aria-label="标签分类索引"
        >
          <div className="notes-tag-popover__head">
            <span className="notes-tag-popover__title">
              标签索引 <small>{tags.length}</small>
            </span>
            <div className="notes-tag-popover__actions">
              {activeTag && (
                <button
                  type="button"
                  className="notes-tag-popover__clear"
                  onClick={() => {
                    onSelectTag('');
                    setOpen(false);
                  }}
                >
                  清除筛选
                </button>
              )}
              <button
                type="button"
                className="notes-tag-popover__close"
                aria-label="关闭标签索引"
                onClick={() => setOpen(false)}
              >
                ×
              </button>
            </div>
          </div>

          {tags.length >= 8 && (
            <div className="notes-tag-popover__search">
              <input
                ref={searchInputRef}
                type="search"
                className="notes-tag-popover__input"
                value={tagSearch}
                onChange={e => setTagSearch(e.target.value)}
                placeholder="快速过滤标签…"
                aria-label="过滤标签"
              />
            </div>
          )}

          <div className="notes-tag-popover__body">
            {groupedTags.length === 0 ? (
              <p className="notes-tag-popover__empty muted">没有匹配的标签</p>
            ) : (
              groupedTags.map(group => (
                <section key={group.key} className="notes-tag-group">
                  <header className="notes-tag-group__head">
                    <span>{group.label}</span>
                    <span className="notes-tag-group__code">{group.code}</span>
                  </header>
                  <div className="notes-tag-group__list">
                    {group.items.map(([tag, count]) => (
                      <button
                        key={tag}
                        type="button"
                        className={activeTag === tag ? 'notes-chip is-active' : 'notes-chip'}
                        onClick={() => handlePick(tag)}
                      >
                        <span>{tag}</span>
                        <span className="notes-chip__count">{count}</span>
                      </button>
                    ))}
                  </div>
                </section>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
