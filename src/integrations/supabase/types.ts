export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      ai_usage_events: {
        Row: {
          cached_tokens: number
          completion_tokens: number
          created_at: string
          credits: number
          feature: string
          file_name: string
          id: string
          model: string
          prompt_tokens: number
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cached_tokens?: number
          completion_tokens?: number
          created_at?: string
          credits?: number
          feature?: string
          file_name?: string
          id?: string
          model?: string
          prompt_tokens?: number
          status?: string
          user_id?: string | null
        }
        Update: {
          cached_tokens?: number
          completion_tokens?: number
          created_at?: string
          credits?: number
          feature?: string
          file_name?: string
          id?: string
          model?: string
          prompt_tokens?: number
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      cloud_documents: {
        Row: {
          created_at: string
          customer_name: string
          data: NonNullable<Json>
          deleted_at: string | null
          document_date: string
          id: string
          owner_id: string
          pdf_settings: NonNullable<Json>
          serial_number: string
          total: number
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_name: string
          data: NonNullable<Json>
          deleted_at?: string | null
          document_date: string
          id: string
          owner_id: string
          pdf_settings: NonNullable<Json>
          serial_number: string
          total?: number
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          customer_name?: string
          data?: NonNullable<Json>
          deleted_at?: string | null
          document_date?: string
          id?: string
          owner_id?: string
          pdf_settings?: NonNullable<Json>
          serial_number?: string
          total?: number
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      document_sequences: {
        Row: {
          document_type: string
          next_value: number
        }
        ComputedFields: never
        Insert: {
          document_type: string
          next_value?: number
        }
        Update: {
          document_type?: string
          next_value?: number
        }
        Relationships: []
      }
      document_serial_registry: {
        Row: {
          assigned_at: string
          document_type: string
          original_document_id: string
          owner_id: string
          serial_number: string
          status: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          document_type: string
          original_document_id: string
          owner_id: string
          serial_number: string
          status?: string
        }
        Update: {
          assigned_at?: string
          document_type?: string
          original_document_id?: string
          owner_id?: string
          serial_number?: string
          status?: string
        }
        Relationships: []
      }
      profit_loss_records: {
        Row: {
          costs: number[]
          created_at: string
          customer_name: string
          deleted_at: string | null
          id: string
          invoice_amount: number
          invoice_date: string
          invoice_number: string
          po_number: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          costs: number[]
          created_at?: string
          customer_name: string
          deleted_at?: string | null
          id: string
          invoice_amount: number
          invoice_date: string
          invoice_number: string
          po_number?: string
          updated_at?: string
        }
        Update: {
          costs?: number[]
          created_at?: string
          customer_name?: string
          deleted_at?: string | null
          id?: string
          invoice_amount?: number
          invoice_date?: string
          invoice_number?: string
          po_number?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      workspace_members: {
        Row: {
          decided_at: string | null
          decided_by: string | null
          email: string
          requested_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string | null
          decided_by?: string | null
          email?: string
          requested_at?: string
          status?: string
          user_id: string
        }
        Update: {
          decided_at?: string | null
          decided_by?: string | null
          email?: string
          requested_at?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      delete_cloud_document: { Args: { p_id: string }; Returns: undefined }
      document_number_label: {
        Args: { p_type: string; p_value: number }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_approved_member: { Args: { _user_id: string }; Returns: boolean }
      list_public_document_history: {
        Args: { p_offset?: number }
        Returns: {
          document_date: string
          document_type: string
          serial_number: string
        }[]
      }
      migrate_local_documents: {
        Args: { p_documents: Json; p_settings: Json }
        Returns: number
      }
      my_workspace_access: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          is_owner: boolean
          status: string
        }[]
      }
      next_document_number: { Args: { p_type: string }; Returns: string }
      owner_list_ai_usage: {
        Args: { p_limit?: number }
        Returns: {
          completion_tokens: number
          created_at: string
          credits: number
          email: string
          file_name: string
          id: string
          model: string
          prompt_tokens: number
          status: string
        }[]
      }
      owner_list_members: {
        Args: Record<PropertyKey, never>
        Returns: {
          decided_at: string
          email: string
          is_owner: boolean
          requested_at: string
          status: string
          user_id: string
        }[]
      }
      owner_set_member_status: {
        Args: { p_status: string; p_user_id: string }
        Returns: undefined
      }
      owner_usage_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      require_approved_member: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      save_cloud_document: {
        Args: {
          p_automatic?: boolean
          p_document: Json
          p_legacy?: boolean
          p_settings: Json
        }
        Returns: Json
      }
    }
    Enums: {
      app_role: "owner" | "member"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["owner", "member"],
    },
  },
} as const
