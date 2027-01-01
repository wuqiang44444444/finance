import { useEffect, useMemo, useRef, useState } from 'react';
import { searchStocks } from '../engine/stocks';
import { useApp } from '../state/store';
import { Star } from './common';
import { px, spct, tone } from './format';
import { go, stockHref } from './router';

/** 全局搜索。不在输入框里时直接敲字母或数字即可唤起，与行情软件的“键盘精灵”一致。 */
export function Search() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const quotes = useApp((s) => s.quotes);
  const hits = useMemo(() => searchStocks(q).slice(0, 9), [q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement;
      if (t.closest('input,textarea,select,dialog')) return;
      if (/^[a-z0-9]$/i.test(e.key)) input.current?.focus();
      else if (e.key === '/') {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const close = () => {
    setQ('');
    setOpen(false);
    input.current?.blur();
  };
  const choose = (code: string) => {
    go(stockHref(code));
    close();
  };
  const shown = open && q.trim() !== '';

  return (
    <div
      className="search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5L14 14" /></svg>
      <input
        ref={input}
        value={q}
        placeholder="代码 / 名称 / 拼音首字母"
        role="combobox"
        aria-label="搜索股票"
        aria-expanded={shown}
        aria-controls="search-list"
        aria-activedescendant={shown && hits[active] ? `hit-${hits[active].code}` : undefined}
        autoComplete="off"
        spellCheck={false}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const step = e.key === 'ArrowDown' ? 1 : -1;
            if (hits.length) setActive((active + step + hits.length) % hits.length);
          } else if (e.key === 'Enter' && hits[active]) choose(hits[active].code);
          else if (e.key === 'Escape') close();
        }}
      />
      <kbd>/</kbd>
      {shown && (
        <ul id="search-list" role="listbox" className="search-list">
          {hits.map((s, i) => {
            const k = quotes.get(s.code)!;
            return (
              <li
                key={s.code}
                id={`hit-${s.code}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? 'on' : ''}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(s.code)}
              >
                <Star stock={s} />
                <span className="code num">{s.code}</span>
                <span>{s.name}</span>
                <span className={`num r ${tone(k.change)}`}>{px(k.last)}</span>
                <span className={`num r ${tone(k.change)}`}>{spct(k.pct)}</span>
              </li>
            );
          })}
          {!hits.length && <li className="none">没有找到“{q.trim()}”</li>}
        </ul>
      )}
    </div>
  );
}
