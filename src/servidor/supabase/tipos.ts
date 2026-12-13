export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      clientes: {
        Row: {
          correo: string;
          creado_en: string;
          emisor_id: string;
          id: string;
          nombre: string;
          numero_identificacion: string;
          otras_senas: string | null;
          tipo_identificacion: string;
        };
        ComputedFields: never;
        Insert: {
          correo: string;
          creado_en?: string;
          emisor_id?: string;
          id?: string;
          nombre: string;
          numero_identificacion: string;
          otras_senas?: string | null;
          tipo_identificacion?: string;
        };
        Update: {
          correo?: string;
          creado_en?: string;
          emisor_id?: string;
          id?: string;
          nombre?: string;
          numero_identificacion?: string;
          otras_senas?: string | null;
          tipo_identificacion?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clientes_emisor_id_fkey";
            columns: ["emisor_id"];
            isOneToOne: false;
            referencedRelation: "emisores";
            referencedColumns: ["id"];
          },
        ];
      };
      credenciales_hacienda: {
        Row: {
          ambiente: string;
          certificado_vence_en: string;
          contrasena: string;
          emisor_id: string;
          llave: string;
          pin: string;
          usuario: string;
        };
        ComputedFields: never;
        Insert: {
          ambiente: string;
          certificado_vence_en: string;
          contrasena: string;
          emisor_id: string;
          llave: string;
          pin: string;
          usuario: string;
        };
        Update: {
          ambiente?: string;
          certificado_vence_en?: string;
          contrasena?: string;
          emisor_id?: string;
          llave?: string;
          pin?: string;
          usuario?: string;
        };
        Relationships: [
          {
            foreignKeyName: "credenciales_hacienda_emisor_id_fkey";
            columns: ["emisor_id"];
            isOneToOne: false;
            referencedRelation: "emisores";
            referencedColumns: ["id"];
          },
        ];
      };
      emisores: {
        Row: {
          actividad_economica: string;
          ambiente: string;
          correo: string;
          creado_en: string;
          id: string;
          nombre: string;
          numero_identificacion: string;
          sucursal: string;
          terminal: string;
          tipo_identificacion: string;
          usuario_id: string;
        };
        ComputedFields: never;
        Insert: {
          actividad_economica: string;
          ambiente?: string;
          correo: string;
          creado_en?: string;
          id?: string;
          nombre: string;
          numero_identificacion: string;
          sucursal?: string;
          terminal?: string;
          tipo_identificacion: string;
          usuario_id: string;
        };
        Update: {
          actividad_economica?: string;
          ambiente?: string;
          correo?: string;
          creado_en?: string;
          id?: string;
          nombre?: string;
          numero_identificacion?: string;
          sucursal?: string;
          terminal?: string;
          tipo_identificacion?: string;
          usuario_id?: string;
        };
        Relationships: [];
      };
      recepciones_simuladas: {
        Row: {
          clave: string;
          emisor_id: string;
          recibido_en: string;
          xml: string;
        };
        ComputedFields: never;
        Insert: {
          clave: string;
          emisor_id: string;
          recibido_en: string;
          xml: string;
        };
        Update: {
          clave?: string;
          emisor_id?: string;
          recibido_en?: string;
          xml?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recepciones_simuladas_emisor_id_fkey";
            columns: ["emisor_id"];
            isOneToOne: false;
            referencedRelation: "emisores";
            referencedColumns: ["id"];
          },
        ];
      };
      servicios: {
        Row: {
          codigo_cabys: string;
          creado_en: string;
          descripcion_cabys: string;
          detalle: string;
          emisor_id: string;
          id: string;
          moneda: string;
          precio_unitario: number;
          unidad_medida: string;
        };
        ComputedFields: never;
        Insert: {
          codigo_cabys: string;
          creado_en?: string;
          descripcion_cabys: string;
          detalle: string;
          emisor_id?: string;
          id?: string;
          moneda: string;
          precio_unitario: number;
          unidad_medida: string;
        };
        Update: {
          codigo_cabys?: string;
          creado_en?: string;
          descripcion_cabys?: string;
          detalle?: string;
          emisor_id?: string;
          id?: string;
          moneda?: string;
          precio_unitario?: number;
          unidad_medida?: string;
        };
        Relationships: [
          {
            foreignKeyName: "servicios_emisor_id_fkey";
            columns: ["emisor_id"];
            isOneToOne: false;
            referencedRelation: "emisores";
            referencedColumns: ["id"];
          },
        ];
      };
      tipos_cambio: {
        Row: {
          compra: number | null;
          emisor_id: string | null;
          fecha: string;
          fuente: string;
          id: string;
          venta: number;
        };
        ComputedFields: never;
        Insert: {
          compra?: number | null;
          emisor_id?: string | null;
          fecha: string;
          fuente: string;
          id?: string;
          venta: number;
        };
        Update: {
          compra?: number | null;
          emisor_id?: string | null;
          fecha?: string;
          fuente?: string;
          id?: string;
          venta?: number;
        };
        Relationships: [
          {
            foreignKeyName: "tipos_cambio_emisor_id_fkey";
            columns: ["emisor_id"];
            isOneToOne: false;
            referencedRelation: "emisores";
            referencedColumns: ["id"];
          },
        ];
      };
      trabajos: {
        Row: {
          comprobante_id: string | null;
          creado_en: string;
          estado: string;
          id: string;
          intentos: number;
          max_intentos: number;
          proximo_intento: string;
          tipo: string;
          tomado_hasta: string | null;
          ultimo_error: string | null;
        };
        ComputedFields: never;
        Insert: {
          comprobante_id?: string | null;
          creado_en?: string;
          estado?: string;
          id?: string;
          intentos?: number;
          max_intentos?: number;
          proximo_intento?: string;
          tipo: string;
          tomado_hasta?: string | null;
          ultimo_error?: string | null;
        };
        Update: {
          comprobante_id?: string | null;
          creado_en?: string;
          estado?: string;
          id?: string;
          intentos?: number;
          max_intentos?: number;
          proximo_intento?: string;
          tipo?: string;
          tomado_hasta?: string | null;
          ultimo_error?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      cerrar_trabajo: {
        Args: { p_id: string; p_intento: number };
        Returns: boolean;
      };
      emisor_actual: { Args: Record<PropertyKey, never>; Returns: string };
      llamar_al_procesador: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      reprogramar_trabajo: {
        Args: {
          p_error: string;
          p_espera_segundos: number;
          p_id: string;
          p_intento: number;
        };
        Returns: string;
      };
      tomar_trabajos: {
        Args: { p_limite?: number };
        Returns: {
          comprobante_id: string | null;
          creado_en: string;
          estado: string;
          id: string;
          intentos: number;
          max_intentos: number;
          proximo_intento: string;
          tipo: string;
          tomado_hasta: string | null;
          ultimo_error: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "trabajos";
          isOneToOne: false;
          isSetofReturn: true;
        };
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

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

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
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
