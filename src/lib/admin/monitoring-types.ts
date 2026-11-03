import type { Database, VerificationStatus } from "@/types/database";

export type MonitoringRecord = Database["public"]["Tables"]["tasmi_records"]["Row"] & {
  school_class: { name: string; color_code: string; is_active: boolean } | null;
  teacher: { full_name: string; username: string; is_active: boolean } | null;
};

export type MonitoringFilters = {
  status: "all" | VerificationStatus;
  teacher_id: string;
  class_id: string;
  date?: string;
};

export type VerificationFormState = { error?: string; success?: string };
