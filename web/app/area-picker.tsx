"use client";

import { useEffect, useId, useState } from "react";
import { cleanName, fmtShare } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { AreaPick } from "@/lib/types";

type Props = {
  picks: AreaPick[];
  onChange: (picks: AreaPick[]) => void;
  /** How many areas can be picked. With 1, a new pick replaces the old one. */
  max: number;
  /** Shown in the empty box, e.g. "all of Dubai". */
  placeholder: string;
};

/** Where the picked name sits in DLD's records, for the suggestion list. */
function whereInDld(p: AreaPick): string {
  if (p.match_kind === "official") return p.matched_name === p.area_name_en ? "DLD area" : `DLD area ${p.area_name_en}`;
  const share = p.share_of_area === null ? "" : `, ${fmtShare(p.share_of_area)} of its sales`;
  return `In DLD area ${p.area_name_en}${share}`;
}

export function AreaPicker({ picks, onChange, max, placeholder }: Props) {
  const id = useId();
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{ text: string; picks: AreaPick[]; error: string | null } | null>(null);
  const query = text.trim();

  useEffect(() => {
    const client = supabase;
    if (!client || query.length < 2) return;
    let stale = false;
    const timer = setTimeout(() => {
      client.rpc("search_areas", { p_query: query, p_limit: 6 }).then(({ data, error }) => {
        if (!stale) setFound({ text: query, picks: (data ?? []) as AreaPick[], error: error?.message ?? null });
      });
    }, 150);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  const current = found && found.text === query ? found : null;
  const options = current ? current.picks.filter((p) => !picks.some((x) => x.area_id === p.area_id)) : [];
  const open = focused && query.length >= 2 && current !== null;
  const listId = `${id}-list`;

  function choose(p: AreaPick) {
    onChange(max === 1 ? [p] : [...picks, p]);
    setText("");
    setActive(0);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && options.length > 0) {
      e.preventDefault();
      setActive((i) => (i + 1) % options.length);
    } else if (e.key === "ArrowUp" && options.length > 0) {
      e.preventDefault();
      setActive((i) => (i - 1 + options.length) % options.length);
    } else if (e.key === "Enter" && open && options[active]) {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === "Escape") {
      setText("");
    } else if (e.key === "Backspace" && text === "" && picks.length > 0) {
      onChange(picks.slice(0, -1));
    }
  }

  return (
    <span className="inline">
      {picks.map((p, i) => (
        <span key={p.area_id} className="whitespace-nowrap">
          {i > 0 && (i === picks.length - 1 && picks.length >= max ? " and " : ", ")}
          <span className="border-b-2 border-gulf-soft text-gulf" dir="auto">
            {cleanName(p.matched_name)}
          </span>
          <button
            type="button"
            className="focus-ring ml-1 align-middle text-[0.55em] text-muted hover:text-ink"
            aria-label={`Remove ${cleanName(p.matched_name)}`}
            onClick={() => onChange(picks.filter((x) => x.area_id !== p.area_id))}
          >
            ✕
          </button>
        </span>
      ))}
      {picks.length < max && (
        <span className="relative inline-block">
          {picks.length > 0 && <span>{" and "}</span>}
          <input
            className="slot"
            role="combobox"
            aria-label={picks.length > 0 ? "Add another area" : "Area"}
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && options[active] ? `${id}-${active}` : undefined}
            placeholder={picks.length > 0 ? "another area" : placeholder}
            value={text}
            dir="auto"
            onChange={(e) => {
              setText(e.target.value);
              setActive(0);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={onKeyDown}
          />
          {open && (
            <ul
              id={listId}
              role="listbox"
              className="absolute left-0 top-full z-10 mt-2 w-80 max-w-[85vw] border border-line bg-white py-1 text-base font-normal text-ink shadow-md"
            >
              {current.error && <li className="px-3 py-2 text-note">Search failed: {current.error}</li>}
              {!current.error && options.length === 0 && (
                <li className="px-3 py-2 text-muted">
                  No area matches &ldquo;{query}&rdquo;. Try the full name, such as Jumeirah Village Circle.
                </li>
              )}
              {options.map((p, i) => (
                <li
                  key={p.area_id}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={`cursor-pointer px-3 py-2 ${i === active ? "bg-gulf-soft" : ""}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(p)}
                  onMouseEnter={() => setActive(i)}
                >
                  <span className="block" dir="auto">
                    {cleanName(p.matched_name)}
                  </span>
                  <span className="block text-sm text-muted">{whereInDld(p)}</span>
                </li>
              ))}
            </ul>
          )}
        </span>
      )}
    </span>
  );
}
