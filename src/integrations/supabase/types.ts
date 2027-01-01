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
      admin_action_log: {
        Row: {
          action: string
          actor_user_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
          reason: string
          target_id: string
          target_table: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          reason: string
          target_id: string
          target_table: string
        }
        Update: {
          action?: string
          actor_user_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          reason?: string
          target_id?: string
          target_table?: string
        }
        Relationships: []
      }
      feedback_messages: {
        Row: {
          admin_notes: string | null
          category: string
          created_at: string
          id: string
          message: string
          page_url: string | null
          sender_contact: string
          sender_name: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          category: string
          created_at?: string
          id?: string
          message: string
          page_url?: string | null
          sender_contact: string
          sender_name?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          admin_notes?: string | null
          category?: string
          created_at?: string
          id?: string
          message?: string
          page_url?: string | null
          sender_contact?: string
          sender_name?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      order_items: {
        Row: {
          id: string
          order_id: string
          product_id: string
          product_name: string
          quantity: number
          unit_price: number
          variant: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          order_id: string
          product_id: string
          product_name: string
          quantity: number
          unit_price: number
          variant?: string
        }
        Update: {
          id?: string
          order_id?: string
          product_id?: string
          product_name?: string
          quantity?: number
          unit_price?: number
          variant?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          created_at: string
          customer_name: string
          customer_phone: string
          delivery_address: string | null
          delivery_fee: number
          delivery_zone: string
          dispatch_note: string | null
          id: string
          order_number: string
          restocked_at: string | null
          status: string
          subtotal: number
          total: number
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_name: string
          customer_phone: string
          delivery_address?: string | null
          delivery_fee: number
          delivery_zone: string
          dispatch_note?: string | null
          id?: string
          order_number?: string
          restocked_at?: string | null
          status?: string
          subtotal: number
          total: number
          vendor_id: string
        }
        Update: {
          created_at?: string
          customer_name?: string
          customer_phone?: string
          delivery_address?: string | null
          delivery_fee?: number
          delivery_zone?: string
          dispatch_note?: string | null
          id?: string
          order_number?: string
          restocked_at?: string | null
          status?: string
          subtotal?: number
          total?: number
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_transactions: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          notes: string | null
          payment_channel: string
          plan_type: string
          reference: string
          status: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          id?: string
          notes?: string | null
          payment_channel?: string
          plan_type: string
          reference?: string
          status?: string
          vendor_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          notes?: string | null
          payment_channel?: string
          plan_type?: string
          reference?: string
          status?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_transactions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category: string
          compare_at_price: number | null
          created_at: string
          description: string
          id: string
          image_url: string
          images: string[]
          name: string
          price: number
          stock: number
          updated_at: string
          variants: NonNullable<Json>
          vendor_id: string
          visible: boolean
        }
        ComputedFields: never
        Insert: {
          category?: string
          compare_at_price?: number | null
          created_at?: string
          description?: string
          id?: string
          image_url?: string
          images?: string[]
          name: string
          price: number
          stock?: number
          updated_at?: string
          variants?: NonNullable<Json>
          vendor_id: string
          visible?: boolean
        }
        Update: {
          category?: string
          compare_at_price?: number | null
          created_at?: string
          description?: string
          id?: string
          image_url?: string
          images?: string[]
          name?: string
          price?: number
          stock?: number
          updated_at?: string
          variants?: NonNullable<Json>
          vendor_id?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "products_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string
          bank_account: string
          bank_account_name: string
          bank_name: string
          bio: string
          created_at: string
          delivery_zones: NonNullable<Json>
          id: string
          instagram_handle: string
          order_credits: number
          plan: string
          plan_expires_at: string | null
          store_active: boolean
          store_location: string | null
          store_name: string
          store_slug: string
          store_theme: string | null
          updated_at: string
          vendor_code: string | null
          whatsapp_phone: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string
          bank_account?: string
          bank_account_name?: string
          bank_name?: string
          bio?: string
          created_at?: string
          delivery_zones?: NonNullable<Json>
          id: string
          instagram_handle?: string
          order_credits?: number
          plan?: string
          plan_expires_at?: string | null
          store_active?: boolean
          store_location?: string | null
          store_name?: string
          store_slug: string
          store_theme?: string | null
          updated_at?: string
          vendor_code?: string | null
          whatsapp_phone?: string
        }
        Update: {
          avatar_url?: string
          bank_account?: string
          bank_account_name?: string
          bank_name?: string
          bio?: string
          created_at?: string
          delivery_zones?: NonNullable<Json>
          id?: string
          instagram_handle?: string
          order_credits?: number
          plan?: string
          plan_expires_at?: string | null
          store_active?: boolean
          store_location?: string | null
          store_name?: string
          store_slug?: string
          store_theme?: string | null
          updated_at?: string
          vendor_code?: string | null
          whatsapp_phone?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_adjust_vendor_credits: {
        Args: { p_delta: number; p_reason: string; p_vendor_id: string }
        Returns: Json
      }
      admin_get_dashboard_summary: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_review_upgrade: {
        Args: { p_approve: boolean; p_reason: string; p_transaction_id: string }
        Returns: Json
      }
      admin_update_order_status: {
        Args: { p_order_id: string; p_reason: string; p_status: string }
        Returns: Json
      }
      admin_update_vendor: {
        Args: {
          p_field: string
          p_reason: string
          p_value: Json
          p_vendor_id: string
        }
        Returns: Json
      }
      complete_paystack_upgrade: {
        Args: {
          p_notes?: string
          p_plan_type: string
          p_reference: string
          p_vendor_id: string
        }
        Returns: Json
      }
      get_public_order_tracking: {
        Args: { p_order_number: string }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_store_slug_closed: { Args: { p_slug: string }; Returns: boolean }
      place_store_order: {
        Args: {
          p_customer_name: string
          p_customer_phone: string
          p_delivery_address?: string
          p_delivery_zone: string
          p_items: Json
          p_vendor_id: string
        }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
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
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
