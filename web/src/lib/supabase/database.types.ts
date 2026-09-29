// Escrito a mano siguiendo el formato de `supabase gen types typescript` para
// la migración 20260929000000_init.sql. Regenerar con `npm run db:types` en
// cuanto haya una base de datos Supabase disponible (sobrescribe este archivo).

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type AppointmentStatus = "pendiente" | "confirmada" | "completada" | "cancelada" | "no_show";
export type AppointmentSource = "manual" | "public";
export type ChileTimezone = "America/Santiago" | "America/Punta_Arenas" | "Pacific/Easter";

export type Database = {
  public: {
    Tables: {
      barbers: {
        Row: {
          id: string;
          full_name: string;
          business_name: string;
          slug: string;
          city: string;
          timezone: ChileTimezone;
          currency: string;
          whatsapp_phone: string | null;
          instagram: string | null;
          slot_step_minutes: number;
          buffer_minutes: number;
          min_notice_hours: number;
          max_advance_days: number;
          cancellation_notice_hours: number;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: {
          full_name?: string;
          business_name?: string;
          slug?: string;
          city?: string;
          timezone?: ChileTimezone;
          currency?: string;
          whatsapp_phone?: string | null;
          instagram?: string | null;
          slot_step_minutes?: number;
          buffer_minutes?: number;
          min_notice_hours?: number;
          max_advance_days?: number;
          cancellation_notice_hours?: number;
        };
        Relationships: [];
      };
      business_hours: {
        Row: {
          id: string;
          barber_id: string;
          weekday: number;
          opens: string;
          closes: string;
        };
        Insert: {
          id?: string;
          barber_id: string;
          weekday: number;
          opens: string;
          closes: string;
        };
        Update: {
          weekday?: number;
          opens?: string;
          closes?: string;
        };
        Relationships: [];
      };
      time_blocks: {
        Row: {
          id: string;
          barber_id: string;
          starts_at: string;
          ends_at: string;
          reason: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          barber_id: string;
          starts_at: string;
          ends_at: string;
          reason?: string | null;
        };
        Update: {
          starts_at?: string;
          ends_at?: string;
          reason?: string | null;
        };
        Relationships: [];
      };
      services: {
        Row: {
          id: string;
          barber_id: string;
          name: string;
          price: number;
          duration_minutes: number;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          barber_id: string;
          name: string;
          price: number;
          duration_minutes: number;
          active?: boolean;
        };
        Update: {
          name?: string;
          price?: number;
          duration_minutes?: number;
          active?: boolean;
        };
        Relationships: [];
      };
      clients: {
        Row: {
          id: string;
          barber_id: string;
          full_name: string;
          phone_e164: string;
          notes: string | null;
          photo_path: string | null;
          is_favorite: boolean;
          privacy_accepted_at: string | null;
          marketing_consent: boolean;
          marketing_consent_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          barber_id: string;
          full_name: string;
          phone_e164: string;
          notes?: string | null;
          photo_path?: string | null;
          is_favorite?: boolean;
          privacy_accepted_at?: string | null;
          marketing_consent?: boolean;
          marketing_consent_at?: string | null;
        };
        Update: {
          full_name?: string;
          phone_e164?: string;
          notes?: string | null;
          photo_path?: string | null;
          is_favorite?: boolean;
          privacy_accepted_at?: string | null;
          marketing_consent?: boolean;
          marketing_consent_at?: string | null;
        };
        Relationships: [];
      };
      appointments: {
        Row: {
          id: string;
          barber_id: string;
          client_id: string;
          service_id: string;
          starts_at: string;
          ends_at: string;
          status: AppointmentStatus;
          price_charged: number | null;
          source: AppointmentSource;
          notes: string | null;
          public_token: string;
          cancelled_at: string | null;
          created_at: string;
          updated_at: string;
        };
        // ends_at y cancelled_at los fija el trigger appointments_before_write.
        Insert: {
          id?: string;
          barber_id: string;
          client_id: string;
          service_id: string;
          starts_at: string;
          ends_at: string;
          status?: AppointmentStatus;
          price_charged?: number | null;
          source?: AppointmentSource;
          notes?: string | null;
        };
        Update: {
          client_id?: string;
          service_id?: string;
          starts_at?: string;
          status?: AppointmentStatus;
          price_charged?: number | null;
          notes?: string | null;
          public_token?: string;
        };
        Relationships: [];
      };
      reminder_log: {
        Row: {
          id: string;
          barber_id: string;
          appointment_id: string;
          kind: "24h" | "2h";
          channel: "whatsapp" | "sms" | "email";
          status: "pending" | "sent" | "failed" | "skipped";
          provider_message_id: string | null;
          error: string | null;
          attempts: number;
          sent_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          barber_id: string;
          appointment_id: string;
          kind: "24h" | "2h";
          channel?: "whatsapp" | "sms" | "email";
          status?: "pending" | "sent" | "failed" | "skipped";
          provider_message_id?: string | null;
          error?: string | null;
          attempts?: number;
          sent_at?: string | null;
        };
        Update: {
          status?: "pending" | "sent" | "failed" | "skipped";
          provider_message_id?: string | null;
          error?: string | null;
          attempts?: number;
          sent_at?: string | null;
        };
        Relationships: [];
      };
      ml_runs: {
        Row: {
          id: string;
          barber_id: string;
          model_name: string;
          version: string;
          trained_at: string;
          n_samples: number;
          metrics: Json;
          baseline_metrics: Json;
          promoted: boolean;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ml_demand_forecast: {
        Row: {
          run_id: string;
          barber_id: string;
          date: string;
          hour: number;
          predicted_bookings: number;
          lower: number;
          upper: number;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ml_client_segments: {
        Row: {
          run_id: string;
          client_id: string;
          barber_id: string;
          segment: string;
          rfm: Json;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ml_client_risk: {
        Row: {
          run_id: string;
          client_id: string;
          barber_id: string;
          days_since_last: number;
          expected_interval_days: number | null;
          churn_risk: number;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ml_noshow_scores: {
        Row: {
          run_id: string;
          appointment_id: string;
          barber_id: string;
          probability: number;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ml_insights: {
        Row: {
          id: string;
          barber_id: string;
          run_id: string | null;
          kind: string;
          message: string;
          evidence: Json;
          n_samples: number;
          confidence: number;
          dismissed: boolean;
          created_at: string;
        };
        Insert: never;
        Update: {
          dismissed?: boolean;
        };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

type PublicTables = Database["public"]["Tables"];

export type Tables<T extends keyof PublicTables> = PublicTables[T]["Row"];
export type TablesInsert<T extends keyof PublicTables> = PublicTables[T]["Insert"];
export type TablesUpdate<T extends keyof PublicTables> = PublicTables[T]["Update"];
