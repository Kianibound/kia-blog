"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { messages } from "@/i18n/messages/fa";
import { cn } from "@/lib/utils";

export type SortValue = "newest" | "oldest";

/**
 * Designed paper sort dropdown (notebook identity) replacing the native
 * select. Submits through a hidden input so the surrounding GET form and
 * its URL behaviour are unchanged. Full keyboard + ARIA listbox support.
 */
export function SortDropdown({
  id,
  name = "sort",
  value,
  onChange,
}: {
  id: string;
  name?: string;
  value: SortValue;
  onChange?: (value: SortValue) => void;
}) {
  const options: { value: SortValue; label: string }[] = [
    { value: "newest", label: messages.search.newest },
    { value: "oldest", label: messages.search.oldest },
  ];
  const [open, setOpen] = useState(false);
  const [internal, setInternal] = useState<SortValue>(value);
  const [prevValue, setPrevValue] = useState<SortValue>(value);
  if (value !== prevValue) { setPrevValue(value); setInternal(value); }
  const current = internal;
  const [active, setActive] = useState(() =>
    Math.max(0, options.findIndex((option) => option.value === current)),
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = options.find((option) => option.value === current) ?? options[0];

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  function choose(next: SortValue) {
    setInternal(next);
    onChange?.(next);
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        setActive(Math.max(0, options.findIndex((option) => option.value === current)));
        setOpen(true);
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((current) => (current + 1) % options.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => (current - 1 + options.length) % options.length);
    } else if (event.key === "Home") {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActive(options.length - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(options[active].value);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <input type="hidden" name={name} value={current} />
      <button
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${options[active].value}` : undefined}
        onClick={() => {
          setActive(Math.max(0, options.findIndex((option) => option.value === current)));
          setOpen(!open);
        }}
        onKeyDown={onKeyDown}
        className="flex h-11 w-full items-center justify-between gap-2 rounded-[12px] border border-input bg-field px-3.5 text-sm font-bold text-foreground shadow-field hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        <span>{selected.label}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-[18px] shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none",
            open && "rotate-180",
          )}
          strokeWidth={2}
        />
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-labelledby={id}
          className="nb-menu absolute inset-x-0 top-full z-30 mt-2 space-y-1 rounded-[12px] border border-border bg-popover p-1.5 text-popover-foreground shadow-overlay"
        >
          {options.map((option, index) => {
            const isSelected = option.value === current;
            return (
              <li
                key={option.value}
                id={`${listId}-${option.value}`}
                role="option"
                aria-selected={isSelected}
                style={{ animationDelay: `${index * 40}ms` }}
                className={cn(
                  "nb-menu-item flex min-h-11 cursor-pointer items-center gap-2 rounded-[8px] px-3 text-sm",
                  isSelected
                    ? "bg-accent font-extrabold text-accent-foreground"
                    : "font-medium hover:bg-secondary",
                  index === active && "outline-2 outline-ring",
                )}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(option.value)}
              >
                <Check
                  aria-hidden="true"
                  className={cn("size-[18px] shrink-0", isSelected ? "opacity-100" : "opacity-0")}
                  strokeWidth={2.5}
                />
                <span className={cn(isSelected && "nb-underline nb-underline-done")}>
                  {option.label}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
