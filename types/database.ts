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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      assistance_requests: {
        Row: {
          created_at: string
          id: string
          kind: string
          message: string
          resolved_at: string | null
          restaurant_id: string
          status: string
          table_code: string
          table_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          message?: string
          resolved_at?: string | null
          restaurant_id: string
          status?: string
          table_code?: string
          table_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          message?: string
          resolved_at?: string | null
          restaurant_id?: string
          status?: string
          table_code?: string
          table_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assistance_requests_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistance_requests_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_payment_submissions: {
        Row: {
          admin_note: string
          amount_paise: number
          created_at: string
          customer_note: string
          id: string
          plan_id: string
          proof_url: string
          provisional_access_granted: boolean
          provisional_previous_subscription: Json | null
          restaurant_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          submitted_by: string
          updated_at: string
          utr_reference: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string
          amount_paise: number
          created_at?: string
          customer_note?: string
          id?: string
          plan_id: string
          proof_url?: string
          provisional_access_granted?: boolean
          provisional_previous_subscription?: Json | null
          restaurant_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_by: string
          updated_at?: string
          utr_reference: string
        }
        Update: {
          admin_note?: string
          amount_paise?: number
          created_at?: string
          customer_note?: string
          id?: string
          plan_id?: string
          proof_url?: string
          provisional_access_granted?: boolean
          provisional_previous_subscription?: Json | null
          restaurant_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_by?: string
          updated_at?: string
          utr_reference?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_payment_submissions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_payment_submissions_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          active: boolean
          address: string
          created_at: string
          id: string
          name: string
          phone: string
          restaurant_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string
          created_at?: string
          id?: string
          name: string
          phone?: string
          restaurant_id: string
        }
        Update: {
          active?: boolean
          address?: string
          created_at?: string
          id?: string
          name?: string
          phone?: string
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      cashier_cash_movements: {
        Row: {
          amount_paise: number
          cashier_user_id: string
          created_at: string
          id: string
          movement_type: string
          reason: string
          restaurant_id: string
          shift_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          cashier_user_id: string
          created_at?: string
          id?: string
          movement_type: string
          reason: string
          restaurant_id: string
          shift_id: string
        }
        Update: {
          amount_paise?: number
          cashier_user_id?: string
          created_at?: string
          id?: string
          movement_type?: string
          reason?: string
          restaurant_id?: string
          shift_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cashier_cash_movements_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cashier_cash_movements_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "cashier_shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      cashier_shifts: {
        Row: {
          cashier_user_id: string
          closed_at: string | null
          closing_cash_paise: number | null
          expected_cash_paise: number
          id: string
          notes: string
          opened_at: string
          opening_cash_paise: number
          restaurant_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          cashier_user_id: string
          closed_at?: string | null
          closing_cash_paise?: number | null
          expected_cash_paise?: number
          id?: string
          notes?: string
          opened_at?: string
          opening_cash_paise?: number
          restaurant_id: string
          status?: string
        }
        Update: {
          cashier_user_id?: string
          closed_at?: string | null
          closing_cash_paise?: number | null
          expected_cash_paise?: number
          id?: string
          notes?: string
          opened_at?: string
          opening_cash_paise?: number
          restaurant_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "cashier_shifts_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      coupons: {
        Row: {
          active: boolean
          code: string
          created_at: string
          expires_at: string | null
          id: string
          kind: string
          max_uses: number | null
          min_subtotal_paise: number
          restaurant_id: string
          used_count: number
          value: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          expires_at?: string | null
          id?: string
          kind?: string
          max_uses?: number | null
          min_subtotal_paise?: number
          restaurant_id: string
          used_count?: number
          value: number
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          kind?: string
          max_uses?: number | null
          min_subtotal_paise?: number
          restaurant_id?: string
          used_count?: number
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "coupons_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_feedback: {
        Row: {
          comment: string
          created_at: string
          id: string
          order_id: string | null
          rating: number
          restaurant_id: string
        }
        ComputedFields: never
        Insert: {
          comment?: string
          created_at?: string
          id?: string
          order_id?: string | null
          rating: number
          restaurant_id: string
        }
        Update: {
          comment?: string
          created_at?: string
          id?: string
          order_id?: string | null
          rating?: number
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_feedback_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_feedback_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      customization_groups: {
        Row: {
          allow_quantity: boolean
          created_at: string
          id: string
          kind: string
          max_qty: number
          max_select: number
          min_select: number
          name: string
          restaurant_id: string
          rule: Json | null
          sort: number
          translations: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          allow_quantity?: boolean
          created_at?: string
          id?: string
          kind?: string
          max_qty?: number
          max_select?: number
          min_select?: number
          name: string
          restaurant_id: string
          rule?: Json | null
          sort?: number
          translations?: NonNullable<Json>
        }
        Update: {
          allow_quantity?: boolean
          created_at?: string
          id?: string
          kind?: string
          max_qty?: number
          max_select?: number
          min_select?: number
          name?: string
          restaurant_id?: string
          rule?: Json | null
          sort?: number
          translations?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "customization_groups_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      customization_options: {
        Row: {
          available: boolean
          group_id: string
          id: string
          is_default: boolean
          layer: string | null
          name: string
          price_by_size: NonNullable<Json>
          price_paise: number
          restaurant_id: string
          sort: number
          translations: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          available?: boolean
          group_id: string
          id?: string
          is_default?: boolean
          layer?: string | null
          name: string
          price_by_size?: NonNullable<Json>
          price_paise?: number
          restaurant_id: string
          sort?: number
          translations?: NonNullable<Json>
        }
        Update: {
          available?: boolean
          group_id?: string
          id?: string
          is_default?: boolean
          layer?: string | null
          name?: string
          price_by_size?: NonNullable<Json>
          price_paise?: number
          restaurant_id?: string
          sort?: number
          translations?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "customization_options_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "customization_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customization_options_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_assignments: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          order_id: string
          restaurant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          order_id: string
          restaurant_id: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          order_id?: string
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          on_duty: boolean
          restaurant_id: string
          station_id: string | null
          title: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          on_duty?: boolean
          restaurant_id: string
          station_id?: string | null
          title?: string
          user_id?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          on_duty?: boolean
          restaurant_id?: string
          station_id?: string | null
          title?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "kitchen_stations"
            referencedColumns: ["id"]
          },
        ]
      }
      food_assets: {
        Row: {
          created_at: string
          filename: string
          id: string
          is_demo: boolean
          kind: string
          mime: string
          restaurant_id: string
          size: number
          storage_bucket: string | null
          storage_path: string
          thumbnail_path: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          filename: string
          id?: string
          is_demo?: boolean
          kind: string
          mime: string
          restaurant_id: string
          size?: number
          storage_bucket?: string | null
          storage_path: string
          thumbnail_path?: string | null
        }
        Update: {
          created_at?: string
          filename?: string
          id?: string
          is_demo?: boolean
          kind?: string
          mime?: string
          restaurant_id?: string
          size?: number
          storage_bucket?: string | null
          storage_path?: string
          thumbnail_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "food_assets_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          order_id: string
          p256dh: string
          restaurant_id: string
          updated_at: string
          user_agent: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          order_id: string
          p256dh: string
          restaurant_id: string
          updated_at?: string
          user_agent?: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          order_id?: string
          p256dh?: string
          restaurant_id?: string
          updated_at?: string
          user_agent?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_push_subscriptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_push_subscriptions_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_items: {
        Row: {
          active: boolean
          cost_per_unit_paise: number
          created_at: string
          id: string
          low_stock_at: number
          name: string
          restaurant_id: string
          stock: number
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          cost_per_unit_paise?: number
          created_at?: string
          id?: string
          low_stock_at?: number
          name: string
          restaurant_id: string
          stock?: number
          unit?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          cost_per_unit_paise?: number
          created_at?: string
          id?: string
          low_stock_at?: number
          name?: string
          restaurant_id?: string
          stock?: number
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_items_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          actor_user_id: string | null
          created_at: string
          delta: number
          id: string
          inventory_item_id: string
          movement_type: string
          order_id: string | null
          reason: string
          restaurant_id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          delta: number
          id?: string
          inventory_item_id: string
          movement_type?: string
          order_id?: string | null
          reason?: string
          restaurant_id: string
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          delta?: number
          id?: string
          inventory_item_id?: string
          movement_type?: string
          order_id?: string | null
          reason?: string
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_order_consumption: {
        Row: {
          order_id: string
          processed_at: string
          restaurant_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          order_id: string
          processed_at?: string
          restaurant_id: string
          status?: string
        }
        Update: {
          order_id?: string
          processed_at?: string
          restaurant_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_order_consumption_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_order_consumption_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      kitchen_order_items: {
        Row: {
          completed_at: string | null
          completed_by: string | null
          created_at: string
          id: string
          order_id: string
          order_item_id: string
          ready_at: string | null
          restaurant_id: string
          started_at: string | null
          station_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          id?: string
          order_id: string
          order_item_id: string
          ready_at?: string | null
          restaurant_id: string
          started_at?: string | null
          station_id: string
          status?: string
        }
        Update: {
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          id?: string
          order_id?: string
          order_item_id?: string
          ready_at?: string | null
          restaurant_id?: string
          started_at?: string | null
          station_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "kitchen_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kitchen_order_items_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kitchen_order_items_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kitchen_order_items_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "kitchen_stations"
            referencedColumns: ["id"]
          },
        ]
      }
      kitchen_station_staff: {
        Row: {
          assigned_by: string | null
          created_at: string
          id: string
          restaurant_id: string
          station_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          restaurant_id: string
          station_id: string
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          restaurant_id?: string
          station_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kitchen_station_staff_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kitchen_station_staff_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "kitchen_stations"
            referencedColumns: ["id"]
          },
        ]
      }
      kitchen_stations: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          restaurant_id: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          restaurant_id: string
          sort?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          restaurant_id?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "kitchen_stations_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_categories: {
        Row: {
          active: boolean
          available_from: string | null
          available_to: string | null
          created_at: string
          description: string
          id: string
          name: string
          restaurant_id: string
          sort: number
          station_id: string | null
          translations: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          available_from?: string | null
          available_to?: string | null
          created_at?: string
          description?: string
          id?: string
          name: string
          restaurant_id: string
          sort?: number
          station_id?: string | null
          translations?: NonNullable<Json>
        }
        Update: {
          active?: boolean
          available_from?: string | null
          available_to?: string | null
          created_at?: string
          description?: string
          id?: string
          name?: string
          restaurant_id?: string
          sort?: number
          station_id?: string | null
          translations?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "menu_categories_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_categories_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "kitchen_stations"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_customization_groups: {
        Row: {
          group_id: string
          id: string
          item_id: string
          restaurant_id: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          group_id: string
          id?: string
          item_id: string
          restaurant_id: string
          sort?: number
        }
        Update: {
          group_id?: string
          id?: string
          item_id?: string
          restaurant_id?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_customization_groups_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "customization_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_customization_groups_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_customization_groups_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_recipes: {
        Row: {
          created_at: string
          id: string
          inventory_item_id: string
          menu_item_id: string
          quantity_per_item: number
          restaurant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          inventory_item_id: string
          menu_item_id: string
          quantity_per_item: number
          restaurant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          inventory_item_id?: string
          menu_item_id?: string
          quantity_per_item?: number
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_recipes_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_recipes_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_recipes_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_variants: {
        Row: {
          available: boolean
          id: string
          is_default: boolean
          item_id: string
          name: string
          price_delta_paise: number
          restaurant_id: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          available?: boolean
          id?: string
          is_default?: boolean
          item_id: string
          name: string
          price_delta_paise?: number
          restaurant_id: string
          sort?: number
        }
        Update: {
          available?: boolean
          id?: string
          is_default?: boolean
          item_id?: string
          name?: string
          price_delta_paise?: number
          restaurant_id?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_variants_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_variants_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_items: {
        Row: {
          available: boolean
          available_from: string | null
          available_to: string | null
          base_price_paise: number
          category_id: string
          created_at: string
          custom_tags: string[]
          description: string
          featured: boolean
          food_preference: string
          id: string
          image_asset_id: string | null
          image_url: string | null
          ingredients: NonNullable<Json>
          model_asset_id: string | null
          name: string
          prep_minutes: number
          restaurant_id: string
          sort: number
          spice_level: string
          station_id: string | null
          translations: NonNullable<Json>
          visual: string
        }
        ComputedFields: never
        Insert: {
          available?: boolean
          available_from?: string | null
          available_to?: string | null
          base_price_paise?: number
          category_id: string
          created_at?: string
          custom_tags?: string[]
          description?: string
          featured?: boolean
          food_preference?: string
          id?: string
          image_asset_id?: string | null
          image_url?: string | null
          ingredients?: NonNullable<Json>
          model_asset_id?: string | null
          name: string
          prep_minutes?: number
          restaurant_id: string
          sort?: number
          spice_level?: string
          station_id?: string | null
          translations?: NonNullable<Json>
          visual?: string
        }
        Update: {
          available?: boolean
          available_from?: string | null
          available_to?: string | null
          base_price_paise?: number
          category_id?: string
          created_at?: string
          custom_tags?: string[]
          description?: string
          featured?: boolean
          food_preference?: string
          id?: string
          image_asset_id?: string | null
          image_url?: string | null
          ingredients?: NonNullable<Json>
          model_asset_id?: string | null
          name?: string
          prep_minutes?: number
          restaurant_id?: string
          sort?: number
          spice_level?: string
          station_id?: string | null
          translations?: NonNullable<Json>
          visual?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "menu_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_image_asset_id_fkey"
            columns: ["image_asset_id"]
            isOneToOne: false
            referencedRelation: "food_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_model_asset_id_fkey"
            columns: ["model_asset_id"]
            isOneToOne: false
            referencedRelation: "food_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "kitchen_stations"
            referencedColumns: ["id"]
          },
        ]
      }
      nfc_cards: {
        Row: {
          active: boolean
          created_at: string
          id: string
          label: string
          restaurant_id: string
          table_id: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          label?: string
          restaurant_id: string
          table_id?: string | null
          token: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          label?: string
          restaurant_id?: string
          table_id?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "nfc_cards_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nfc_cards_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_reads: {
        Row: {
          notification_id: number
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          notification_id: number
          read_at?: string
          user_id: string
        }
        Update: {
          notification_id?: number
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_reads_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          attempts: number
          body: string
          created_at: string
          delivered_at: string | null
          id: number
          order_id: string | null
          restaurant_id: string
          target_id: string | null
          target_type: string
          title: string
          type: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          body?: string
          created_at?: string
          delivered_at?: string | null
          id?: never
          order_id?: string | null
          restaurant_id: string
          target_id?: string | null
          target_type: string
          title: string
          type: string
        }
        Update: {
          attempts?: number
          body?: string
          created_at?: string
          delivered_at?: string | null
          id?: never
          order_id?: string | null
          restaurant_id?: string
          target_id?: string | null
          target_type?: string
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_item_customizations: {
        Row: {
          action: string
          group_name: string
          id: string
          option_id: string | null
          option_name: string
          order_item_id: string
          price_delta_paise: number
          quantity: number
          restaurant_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          group_name: string
          id?: string
          option_id?: string | null
          option_name: string
          order_item_id: string
          price_delta_paise?: number
          quantity?: number
          restaurant_id: string
        }
        Update: {
          action?: string
          group_name?: string
          id?: string
          option_id?: string | null
          option_name?: string
          order_item_id?: string
          price_delta_paise?: number
          quantity?: number
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_item_customizations_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_customizations_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_item_recipe_snapshots: {
        Row: {
          created_at: string
          id: string
          inventory_item_id: string
          order_id: string
          order_item_id: string
          quantity_per_item: number
          restaurant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          inventory_item_id: string
          order_id: string
          order_item_id: string
          quantity_per_item: number
          restaurant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          inventory_item_id?: string
          order_id?: string
          order_item_id?: string
          quantity_per_item?: number
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_item_recipe_snapshots_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_recipe_snapshots_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_recipe_snapshots_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_recipe_snapshots_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          id: string
          instructions: string
          line_total_paise: number
          menu_item_id: string | null
          name_snapshot: string
          order_id: string
          prep_minutes_snapshot: number
          quantity: number
          restaurant_id: string
          station_id: string | null
          station_name: string
          unit_cost_snapshot_paise: number
          unit_price_paise: number
          variant_name_snapshot: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          instructions?: string
          line_total_paise: number
          menu_item_id?: string | null
          name_snapshot: string
          order_id: string
          prep_minutes_snapshot?: number
          quantity: number
          restaurant_id: string
          station_id?: string | null
          station_name?: string
          unit_cost_snapshot_paise?: number
          unit_price_paise: number
          variant_name_snapshot?: string | null
        }
        Update: {
          id?: string
          instructions?: string
          line_total_paise?: number
          menu_item_id?: string | null
          name_snapshot?: string
          order_id?: string
          prep_minutes_snapshot?: number
          quantity?: number
          restaurant_id?: string
          station_id?: string | null
          station_name?: string
          unit_cost_snapshot_paise?: number
          unit_price_paise?: number
          variant_name_snapshot?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "kitchen_stations"
            referencedColumns: ["id"]
          },
        ]
      }
      order_status_history: {
        Row: {
          actor_name: string
          created_at: string
          from_status: string | null
          id: string
          note: string
          order_id: string
          restaurant_id: string
          to_status: string
        }
        ComputedFields: never
        Insert: {
          actor_name?: string
          created_at?: string
          from_status?: string | null
          id?: string
          note?: string
          order_id: string
          restaurant_id: string
          to_status: string
        }
        Update: {
          actor_name?: string
          created_at?: string
          from_status?: string | null
          id?: string
          note?: string
          order_id?: string
          restaurant_id?: string
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_status_history_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_status_history_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          ai_summary: string | null
          branch_id: string | null
          client_key: string
          confirmation_expires_at: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          coupon_code: string | null
          created_at: string
          currency: string
          customer_key: string | null
          customer_name: string | null
          customer_phone: string | null
          discount_paise: number
          fees_paise: number
          id: string
          language: string
          notes: string
          order_no: number
          order_type: string
          payment_method: string
          payment_status: string
          priority: boolean
          public_token: string
          restaurant_id: string
          service_charge_paise: number
          status: string
          subtotal_paise: number
          table_code: string
          table_id: string | null
          tax_paise: number
          total_paise: number
          updated_at: string
          whatsapp_bill_consent: boolean
        }
        ComputedFields: never
        Insert: {
          ai_summary?: string | null
          branch_id?: string | null
          client_key: string
          confirmation_expires_at?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          coupon_code?: string | null
          created_at?: string
          currency?: string
          customer_key?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount_paise?: number
          fees_paise?: number
          id?: string
          language?: string
          notes?: string
          order_no: number
          payment_method?: string
          payment_status?: string
          priority?: boolean
          public_token: string
          restaurant_id: string
          service_charge_paise?: number
          status?: string
          subtotal_paise: number
          table_code?: string
          table_id?: string | null
          tax_paise?: number
          total_paise: number
          updated_at?: string
          whatsapp_bill_consent?: boolean
        }
        Update: {
          ai_summary?: string | null
          branch_id?: string | null
          client_key?: string
          confirmation_expires_at?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          coupon_code?: string | null
          created_at?: string
          currency?: string
          customer_key?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount_paise?: number
          fees_paise?: number
          id?: string
          language?: string
          notes?: string
          order_no?: number
          payment_method?: string
          payment_status?: string
          priority?: boolean
          public_token?: string
          restaurant_id?: string
          service_charge_paise?: number
          status?: string
          subtotal_paise?: number
          table_code?: string
          table_id?: string | null
          tax_paise?: number
          total_paise?: number
          updated_at?: string
          whatsapp_bill_consent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_records: {
        Row: {
          amount_paise: number
          created_at: string
          currency: string
          external_ref: string | null
          id: string
          method: string
          order_id: string
          paid_at: string | null
          provider: string
          recorded_by: string | null
          restaurant_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          created_at?: string
          currency?: string
          external_ref?: string | null
          id?: string
          method: string
          order_id: string
          paid_at?: string | null
          provider?: string
          recorded_by?: string | null
          restaurant_id: string
          status?: string
        }
        Update: {
          amount_paise?: number
          created_at?: string
          currency?: string
          external_ref?: string | null
          id?: string
          method?: string
          order_id?: string
          paid_at?: string | null
          provider?: string
          recorded_by?: string | null
          restaurant_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_records_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_records_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_audit_logs: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          id: number
          metadata: NonNullable<Json>
          restaurant_id: string | null
          target_id: string | null
          target_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          id?: never
          metadata?: NonNullable<Json>
          restaurant_id?: string | null
          target_id?: string | null
          target_type: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          id?: never
          metadata?: NonNullable<Json>
          restaurant_id?: string | null
          target_id?: string | null
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_audit_logs_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_billing_settings: {
        Row: {
          id: boolean
          payment_instructions: string
          qr_image_url: string
          upi_id: string
          updated_at: string
          whatsapp_number: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          payment_instructions?: string
          qr_image_url?: string
          upi_id?: string
          updated_at?: string
          whatsapp_number?: string
        }
        Update: {
          id?: boolean
          payment_instructions?: string
          qr_image_url?: string
          upi_id?: string
          updated_at?: string
          whatsapp_number?: string
        }
        Relationships: []
      }
      platform_config: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          disabled_at: string | null
          display_name: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          disabled_at?: string | null
          display_name?: string
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          disabled_at?: string | null
          display_name?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          restaurant_id: string
          updated_at: string
          user_agent: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          restaurant_id: string
          updated_at?: string
          user_agent?: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          restaurant_id?: string
          updated_at?: string
          user_agent?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_invites: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          restaurant_id: string
          role: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          invited_by: string
          restaurant_id: string
          role: string
          token_hash: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          restaurant_id?: string
          role?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_invites_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_members: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          restaurant_id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          restaurant_id: string
          role: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          restaurant_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_members_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_settings: {
        Row: {
          auto_accept: boolean
          auto_discount_bps: number
          currency: string
          fee_label: string
          fee_paise: number
          new_order_sound: string
          online_provider: string
          ordering_enabled: boolean
          payment_methods: NonNullable<Json>
          restaurant_id: string
          service_charge_bps: number
          settings: NonNullable<Json>
          sound_enabled: boolean
          tax_label: string
          tax_rate_bps: number
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_accept?: boolean
          auto_discount_bps?: number
          currency?: string
          fee_label?: string
          fee_paise?: number
          new_order_sound?: string
          online_provider?: string
          ordering_enabled?: boolean
          payment_methods?: NonNullable<Json>
          restaurant_id: string
          service_charge_bps?: number
          settings?: NonNullable<Json>
          sound_enabled?: boolean
          tax_label?: string
          tax_rate_bps?: number
          timezone?: string
          updated_at?: string
        }
        Update: {
          auto_accept?: boolean
          auto_discount_bps?: number
          currency?: string
          fee_label?: string
          fee_paise?: number
          new_order_sound?: string
          online_provider?: string
          ordering_enabled?: boolean
          payment_methods?: NonNullable<Json>
          restaurant_id?: string
          service_charge_bps?: number
          settings?: NonNullable<Json>
          sound_enabled?: boolean
          tax_label?: string
          tax_rate_bps?: number
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_settings_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurants: {
        Row: {
          accent_color: string
          cover_asset_id: string | null
          created_at: string
          currency: string
          default_language: string
          guest_contact_updated_at: string | null
          google_review_url: string | null
          id: string
          languages: NonNullable<Json>
          legal_name: string
          logo_asset_id: string | null
          name: string
          owner_code: string
          plan_id: string | null
          primary_color: string
          primary_owner_user_id: string | null
          slug: string
          status: string
          tagline: string
          theme: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accent_color?: string
          cover_asset_id?: string | null
          created_at?: string
          currency?: string
          default_language?: string
          guest_contact_updated_at?: string | null
          google_review_url?: string | null
          id?: string
          languages?: NonNullable<Json>
          legal_name?: string
          logo_asset_id?: string | null
          name: string
          owner_code?: string
          plan_id?: string | null
          primary_color?: string
          primary_owner_user_id?: string | null
          slug: string
          status?: string
          tagline?: string
          theme?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          accent_color?: string
          cover_asset_id?: string | null
          created_at?: string
          currency?: string
          default_language?: string
          guest_contact_updated_at?: string | null
          google_review_url?: string | null
          id?: string
          languages?: NonNullable<Json>
          legal_name?: string
          logo_asset_id?: string | null
          name?: string
          owner_code?: string
          plan_id?: string | null
          primary_color?: string
          primary_owner_user_id?: string | null
          slug?: string
          status?: string
          tagline?: string
          theme?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurants_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plans: {
        Row: {
          billing_interval: string
          code: string
          created_at: string
          description: string
          features: NonNullable<Json>
          id: string
          is_active: boolean
          limits: NonNullable<Json>
          name: string
          price_paise: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_interval?: string
          code: string
          created_at?: string
          description?: string
          features?: NonNullable<Json>
          id?: string
          is_active?: boolean
          limits?: NonNullable<Json>
          name: string
          price_paise?: number
          updated_at?: string
        }
        Update: {
          billing_interval?: string
          code?: string
          created_at?: string
          description?: string
          features?: NonNullable<Json>
          id?: string
          is_active?: boolean
          limits?: NonNullable<Json>
          name?: string
          price_paise?: number
          updated_at?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          created_at: string
          current_period_end: string | null
          external_customer_id: string | null
          external_subscription_id: string | null
          id: string
          plan_id: string
          restaurant_id: string
          starts_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_period_end?: string | null
          external_customer_id?: string | null
          external_subscription_id?: string | null
          id?: string
          plan_id: string
          restaurant_id: string
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          current_period_end?: string | null
          external_customer_id?: string | null
          external_subscription_id?: string | null
          id?: string
          plan_id?: string
          restaurant_id?: string
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      support_requests: {
        Row: {
          created_at: string
          id: string
          message: string
          reply: string
          restaurant_id: string
          status: string
          subject: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          reply?: string
          restaurant_id: string
          status?: string
          subject: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          reply?: string
          restaurant_id?: string
          status?: string
          subject?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_requests_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      tables: {
        Row: {
          active: boolean
          branch_id: string
          code: string
          created_at: string
          id: string
          label: string
          restaurant_id: string
          seats: number
          service_status: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          branch_id: string
          code: string
          created_at?: string
          id?: string
          label?: string
          restaurant_id: string
          seats?: number
          service_status?: string
        }
        Update: {
          active?: boolean
          branch_id?: string
          code?: string
          created_at?: string
          id?: string
          label?: string
          restaurant_id?: string
          seats?: number
          service_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "tables_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tables_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_access_requests: {
        Row: {
          admin_note: string
          city: string
          created_at: string
          email: string
          id: string
          message: string
          name: string
          phone: string
          restaurant_name: string
          reviewed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string
          city?: string
          created_at?: string
          email: string
          id?: string
          message?: string
          name: string
          phone?: string
          restaurant_name: string
          reviewed_at?: string | null
          status?: string
        }
        Update: {
          admin_note?: string
          city?: string
          created_at?: string
          email?: string
          id?: string
          message?: string
          name?: string
          phone?: string
          restaurant_name?: string
          reviewed_at?: string | null
          status?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      cashier_close_shift: {
        Args: {
          p_counted_cash_paise: number
          p_notes?: string
          p_shift_id: string
        }
        Returns: Json
      }
      cashier_collect_payment: {
        Args: {
          p_amount_paise: number
          p_external_ref?: string
          p_method: string
          p_order_id: string
        }
        Returns: Json
      }
      cashier_create_pos_order: {
        Args: {
          p_branch_id: string
          p_client_key: string
          p_customer_name?: string
          p_customer_phone?: string
          p_items: Json
          p_notes?: string
          p_order_type: string
          p_restaurant_id: string
          p_table_code: string
        }
        Returns: Json
      }
      cashier_open_shift:
        | { Args: { p_opening_cash_paise?: number }; Returns: Json }
        | {
            Args: { p_opening_cash_paise?: number; p_restaurant_id: string }
            Returns: Json
          }
      cashier_record_cash_movement: {
        Args: {
          p_amount_paise: number
          p_movement_type: string
          p_reason: string
          p_shift_id: string
        }
        Returns: Json
      }
      create_billing_payment_submission: {
        Args: {
          p_customer_note?: string
          p_plan_id: string
          p_proof_url?: string
          p_utr_reference: string
        }
        Returns: string
      }
      create_public_assistance: {
        Args: {
          p_card_token: string
          p_kind: string
          p_message?: string
          p_slug: string
          p_table_code: string
        }
        Returns: Json
      }
      create_restaurant_workspace: { Args: { p_name: string }; Returns: Json }
      accept_restaurant_invitation: { Args: { p_token: string }; Returns: Json }
      get_public_restaurant_payment_profile: { Args: { p_slug: string }; Returns: Json }
      owner_save_restaurant_payment_profile: { Args: { p_restaurant_id: string; p_upi_id: string | null; p_qr_image_url: string | null; p_payment_instructions: string }; Returns: Json }
      get_restaurant_team_audit: { Args: { p_restaurant_id: string }; Returns: Json }
      staff_update_team_member: { Args: { p_restaurant_id: string; p_member_id: string; p_role?: string | null; p_is_active?: boolean | null }; Returns: Json }
      get_guest_order_status: {
        Args: { p_public_token: string }
        Returns: Json
      }
      get_inventory_movements: {
        Args: { p_restaurant_id: string }
        Returns: Json
      }
      get_my_billing_context: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_my_tapmenu_context: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_public_asset: {
        Args: { p_asset_id: string; p_thumbnail?: boolean }
        Returns: Json
      }
      get_public_menu: { Args: { p_slug: string }; Returns: Json }
      get_public_menu_unchecked: { Args: { p_slug: string }; Returns: Json }
      get_restaurant_team: { Args: { p_restaurant_id: string }; Returns: Json }
      place_guest_order:
        | {
            Args: {
              p_client_key: string
              p_items: Json
              p_language?: string
              p_notes?: string
              p_payment_method?: string
              p_slug: string
              p_table_code?: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_client_key: string
              p_coupon_code: string
              p_items: Json
              p_language: string
              p_notes: string
              p_payment_method: string
              p_slug: string
              p_table_code: string
            }
            Returns: Json
          }
      platform_list_admins: { Args: Record<PropertyKey, never>; Returns: Json }
      platform_manage_admin: {
        Args: { p_admin_note: string; p_email: string; p_is_admin: boolean }
        Returns: Json
      }
      platform_manage_subscription: {
        Args: {
          p_admin_note: string
          p_period_end: string | null
          p_plan_id: string
          p_restaurant_id: string
          p_status: string
        }
        Returns: Json
      }
      platform_review_billing_payment: {
        Args: {
          p_admin_note?: string
          p_decision: string
          p_submission_id: string
        }
        Returns: undefined
      }
      platform_set_restaurant_status: {
        Args: {
          p_admin_note: string
          p_restaurant_id: string
          p_status: string
        }
        Returns: Json
      }
      platform_upsert_plan: {
        Args: {
          p_code: string
          p_description: string
          p_features: Json
          p_id: string
          p_interval: string
          p_is_active: boolean
          p_limits: Json
          p_name: string
          p_price_paise: number
        }
        Returns: string
      }
      quote_public_coupon: {
        Args: { p_code: string; p_slug: string; p_subtotal: number }
        Returns: Json
      }
      register_guest_order_push: {
        Args: {
          p_auth: string
          p_endpoint: string
          p_p256dh: string
          p_public_token: string
          p_user_agent?: string
        }
        Returns: Json
      }
      register_tapmenu_username: {
        Args: {
          p_account_type: string
          p_restaurant_id: string
          p_user_id: string
          p_username: string
        }
        Returns: undefined
      }
      resolve_public_table: {
        Args: { p_card_token?: string; p_slug: string; p_table_code?: string }
        Returns: Json
      }
      save_guest_order_contact: {
        Args: {
          p_customer_name: string
          p_customer_phone: string
          p_public_token: string
          p_whatsapp_bill_consent?: boolean
        }
        Returns: Json
      }
      seed_starter_menu: { Args: { p_restaurant_id: string }; Returns: Json }
      staff_add_item_to_table_order: {
        Args: {
          p_menu_item_id: string
          p_order_id: string
          p_quantity?: number
        }
        Returns: Json
      }
      staff_add_water_bottle_to_table_order: {
        Args: { p_order_id: string; p_price_paise: number; p_quantity?: number }
        Returns: Json
      }
      staff_adjust_inventory: {
        Args: { p_delta: number; p_item_id: string; p_reason?: string }
        Returns: Json
      }
      staff_assign_kitchen_station: {
        Args: { p_assigned: boolean; p_station_id: string; p_user_id: string }
        Returns: Json
      }
      staff_assign_order: {
        Args: { p_employee_id: string; p_order_id: string }
        Returns: Json
      }
      staff_change_kitchen_item_status: {
        Args: { p_order_item_id: string; p_to_status: string }
        Returns: Json
      }
      staff_change_kitchen_status: {
        Args: { p_order_id: string; p_station_id: string; p_to_status: string }
        Returns: Json
      }
      staff_change_order_status: {
        Args: { p_note?: string; p_order_id: string; p_to_status: string }
        Returns: Json
      }
      staff_confirm_guest_order: {
        Args: { p_accept: boolean; p_order_id: string; p_reason?: string }
        Returns: Json
      }
      staff_expire_pending_guest_orders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      staff_get_kitchen_history: {
        Args: { p_limit?: number; p_station_id: string }
        Returns: Json
      }
      staff_get_my_kitchen_station_context: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      staff_list_kitchen_station_assignments: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      staff_mark_order_paid: { Args: { p_order_id: string }; Returns: Json }
      staff_place_table_order: {
        Args: { p_items: Json; p_notes?: string; p_table_code: string }
        Returns: Json
      }
      staff_resolve_assistance_request: {
        Args: { p_request_id: string; p_resolved?: boolean }
        Returns: Json
      }
      staff_save_menu_recipe: {
        Args: { p_ingredients: Json; p_menu_item_id: string }
        Returns: Json
      }
      staff_save_order_summary: {
        Args: { p_order_id: string; p_summary: string }
        Returns: Json
      }
      staff_set_assistance_request_status: {
        Args: { p_request_id: string; p_status: string }
        Returns: Json
      }
      staff_set_order_priority: {
        Args: { p_order_id: string; p_priority: boolean }
        Returns: Json
      }
      staff_sync_kitchen_order_items: {
        Args: { p_order_id: string }
        Returns: Json
      }
      submit_guest_feedback: {
        Args: { p_comment?: string; p_public_token: string; p_rating: number }
        Returns: Json
      }
      tapmenu_get_push_secrets: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
