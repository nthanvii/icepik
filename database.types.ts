export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      map_removals: {
        Row: { sighting_id: string };
        ComputedFields: never;
        Insert: { sighting_id: string };
        Update: { sighting_id?: string };
        Relationships: [];
      };
      profiles: {
        Row: {
          created_at: string;
          id: string;
          post_limit_count: number;
          post_limit_hour: string | null;
          sightings_posted: number;
          votes_cast: number;
          blocked_until: string | null;
        };
        ComputedFields: "blocked_until";
        Insert: {
          created_at?: string;
          id: string;
          post_limit_count?: number;
          post_limit_hour?: string | null;
          sightings_posted?: number;
          votes_cast?: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          post_limit_count?: number;
          post_limit_hour?: string | null;
          sightings_posted?: number;
          votes_cast?: number;
        };
        Relationships: [];
      };
      recovery_keys: {
        Row: {
          key_hash: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          key_hash: string;
          user_id: string;
        };
        Update: {
          key_hash?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recovery_keys_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      sighting_photos: {
        Row: {
          height: number;
          id: string;
          position: number;
          ready: boolean;
          sighting_id: string;
          width: number;
        };
        ComputedFields: never;
        Insert: {
          height: number;
          id?: string;
          position: number;
          ready?: boolean;
          sighting_id: string;
          width: number;
        };
        Update: {
          height?: number;
          id?: string;
          position?: number;
          ready?: boolean;
          sighting_id?: string;
          width?: number;
        };
        Relationships: [
          {
            foreignKeyName: "sighting_photos_sighting_id_fkey";
            columns: ["sighting_id"];
            isOneToOne: false;
            referencedRelation: "sightings";
            referencedColumns: ["id"];
          },
        ];
      };
      sighting_reporters: {
        Row: {
          reporter_id: string;
          sighting_id: string;
        };
        ComputedFields: never;
        Insert: {
          reporter_id: string;
          sighting_id: string;
        };
        Update: {
          reporter_id?: string;
          sighting_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sighting_reporters_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sighting_reporters_sighting_id_fkey";
            columns: ["sighting_id"];
            isOneToOne: true;
            referencedRelation: "sightings";
            referencedColumns: ["id"];
          },
        ];
      };
      sighting_votes: {
        Row: {
          sighting_id: string;
          vote: Database["public"]["Enums"]["vote_type"];
          voter_id: string;
        };
        ComputedFields: never;
        Insert: {
          sighting_id: string;
          vote: Database["public"]["Enums"]["vote_type"];
          voter_id: string;
        };
        Update: {
          sighting_id?: string;
          vote?: Database["public"]["Enums"]["vote_type"];
          voter_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sighting_votes_sighting_id_fkey";
            columns: ["sighting_id"];
            isOneToOne: false;
            referencedRelation: "sightings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sighting_votes_voter_id_fkey";
            columns: ["voter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      sightings: {
        Row: {
          agent_count: number | null;
          category: Database["public"]["Enums"]["sighting_category"];
          confirm_count: number;
          created_at: string;
          description: string | null;
          dispute_count: number;
          expires_at: string;
          hidden: number;
          id: string;
          lat: number;
          lng: number;
          location_label: string | null;
          photo_count: number;
          vehicle_count: number | null;
          verification_score: number | null;
          verification_status: string | null;
        };
        ComputedFields: never;
        Insert: {
          agent_count?: number | null;
          category?: Database["public"]["Enums"]["sighting_category"];
          confirm_count?: number;
          created_at?: string;
          description?: string | null;
          dispute_count?: number;
          expires_at?: string;
          hidden?: number;
          id?: string;
          lat: number;
          lng: number;
          location_label?: string | null;
          photo_count?: number;
          vehicle_count?: number | null;
          verification_score?: never;
          verification_status?: never;
        };
        Update: {
          agent_count?: number | null;
          category?: Database["public"]["Enums"]["sighting_category"];
          confirm_count?: number;
          created_at?: string;
          description?: string | null;
          dispute_count?: number;
          expires_at?: string;
          hidden?: number;
          id?: string;
          lat?: number;
          lng?: number;
          location_label?: string | null;
          photo_count?: number;
          vehicle_count?: number | null;
          verification_score?: never;
          verification_status?: never;
        };
        Relationships: [];
      };
      sighting_translations: {
        Row: { asked_at: string | null; language: string; sighting_id: string; translated: string | null };
        ComputedFields: never;
        Insert: { asked_at?: string | null; language: string; sighting_id: string; translated?: string | null };
        Update: { asked_at?: string | null; language?: string; sighting_id?: string; translated?: string | null };
        Relationships: [
          {
            foreignKeyName: "sighting_translations_sighting_id_fkey";
            columns: ["sighting_id"];
            isOneToOne: false;
            referencedRelation: "sightings";
            referencedColumns: ["id"];
          },
        ];
      };
      translation_usage: {
        Row: { characters_used: number; utc_day: string };
        ComputedFields: never;
        Insert: { characters_used: number; utc_day: string };
        Update: { characters_used?: number; utc_day?: string };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      block_auth_emails: { Args: { event: Json }; Returns: Json };
      check_recovery_key: { Args: { p_key: string; p_username: string }; Returns: string };
      create_recovery_key: { Args: Record<PropertyKey, never>; Returns: string };
      delete_my_account: { Args: Record<PropertyKey, never>; Returns: undefined };
      delete_my_sighting: { Args: { target_sighting_id: string }; Returns: undefined };
      distance_m: {
        Args: { lat1: number; lat2: number; lng1: number; lng2: number };
        Returns: number;
      };
      has_recovery_key: { Args: Record<PropertyKey, never>; Returns: boolean };
      lifted_dates: { Args: Record<PropertyKey, never>; Returns: string[] };
      marker_is_set: { Args: { p_session: string }; Returns: undefined };
      mod_act: {
        Args: {
          p_action: string;
          p_authenticator_data: string | null;
          p_challenge: string | null;
          p_choices: Json;
          p_client_data: string | null;
          p_handle: string;
          p_session: string;
          p_signature: string | null;
          p_site_key: string;
        };
        Returns: Json;
      };
      mod_alive: { Args: { p_session: string; p_site_key: string }; Returns: Json };
      mod_challenge: {
        Args: {
          p_action: string;
          p_choices: Json;
          p_handle: string | null;
          p_session: string | null;
          p_site_key: string;
        };
        Returns: Json;
      };
      mod_end: {
        Args: { p_lock: boolean; p_lock_key: string | null; p_session: string | null; p_site_key: string };
        Returns: Json;
      };
      mod_login: {
        Args: {
          p_authenticator_data: string;
          p_challenge: string;
          p_client_data: string;
          p_name: string;
          p_password: string;
          p_setup_code: string | null;
          p_signature: string | null;
          p_site_key: string;
        };
        Returns: Json;
      };
      mod_photo: { Args: { p_photo: string; p_session: string; p_site_key: string }; Returns: Json };
      mod_read: { Args: { p_list: string; p_session: string; p_site_key: string }; Returns: Json };
      photo_upload_failed: { Args: { p_photo_id: string }; Returns: undefined };
      photo_uploaded: {
        Args: { p_photo_id: string };
        Returns: {
          agent_count: number | null;
          category: Database["public"]["Enums"]["sighting_category"];
          confirm_count: number;
          created_at: string;
          description: string | null;
          dispute_count: number;
          expires_at: string;
          hidden: number;
          id: string;
          lat: number;
          lng: number;
          location_label: string | null;
          photo_count: number;
          vehicle_count: number | null;
          verification_score: number | null;
          verification_status: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "sightings";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      photos_to_delete: { Args: Record<PropertyKey, never>; Returns: string[] };
      purge_disputed_photos: { Args: Record<PropertyKey, never>; Returns: undefined };
      purge_expired_links: { Args: Record<PropertyKey, never>; Returns: undefined };
      purge_translations: { Args: Record<PropertyKey, never>; Returns: undefined };
      push_cell: { Args: { p_lat: number; p_lng: number }; Returns: number };
      push_clean_cells: { Args: { p_cells: number[] }; Returns: number[] };
      push_create: {
        Args: { p_auth: string; p_cells: number[]; p_endpoint: string; p_p256dh: string; p_secret: string };
        Returns: string;
      };
      push_delete: { Args: { p_id: string; p_secret: string }; Returns: boolean };
      push_drop: { Args: { p_ids: string[] }; Returns: undefined };
      push_purge: { Args: Record<PropertyKey, never>; Returns: undefined };
      push_targets: {
        Args: { p_after: string | null; p_lat: number; p_limit: number; p_lng: number };
        Returns: { auth: string; endpoint: string; id: string; p256dh: string }[];
      };
      push_update: {
        Args: {
          p_auth?: string;
          p_cells?: number[];
          p_endpoint?: string;
          p_id: string;
          p_p256dh?: string;
          p_secret: string;
        };
        Returns: boolean;
      };
      push_vapid_get: { Args: { p_origin: string; p_public_key: string; p_subject: string }; Returns: string };
      push_vapid_put: {
        Args: { p_expires_at: string; p_header: string; p_origin: string; p_public_key: string; p_subject: string };
        Returns: undefined;
      };
      replace_recovery_key: { Args: { p_user_id: string }; Returns: string };
      signed_in_with_password_recently: { Args: Record<PropertyKey, never>; Returns: boolean };
      request_photo_purge: { Args: Record<PropertyKey, never>; Returns: undefined };
      reserve_sighting_photo: {
        Args: { photo_height: number; photo_width: number; target_sighting_id: string };
        Returns: string;
      };
      start_translation: {
        Args: { p_language: string; p_limit: number; p_sighting_id: string };
        Returns: { original: string | null; state: string; ticket: string | null; translated: string | null }[];
      };
      finish_translation: {
        Args: {
          p_answered: boolean;
          p_language: string;
          p_sighting_id: string;
          p_ticket: string;
          p_translated: string | null;
        };
        Returns: undefined;
      };
      sighting_photo: {
        Args: { photo_position: number; target_sighting_id: string };
        Returns: { height: number; id: string; width: number }[];
      };
      vote_on_sighting: {
        Args: {
          my_lat: number;
          my_lng: number;
          my_vote: Database["public"]["Enums"]["vote_type"];
          target_sighting_id: string;
        };
        Returns: {
          agent_count: number | null;
          category: Database["public"]["Enums"]["sighting_category"];
          confirm_count: number;
          created_at: string;
          description: string | null;
          dispute_count: number;
          expires_at: string;
          hidden: number;
          id: string;
          lat: number;
          lng: number;
          location_label: string | null;
          photo_count: number;
          vehicle_count: number | null;
          verification_score: number | null;
          verification_status: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "sightings";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
    };
    Enums: {
      sighting_category: "patrol" | "vehicle" | "checkpoint" | "raid" | "other";
      vote_type: "confirm" | "dispute";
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
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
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
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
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
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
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
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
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
    Enums: {
      sighting_category: ["patrol", "vehicle", "checkpoint", "raid", "other"],
      vote_type: ["confirm", "dispute"],
    },
  },
} as const;
