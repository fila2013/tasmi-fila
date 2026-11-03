import type { MonitoringRecord } from "@/lib/admin/monitoring-types";
import type { CertificateSettings } from "./settings-validation";
import { certificateAchievement, certificateColor, certificateDates, certificateScores } from "./presentation";

export function certificateModel(record: MonitoringRecord, settings: CertificateSettings, issuedNumber?: string) {
  return {
    color: certificateColor(record), studentName: record.student_name,
    achievement: certificateAchievement(record), dates: certificateDates(record.tasmi_date),
    scores: certificateScores(record), schoolName: settings.school_name,
    tagline: settings.school_tagline, number: issuedNumber ?? "Otomatis saat PDF dibuat",
    city: settings.certificate_city, headmaster: settings.headmaster_name,
    headmasterNik: settings.headmaster_nik, coordinator: settings.quran_coordinator_name,
    coordinatorNik: settings.quran_coordinator_nik,
  };
}
export type CertificateModel = ReturnType<typeof certificateModel>;
