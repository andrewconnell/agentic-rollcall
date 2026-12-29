import { useRef, type KeyboardEvent } from "react";

interface TabListProps {
  /** Tab i has the id `${id}-tab-${i}` and controls `${id}-panel`. */
  id: string;
  /** What the tabs choose between, for screen readers. */
  label: string;
  tabs: string[];
  active: number;
  onSelect: (index: number) => void;
  className?: string;
}

/** The buttons of a small tab set, with arrow-key, Home and End navigation. */
export function TabList({ id, label, tabs, active, onSelect, className = "" }: TabListProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
    if (event.key === "Home" || event.key === "End" || event.key in keys) {
      event.preventDefault();
      const next =
        event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (active + keys[event.key] + tabs.length) % tabs.length;
      onSelect(next);
      refs.current[next]?.focus();
    }
  };

  return (
    <div role="tablist" aria-label={label} className={`inline-flex rounded-lg border border-border-subtle bg-surface p-0.5 ${className}`}>
      {tabs.map((tab, i) => (
        <button
          key={tab}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="tab"
          id={`${id}-tab-${i}`}
          aria-selected={i === active}
          aria-controls={`${id}-panel`}
          tabIndex={i === active ? 0 : -1}
          onClick={() => onSelect(i)}
          onKeyDown={onKeyDown}
          className={`min-h-9 rounded-md px-3.5 text-sm font-medium transition-colors ${
            i === active ? "bg-card text-content shadow-sm" : "text-muted hover:text-content"
          }`}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}
