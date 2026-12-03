export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      appointments: {
        Row: {
          barber_id: string;
          cancelled_at: string | null;
          client_id: string;
          created_at: string;
          ends_at: string;
          id: string;
          notes: string | null;
          price_charged: number | null;
          public_token: string;
          service_id: string;
          source: string;
          starts_at: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          barber_id: string;
          cancelled_at?: string | null;
          client_id: string;
          created_at?: string;
          ends_at: string;
          id?: string;
          notes?: string | null;
          price_charged?: number | null;
          public_token?: string;
          service_id: string;
          source?: string;
          starts_at: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          barber_id?: string;
          cancelled_at?: string | null;
          client_id?: string;
          created_at?: string;
          ends_at?: string;
          id?: string;
          notes?: string | null;
          price_charged?: number | null;
          public_token?: string;
          service_id?: string;
          source?: string;
          starts_at?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointments_barber_id_fkey";
            columns: ["barber_id"];
            isOneToOne: false;
            referencedRelation: "barbers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_client_id_barber_id_fkey";
            columns: ["client_id", "barber_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id", "barber_id"];
          },
          {
            foreignKeyName: "appointments_service_id_barber_id_fkey";
            columns: ["service_id", "barber_id"];
            isOneToOne: false;
            referencedRelation: "services";
            referencedColumns: ["id", "barber_id"];
          },
        ];
      };
      barbers: {
        Row: {
          buffer_minutes: number;
          business_name: string;
          cancellation_notice_hours: number;
          city: string;
          created_at: string;
          currency: string;
          full_name: string;
          id: string;
          instagram: string | null;
          max_advance_days: number;
          min_notice_hours: number;
          ml_enabled: boolean;
          monthly_revenue_goal: number | null;
          privacy_email: string | null;
          remind_day_before: boolean;
          remind_same_day: boolean;
          retention_years: number;
          review_url: string | null;
          slot_step_minutes: number;
          slug: string;
          timezone: string;
          updated_at: string;
          whatsapp_phone: string | null;
        };
        Insert: {
          buffer_minutes?: number;
          business_name?: string;
          cancellation_notice_hours?: number;
          city?: string;
          created_at?: string;
          currency?: string;
          full_name?: string;
          id: string;
          instagram?: string | null;
          max_advance_days?: number;
          min_notice_hours?: number;
          ml_enabled?: boolean;
          monthly_revenue_goal?: number | null;
          privacy_email?: string | null;
          remind_day_before?: boolean;
          remind_same_day?: boolean;
          retention_years?: number;
          review_url?: string | null;
          slot_step_minutes?: number;
          slug: string;
          timezone?: string;
          updated_at?: string;
          whatsapp_phone?: string | null;
        };
        Update: {
          buffer_minutes?: number;
          business_name?: string;
          cancellation_notice_hours?: number;
          city?: string;
          created_at?: string;
          currency?: string;
          full_name?: string;
          id?: string;
          instagram?: string | null;
          max_advance_days?: number;
          min_notice_hours?: number;
          ml_enabled?: boolean;
          monthly_revenue_goal?: number | null;
          privacy_email?: string | null;
          remind_day_before?: boolean;
          remind_same_day?: boolean;
          retention_years?: number;
          review_url?: string | null;
          slot_step_minutes?: number;
          slug?: string;
          timezone?: string;
          updated_at?: string;
          whatsapp_phone?: string | null;
        };
        Relationships: [];
      };
      booking_attempts: {
        Row: {
          barber_id: string;
          created_at: string;
          id: number;
          ip_hash: string;
        };
        Insert: {
          barber_id: string;
          created_at?: string;
          id?: never;
          ip_hash: string;
        };
        Update: {
          barber_id?: string;
          created_at?: string;
          id?: never;
          ip_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "booking_attempts_barber_id_fkey";
            columns: ["barber_id"];
            isOneToOne: false;
            referencedRelation: "barbers";
            referencedColumns: ["id"];
          },
        ];
      };
      business_hours: {
        Row: {
          barber_id: string;
          closes: string;
          id: string;
          opens: string;
          weekday: number;
        };
        Insert: {
          barber_id: string;
          closes: string;
          id?: string;
          opens: string;
          weekday: number;
        };
        Update: {
          barber_id?: string;
          closes?: string;
          id?: string;
          opens?: string;
          weekday?: number;
        };
        Relationships: [
          {
            foreignKeyName: "business_hours_barber_id_fkey";
            columns: ["barber_id"];
            isOneToOne: false;
            referencedRelation: "barbers";
            referencedColumns: ["id"];
          },
        ];
      };
      clients: {
        Row: {
          anonymized_at: string | null;
          barber_id: string;
          blocked_at: string | null;
          created_at: string;
          full_name: string;
          id: string;
          is_favorite: boolean;
          marketing_consent: boolean;
          marketing_consent_at: string | null;
          notes: string | null;
          phone_e164: string | null;
          photo_path: string | null;
          privacy_accepted_at: string | null;
          updated_at: string;
        };
        Insert: {
          anonymized_at?: string | null;
          barber_id: string;
          blocked_at?: string | null;
          created_at?: string;
          full_name: string;
          id?: string;
          is_favorite?: boolean;
          marketing_consent?: boolean;
          marketing_consent_at?: string | null;
          notes?: string | null;
          phone_e164?: string | null;
          photo_path?: string | null;
          privacy_accepted_at?: string | null;
          updated_at?: string;
        };
        Update: {
          anonymized_at?: string | null;
          barber_id?: string;
          blocked_at?: string | null;
          created_at?: string;
          full_name?: string;
          id?: string;
          is_favorite?: boolean;
          marketing_consent?: boolean;
          marketing_consent_at?: string | null;
          notes?: string | null;
          phone_e164?: string | null;
          photo_path?: string | null;
          privacy_accepted_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clients_barber_id_fkey";
            columns: ["barber_id"];
            isOneToOne: false;
            referencedRelation: "barbers";
            referencedColumns: ["id"];
          },
        ];
      };
      ml_client_risk: {
        Row: {
          barber_id: string;
          churn_risk: number;
          client_id: string;
          days_since_last: number;
          expected_interval_days: number | null;
          run_id: string;
        };
        Insert: {
          barber_id: string;
          churn_risk: number;
          client_id: string;
          days_since_last: number;
          expected_interval_days?: number | null;
          run_id: string;
        };
        Update: {
          barber_id?: string;
          churn_risk?: number;
          client_id?: string;
          days_since_last?: number;
          expected_interval_days?: number | null;
          run_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ml_client_risk_client_id_barber_id_fkey";
            columns: ["client_id", "barber_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id", "barber_id"];
          },
          {
            foreignKeyName: "ml_client_risk_run_id_barber_id_fkey";
            columns: ["run_id", "barber_id"];
            isOneToOne: false;
            referencedRelation: "ml_runs";
            referencedColumns: ["id", "barber_id"];
          },
        ];
      };
      ml_client_segments: {
        Row: {
          barber_id: string;
          client_id: string;
          rfm: NonNullable<Json>;
          run_id: string;
          segment: string;
        };
        Insert: {
          barber_id: string;
          client_id: string;
          rfm?: NonNullable<Json>;
          run_id: string;
          segment: string;
        };
        Update: {
          barber_id?: string;
          client_id?: string;
          rfm?: NonNullable<Json>;
          run_id?: string;
          segment?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ml_client_segments_client_id_barber_id_fkey";
            columns: ["client_id", "barber_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id", "barber_id"];
          },
          {
            foreignKeyName: "ml_client_segments_run_id_barber_id_fkey";
            columns: ["run_id", "barber_id"];
            isOneToOne: false;
            referencedRelation: "ml_runs";
            referencedColumns: ["id", "barber_id"];
          },
        ];
      };
      ml_demand_forecast: {
        Row: {
          barber_id: string;
          date: string;
          hour: number;
          lower: number;
          predicted_bookings: number;
          run_id: string;
          upper: number;
        };
        Insert: {
          barber_id: string;
          date: string;
          hour: number;
          lower: number;
          predicted_bookings: number;
          run_id: string;
          upper: number;
        };
        Update: {
          barber_id?: string;
          date?: string;
          hour?: number;
          lower?: number;
          predicted_bookings?: number;
          run_id?: string;
          upper?: number;
        };
        Relationships: [
          {
            foreignKeyName: "ml_demand_forecast_run_id_barber_id_fkey";
            columns: ["run_id", "barber_id"];
            isOneToOne: false;
            referencedRelation: "ml_runs";
            referencedColumns: ["id", "barber_id"];
          },
        ];
      };
      ml_insights: {
        Row: {
          barber_id: string;
          confidence: number;
          created_at: string;
          dismissed: boolean;
          evidence: NonNullable<Json>;
          id: string;
          kind: string;
          message: string;
          n_samples: number;
          run_id: string | null;
        };
        Insert: {
          barber_id: string;
          confidence: number;
          created_at?: string;
          dismissed?: boolean;
          evidence?: NonNullable<Json>;
          id?: string;
          kind: string;
          message: string;
          n_samples: number;
          run_id?: string | null;
        };
        Update: {
          barber_id?: string;
          confidence?: number;
          created_at?: string;
          dismissed?: boolean;
          evidence?: NonNullable<Json>;
          id?: string;
          kind?: string;
          message?: string;
          n_samples?: number;
          run_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "ml_insights_barber_id_fkey";
            columns: ["barber_id"];
            isOneToOne: false;
            referencedRelation: "barbers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ml_insights_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "ml_runs";
            referencedColumns: ["id"];
          },
        ];
      };
      ml_noshow_scores: {
        Row: {
          appointment_id: string;
          barber_id: string;
          probability: number;
          run_id: string;
        };
        Insert: {
          appointment_id: string;
          barber_id: string;
          probability: number;
          run_id: string;
        };
        Update: {
          appointment_id?: string;
          barber_id?: string;
          probability?: number;
          run_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ml_noshow_scores_appointment_id_barber_id_fkey";
            columns: ["appointment_id", "barber_id"];
            isOneToOne: false;
            referencedRelation: "appointments";
            referencedColumns: ["id", "barber_id"];
          },
          {
            foreignKeyName: "ml_noshow_scores_run_id_barber_id_fkey";
            columns: ["run_id", "barber_id"];
            isOneToOne: false;
            referencedRelation: "ml_runs";
            referencedColumns: ["id", "barber_id"];
          },
        ];
      };
      ml_runs: {
        Row: {
          barber_id: string;
          baseline_metrics: NonNullable<Json>;
          id: string;
          metrics: NonNullable<Json>;
          model_name: string;
          n_samples: number;
          promoted: boolean;
          trained_at: string;
          version: string;
        };
        Insert: {
          barber_id: string;
          baseline_metrics?: NonNullable<Json>;
          id?: string;
          metrics?: NonNullable<Json>;
          model_name: string;
          n_samples: number;
          promoted?: boolean;
          trained_at?: string;
          version: string;
        };
        Update: {
          barber_id?: string;
          baseline_metrics?: NonNullable<Json>;
          id?: string;
          metrics?: NonNullable<Json>;
          model_name?: string;
          n_samples?: number;
          promoted?: boolean;
          trained_at?: string;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ml_runs_barber_id_fkey";
            columns: ["barber_id"];
            isOneToOne: false;
            referencedRelation: "barbers";
            referencedColumns: ["id"];
          },
        ];
      };
      privacy_requests: {
        Row: {
          barber_id: string;
          channel: string;
          client_id: string | null;
          created_at: string;
          id: string;
          kind: string;
          notes: string | null;
          received_on: string;
          resolved_on: string | null;
          status: string;
        };
        Insert: {
          barber_id: string;
          channel: string;
          client_id?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          notes?: string | null;
          received_on: string;
          resolved_on?: string | null;
          status?: string;
        };
        Update: {
          barber_id?: string;
          channel?: string;
          client_id?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          notes?: string | null;
          received_on?: string;
          resolved_on?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "privacy_requests_barber_id_fkey";
            columns: ["barber_id"];
            isOneToOne: false;
            referencedRelation: "barbers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "privacy_requests_client_id_barber_id_fkey";
            columns: ["client_id", "barber_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id", "barber_id"];
          },
        ];
      };
      reminder_log: {
        Row: {
          appointment_id: string;
          attempts: number;
          barber_id: string;
          channel: string;
          created_at: string;
          error: string | null;
          id: string;
          kind: string;
          method: string;
          provider_message_id: string | null;
          sent_at: string | null;
          status: string;
        };
        Insert: {
          appointment_id: string;
          attempts?: number;
          barber_id: string;
          channel?: string;
          created_at?: string;
          error?: string | null;
          id?: string;
          kind: string;
          method?: string;
          provider_message_id?: string | null;
          sent_at?: string | null;
          status?: string;
        };
        Update: {
          appointment_id?: string;
          attempts?: number;
          barber_id?: string;
          channel?: string;
          created_at?: string;
          error?: string | null;
          id?: string;
          kind?: string;
          method?: string;
          provider_message_id?: string | null;
          sent_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reminder_log_appointment_id_barber_id_fkey";
            columns: ["appointment_id", "barber_id"];
            isOneToOne: false;
            referencedRelation: "appointments";
            referencedColumns: ["id", "barber_id"];
          },
        ];
      };
      services: {
        Row: {
          active: boolean;
          barber_id: string;
          created_at: string;
          duration_minutes: number;
          id: string;
          name: string;
          price: number;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          barber_id: string;
          created_at?: string;
          duration_minutes: number;
          id?: string;
          name: string;
          price: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          barber_id?: string;
          created_at?: string;
          duration_minutes?: number;
          id?: string;
          name?: string;
          price?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "services_barber_id_fkey";
            columns: ["barber_id"];
            isOneToOne: false;
            referencedRelation: "barbers";
            referencedColumns: ["id"];
          },
        ];
      };
      time_blocks: {
        Row: {
          barber_id: string;
          created_at: string;
          ends_at: string;
          id: string;
          reason: string | null;
          starts_at: string;
        };
        Insert: {
          barber_id: string;
          created_at?: string;
          ends_at: string;
          id?: string;
          reason?: string | null;
          starts_at: string;
        };
        Update: {
          barber_id?: string;
          created_at?: string;
          ends_at?: string;
          id?: string;
          reason?: string | null;
          starts_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "time_blocks_barber_id_fkey";
            columns: ["barber_id"];
            isOneToOne: false;
            referencedRelation: "barbers";
            referencedColumns: ["id"];
          },
        ];
      };
      waitlist_entries: {
        Row: {
          barber_id: string;
          client_id: string;
          created_at: string;
          desired_date: string;
          id: string;
          note: string | null;
          notified_at: string | null;
          service_id: string;
          source: string;
        };
        Insert: {
          barber_id: string;
          client_id: string;
          created_at?: string;
          desired_date: string;
          id?: string;
          note?: string | null;
          notified_at?: string | null;
          service_id: string;
          source?: string;
        };
        Update: {
          barber_id?: string;
          client_id?: string;
          created_at?: string;
          desired_date?: string;
          id?: string;
          note?: string | null;
          notified_at?: string | null;
          service_id?: string;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: "waitlist_entries_barber_id_fkey";
            columns: ["barber_id"];
            isOneToOne: false;
            referencedRelation: "barbers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "waitlist_entries_client_id_barber_id_fkey";
            columns: ["client_id", "barber_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id", "barber_id"];
          },
          {
            foreignKeyName: "waitlist_entries_service_id_barber_id_fkey";
            columns: ["service_id", "barber_id"];
            isOneToOne: false;
            referencedRelation: "services";
            referencedColumns: ["id", "barber_id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      anonymize_client: { Args: { p_client_id: string }; Returns: undefined };
      book_public_appointment: {
        Args: {
          p_barber_id: string;
          p_full_name: string;
          p_marketing_consent: boolean;
          p_phone_e164: string;
          p_service_id: string;
          p_starts_at: string;
        };
        Returns: string;
      };
      cancel_public_appointment: { Args: { p_token: string }; Returns: string };
      clients_past_retention: {
        Args: Record<PropertyKey, never>;
        Returns: {
          client_id: string;
          full_name: string;
          last_contact: string;
        }[];
      };
      clients_past_retention_all: {
        Args: Record<PropertyKey, never>;
        Returns: {
          barber_id: string;
          client_id: string;
        }[];
      };
      join_public_waitlist: {
        Args: {
          p_barber_id: string;
          p_desired_date: string;
          p_full_name: string;
          p_note: string;
          p_phone_e164: string;
          p_service_id: string;
        };
        Returns: boolean;
      };
      purge_expired_data: { Args: Record<PropertyKey, never>; Returns: Json };
      register_booking_attempt: {
        Args: {
          p_barber_id: string;
          p_ip_hash: string;
          p_max_attempts: number;
          p_window_minutes: number;
        };
        Returns: boolean;
      };
      reschedule_public_appointment: {
        Args: { p_starts_at: string; p_token: string };
        Returns: string;
      };
      revoke_marketing_by_token: { Args: { p_token: string }; Returns: boolean };
      set_business_hours: { Args: { p_hours: Json }; Returns: undefined };
      stats_barber_timezone: { Args: Record<PropertyKey, never>; Returns: string };
      stats_client_value: {
        Args: Record<PropertyKey, never>;
        Returns: {
          client_id: string;
          first_visit: string;
          full_name: string;
          last_visit: string;
          median_interval_days: number;
          phone_e164: string;
          revenue: number;
          visits: number;
        }[];
      };
      stats_clients_monthly: {
        Args: { p_from: string; p_to: string };
        Returns: {
          month: string;
          new_clients: number;
          returning_clients: number;
        }[];
      };
      stats_daily: {
        Args: { p_from: string; p_to: string };
        Returns: {
          appointments: number;
          cancelled: number;
          completed: number;
          day: string;
          expected_revenue: number;
          no_show_revenue: number;
          no_shows: number;
          revenue: number;
        }[];
      };
      stats_multirange_minutes: { Args: { p_ranges: unknown }; Returns: number };
      stats_overdue_clients: {
        Args: Record<PropertyKey, never>;
        Returns: {
          basis: string;
          client_id: string;
          days_since: number;
          expected_interval_days: number;
          full_name: string;
          last_visit: string;
          marketing_consent: boolean;
          phone_e164: string;
          ratio: number;
          visits: number;
        }[];
      };
      stats_retention: {
        Args: Record<PropertyKey, never>;
        Returns: {
          clients: number;
          cohort: string;
          eligible_30: number;
          eligible_60: number;
          eligible_90: number;
          returned_30: number;
          returned_60: number;
          returned_90: number;
        }[];
      };
      stats_services: {
        Args: { p_from: string; p_to: string };
        Returns: {
          completed: number;
          name: string;
          revenue: number;
          service_id: string;
        }[];
      };
      stats_visit_rhythm: {
        Args: Record<PropertyKey, never>;
        Returns: {
          clients: number;
          median_days: number;
          p25_days: number;
          p75_days: number;
        }[];
      };
      stats_weekday_hour: {
        Args: { p_from: string; p_to: string };
        Returns: {
          appointments: number;
          available_minutes: number;
          booked_minutes: number;
          completed: number;
          days: number;
          hour: number;
          no_shows: number;
          revenue: number;
          weekday: number;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
