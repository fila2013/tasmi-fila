"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { nextAvailableTime, timePickerOptions } from "@/lib/tasmi/time-picker";

type Props = {
  value: string; name: string; onChange: (value: string) => void; onBlur: () => void;
  inputRef: (element: HTMLInputElement | null) => void; occupiedTimes: readonly string[]; disabled: boolean; error?: string; inputStyle: string;
};

export function TimeCombobox({ value, name, onChange, onBlur, inputRef, occupiedTimes, disabled, error, inputStyle }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [activeTime, setActiveTime] = useState<string | null>(null);
  const open = expanded && !disabled;
  const options = useMemo(() => timePickerOptions(filtering ? value : "", occupiedTimes), [filtering, value, occupiedTimes]);
  const active = options.find((option) => option.time === activeTime && !option.disabled);
  const optionId = (time: string) => `tasmi-time-option-${time.replace(":", "-")}`;
  useEffect(() => {
    if (open && active) list.current?.querySelector<HTMLElement>(`#${optionId(active.time)}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function choose(time: string) {
    if (disabled || !options.some((option) => option.time === time && !option.disabled)) return;
    onChange(time); onBlur(); setExpanded(false); setFiltering(false); setActiveTime(null); input.current?.focus();
  }
  return <div className="relative" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) { setExpanded(false); setActiveTime(null); }
  }}>
    <div className="relative">
      <input id="tasmi-time" ref={(element) => {
        input.current = element;
        inputRef(element);
      }} name={name} type="text" autoComplete="off" spellCheck={false} placeholder="HH:mm, contoh 10:15" maxLength={8}
        value={value ?? ""} disabled={disabled} onBlur={onBlur}
        onChange={(event) => { onChange(event.target.value); setFiltering(true); setActiveTime(null); }}
        role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={open ? "tasmi-time-options" : undefined}
        aria-activedescendant={open && active ? optionId(active.time) : undefined}
        aria-required="true" aria-invalid={Boolean(error)} aria-describedby={`tasmi-time-help${error ? " tasmi-time-error" : ""}`}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault(); setExpanded(true);
            setActiveTime(nextAvailableTime(options, open ? activeTime : value, event.key === "ArrowDown" ? 1 : -1));
          } else if (event.key === "Enter" && open) {
            event.preventDefault(); if (active) choose(active.time); else setExpanded(false);
          } else if (event.key === "Escape" && open) {
            event.preventDefault(); event.stopPropagation(); setExpanded(false); setActiveTime(null);
          } else if (event.key === "Tab") { setExpanded(false); setActiveTime(null); }
        }} className={`${inputStyle} pr-14`} />
      <button type="button" disabled={disabled} aria-label="Pilih waktu dari daftar" aria-expanded={open} aria-controls={open ? "tasmi-time-options" : undefined}
        onClick={() => { input.current?.focus(); setFiltering(false); setActiveTime(value); setExpanded(!open); }}
        className="absolute inset-y-0 right-0 mt-2 rounded-r-xl border-l border-slate-200 px-4 text-emerald-800 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:opacity-50"><span aria-hidden="true">▾</span></button>
    </div>
    {open && <ul ref={list} id="tasmi-time-options" role="listbox" aria-label="Pilihan waktu Tasmi’" className="absolute z-30 mt-2 max-h-60 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
      {options.map((option) => <li key={option.time} id={optionId(option.time)} role="option" aria-selected={value === option.time} aria-disabled={option.disabled}
        onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option.time)}
        className={`px-4 py-2.5 text-sm ${option.disabled ? "cursor-not-allowed text-slate-400" : active?.time === option.time ? "cursor-pointer bg-emerald-100 text-emerald-950" : "cursor-pointer text-slate-800 hover:bg-emerald-50"}`}>
        {option.time}{option.disabled ? " — Tidak tersedia / Bentrok" : ""}
      </li>)}
      {!options.length && <li role="presentation" className="px-4 py-3 text-sm text-slate-500">Tidak ada pilihan yang cocok. Gunakan HH:mm dengan kelipatan 5 menit.</li>}
    </ul>}
  </div>;
}
