import type { MonitoringFilters } from "./monitoring-types";

function query(filters: MonitoringFilters, page = 1) {
  const search = new URLSearchParams();
  if (filters.status !== "all") search.set("status", filters.status);
  if (filters.teacher_id) search.set("teacher_id", filters.teacher_id);
  if (filters.class_id) search.set("class_id", filters.class_id);
  if (filters.date) search.set("date", filters.date);
  if (page > 1) search.set("page", String(page));
  return search.size ? `?${search}` : "";
}

export const monitoringHref = (filters: MonitoringFilters, page = 1) => `/admin/monitoring${query(filters, page)}`;
export const monitoringExportHref = (filters: MonitoringFilters) => `/admin/monitoring/export${query(filters)}`;
