import { hasSlotConflict, TASMI_TIME_OPTIONS } from "./slots";

export function timePickerOptions(query: string, occupiedTimes: readonly string[]) {
  return TASMI_TIME_OPTIONS.filter((time) => time.startsWith(query))
    .map((time) => ({ time, disabled: hasSlotConflict(time, occupiedTimes) }));
}

/** Keyboard navigation wraps, but never focuses an unavailable slot. */
export function nextAvailableTime(options: ReturnType<typeof timePickerOptions>, current: string | null, direction: 1 | -1): string | null {
  const index = options.findIndex((option) => option.time === current);
  const start = index === -1 ? (direction === 1 ? -1 : 0) : index;
  for (let step = 1; step <= options.length; step += 1) {
    const option = options[(start + direction * step + options.length) % options.length];
    if (!option.disabled) return option.time;
  }
  return null;
}
