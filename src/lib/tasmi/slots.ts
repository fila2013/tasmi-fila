import { tasmiInputSchema } from "./validation";

export const SLOT_DURATION_MINUTES = 40;
export const SLOT_STEP_MINUTES = 5;
export const SLOT_CONFLICT_MESSAGE = "Jadwal bentrok. Jam tersebut masih dalam sesi Tasmi' siswa lain (jeda 40 menit)";

/** Preserve legacy seconds/fractions rather than rounding an occupied slot. */
export function slotTimeSeconds(time: string): number | null {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/.test(time)) return null;
  const [hour, minute, second = "0"] = time.split(":");
  return Number(hour) * 3600 + Number(minute) * 60 + Number(second);
}

export function hasSlotConflict(time: string, occupiedTimes: readonly string[]): boolean {
  const start = slotTimeSeconds(time);
  if (start === null) return false; // The base Zod schema reports malformed candidate times.
  return occupiedTimes.some((occupied) => {
    const other = slotTimeSeconds(occupied);
    return other !== null && Math.abs(start - other) < SLOT_DURATION_MINUTES * 60;
  });
}

/** Only new bookings require five-minute starts; historical records stay valid. */
export function createTasmiTimeSchema(occupiedTimes: readonly string[]) {
  return tasmiInputSchema.shape.tasmi_time.superRefine((time, context) => {
    if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      if (Number(time.slice(3, 5)) % SLOT_STEP_MINUTES !== 0) {
        context.addIssue({ code: "custom", message: "Pilih waktu dalam kelipatan 5 menit (contoh: 08:00, 08:05)." });
      } else if (hasSlotConflict(time, occupiedTimes)) {
        context.addIssue({ code: "custom", message: SLOT_CONFLICT_MESSAGE });
      }
    }
  });
}

export function createTasmiBookingSchema(occupiedTimes: readonly string[]) {
  return tasmiInputSchema.safeExtend({ tasmi_time: createTasmiTimeSchema(occupiedTimes) });
}

export const TASMI_TIME_OPTIONS = Array.from({ length: 24 * 60 / SLOT_STEP_MINUTES }, (_, index) => {
  const minutes = index * SLOT_STEP_MINUTES;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

export function initialSlotTime(time: string) {
  const seconds = slotTimeSeconds(time);
  return seconds === null ? "00:00" : TASMI_TIME_OPTIONS[Math.floor(seconds / (SLOT_STEP_MINUTES * 60))];
}
