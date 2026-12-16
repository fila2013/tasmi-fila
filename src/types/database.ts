/**
 * Phase 1 schema contract. Regenerate from your actual Supabase project after migration:
 * npx supabase gen types typescript --project-id YOUR_PROJECT_ID > src/types/database.ts
 * The private authorization schema must never be exposed through the Data API.
 */
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type AppRole = "admin" | "guru";
export type VerificationStatus = "pending" | "telah_tertasmi";
export type PaperSize = "A4" | "F4";

type Profile = {
  id: string;
  full_name: string;
  username: string;
  role: AppRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type SchoolClass = {
  id: string;
  name: string;
  color_code: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type SystemSettings = {
  current_certificate_sequence: number;
  certificate_sequence_epoch: string;
  id: number;
  is_input_session_active: boolean;
  school_name: string;
  school_tagline: string;
  school_logo_url: string | null;
  certificate_number_prefix: string;
  headmaster_name: string;
  headmaster_nik: string;
  quran_coordinator_name: string;
  quran_coordinator_nik: string;
  certificate_city: string;
  paper_size: PaperSize;
  certificate_color_mode: "rgb" | "cmyk";
  updated_at: string;
};

type TasmiRecord = {
  id: string;
  student_name: string;
  father_name: string | null;
  class_id: string;
  tasmi_date: string;
  tasmi_time: string;
  juz_details: number[];
  is_mutqin: boolean;
  score_fashohah: number;
  score_tajwid: number;
  score_kelancaran: number;
  score_kompilasi: number;
  teacher_id: string;
  status: VerificationStatus;
  verified_at: string | null;
  verified_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Database = {
  public: {
    Tables: {
      users_profiles: {
        Row: Profile;
        Insert: Pick<Profile, "id" | "full_name" | "username"> &
          Partial<Omit<Profile, "id" | "full_name" | "username">>;
        Update: Partial<Profile>;
        Relationships: [];
      };
      classes: {
        Row: SchoolClass;
        Insert: Pick<SchoolClass, "name" | "color_code"> &
          Partial<Omit<SchoolClass, "name" | "color_code">>;
        Update: Partial<SchoolClass>;
        Relationships: [];
      };
      system_settings: {
        Row: SystemSettings;
        Insert: Partial<SystemSettings>;
        Update: Partial<SystemSettings>;
        Relationships: [];
      };
      tasmi_records: {
        Row: TasmiRecord;
        Insert: Pick<
          TasmiRecord,
          | "student_name"
          | "class_id"
          | "tasmi_date"
          | "tasmi_time"
          | "juz_details"
          | "score_fashohah"
          | "score_tajwid"
          | "score_kelancaran"
          | "score_kompilasi"
          | "teacher_id"
        > &
          Partial<
            Omit<
              TasmiRecord,
              | "student_name"
              | "class_id"
              | "tasmi_date"
              | "tasmi_time"
              | "juz_details"
              | "score_fashohah"
              | "score_tajwid"
              | "score_kelancaran"
              | "score_kompilasi"
              | "teacher_id"
            >
          >;
        Update: Partial<TasmiRecord>;
        Relationships: [
          {
            foreignKeyName: "tasmi_records_class_id_fkey";
            columns: ["class_id"];
            isOneToOne: false;
            referencedRelation: "classes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasmi_records_teacher_id_fkey";
            columns: ["teacher_id"];
            isOneToOne: false;
            referencedRelation: "users_profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasmi_records_verified_by_fkey";
            columns: ["verified_by"];
            isOneToOne: false;
            referencedRelation: "users_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      prepare_tasmi_certificate_number: {
        Args: {
          p_record_id: string;
          p_record_updated_at: string;
          p_settings_updated_at: string;
          p_class_name: string;
          p_class_color: string;
        };
        Returns: {
          sequence_number: string;
          issued_at: string;
          certificate_number_prefix: string;
          sequence_epoch: string;
        }[];
      };
      commit_tasmi_certificate_print: {
        Args: { p_request_id: string; p_expected_sequence: number; p_sequence_epoch: string; p_record_id: string;
          p_record_updated_at: string; p_settings_updated_at: string; p_class_name: string; p_class_color: string };
        Returns: number;
      };
      reset_tasmi_certificate_sequence: {
        Args: { p_expected_sequence: number; p_sequence_epoch: string; p_confirmation: string };
        Returns: number;
      };
      swap_tasmi_schedule: {
        Args: { p_first_id: string; p_second_id: string; p_first_updated_at: string; p_second_updated_at: string };
        Returns: number;
      };
      truncate_tasmi_records: {
        Args: { p_confirmation: string };
        Returns: number;
      };
      delete_tasmi_records_for_date: {
        Args: { p_date: string; p_confirmation: string };
        Returns: number;
      };
      get_global_tasmi_schedule: {
        Args: { p_date: string };
        Returns: {
          id: string;
          tasmi_date: string;
          tasmi_time: string;
          student_name: string;
          class_name: string;
          class_color: string;
          teacher_name: string;
          father_name: string | null;
        }[];
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
