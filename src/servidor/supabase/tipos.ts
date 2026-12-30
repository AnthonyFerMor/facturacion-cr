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
      comprobantes: {
        Row: {
          ambiente: string | null;
          clave: string | null;
          cliente_id: string;
          codigo_seguridad: string | null;
          consecutivo: string | null;
          creado_en: string;
          emisor_actividad_economica: string | null;
          emisor_codigo_postal: string | null;
          emisor_correo: string | null;
          emisor_id: string;
          emisor_nombre: string | null;
          emisor_numero_identificacion: string | null;
          emisor_otras_senas: string | null;
          emisor_tipo_identificacion: string | null;
          estado: string;
          fecha_emision: string | null;
          id: string;
          mensaje: string | null;
          moneda: string;
          receptor_correo: string | null;
          receptor_nombre: string | null;
          receptor_numero_identificacion: string | null;
          receptor_otras_senas: string | null;
          receptor_tipo_identificacion: string | null;
          referencia_id: string | null;
          situacion: string;
          tipo: string;
          tipo_cambio: number | null;
          total_comprobante: number | null;
          total_exento: number | null;
          total_impuesto: number | null;
          total_serv_exentos: number | null;
          total_venta: number | null;
          total_venta_neta: number | null;
        };
        ComputedFields: never;
        Insert: {
          ambiente?: string | null;
          clave?: string | null;
          cliente_id: string;
          codigo_seguridad?: string | null;
          consecutivo?: string | null;
          creado_en?: string;
          emisor_actividad_economica?: string | null;
          emisor_codigo_postal?: string | null;
          emisor_correo?: string | null;
          emisor_id?: string;
          emisor_nombre?: string | null;
          emisor_numero_identificacion?: string | null;
          emisor_otras_senas?: string | null;
          emisor_tipo_identificacion?: string | null;
          estado?: string;
          fecha_emision?: string | null;
          id?: string;
          mensaje?: string | null;
          moneda?: string;
          receptor_correo?: string | null;
          receptor_nombre?: string | null;
          receptor_numero_identificacion?: string | null;
          receptor_otras_senas?: string | null;
          receptor_tipo_identificacion?: string | null;
          referencia_id?: string | null;
          situacion?: string;
          tipo?: string;
          tipo_cambio?: number | null;
          total_comprobante?: number | null;
          total_exento?: number | null;
          total_impuesto?: number | null;
          total_serv_exentos?: number | null;
          total_venta?: number | null;
          total_venta_neta?: number | null;
        };
        Update: {
          ambiente?: string | null;
          clave?: string | null;
          cliente_id?: string;
          codigo_seguridad?: string | null;
          consecutivo?: string | null;
          creado_en?: string;
          emisor_actividad_economica?: string | null;
          emisor_codigo_postal?: string | null;
          emisor_correo?: string | null;
          emisor_id?: string;
          emisor_nombre?: string | null;
          emisor_numero_identificacion?: string | null;
          emisor_otras_senas?: string | null;
          emisor_tipo_identificacion?: string | null;
          estado?: string;
          fecha_emision?: string | null;
          id?: string;
          mensaje?: string | null;
          moneda?: string;
          receptor_correo?: string | null;
          receptor_nombre?: string | null;
          receptor_numero_identificacion?: string | null;
          receptor_otras_senas?: string | null;
          receptor_tipo_identificacion?: string | null;
          referencia_id?: string | null;
          situacion?: string;
          tipo?: string;
          tipo_cambio?: number | null;
          total_comprobante?: number | null;
          total_exento?: number | null;
          total_impuesto?: number | null;
          total_serv_exentos?: number | null;
          total_venta?: number | null;
          total_venta_neta?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "comprobantes_cliente_del_emisor_fkey";
            columns: ["cliente_id", "emisor_id"];
            isOneToOne: false;
            referencedRelation: "clientes";
            referencedColumns: ["id", "emisor_id"];
          },
          {
            foreignKeyName: "comprobantes_emisor_id_fkey";
            columns: ["emisor_id"];
            isOneToOne: false;
            referencedRelation: "emisores";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comprobantes_referencia_id_fkey";
            columns: ["referencia_id"];
            isOneToOne: false;
            referencedRelation: "comprobantes";
            referencedColumns: ["id"];
          },
        ];
      };
      consecutivos: {
        Row: {
          ambiente: string;
          emisor_id: string;
          sucursal: string;
          terminal: string;
          tipo: string;
          ultimo_numero: number;
        };
        ComputedFields: never;
        Insert: {
          ambiente: string;
          emisor_id: string;
          sucursal: string;
          terminal: string;
          tipo: string;
          ultimo_numero: number;
        };
        Update: {
          ambiente?: string;
          emisor_id?: string;
          sucursal?: string;
          terminal?: string;
          tipo?: string;
          ultimo_numero?: number;
        };
        Relationships: [
          {
            foreignKeyName: "consecutivos_emisor_id_fkey";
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
          codigo_postal: string | null;
          correo: string;
          creado_en: string;
          id: string;
          nombre: string;
          numero_identificacion: string;
          otras_senas: string | null;
          sucursal: string;
          terminal: string;
          tipo_identificacion: string;
          usuario_id: string;
        };
        ComputedFields: never;
        Insert: {
          actividad_economica: string;
          ambiente?: string;
          codigo_postal?: string | null;
          correo: string;
          creado_en?: string;
          id?: string;
          nombre: string;
          numero_identificacion: string;
          otras_senas?: string | null;
          sucursal?: string;
          terminal?: string;
          tipo_identificacion: string;
          usuario_id: string;
        };
        Update: {
          actividad_economica?: string;
          ambiente?: string;
          codigo_postal?: string | null;
          correo?: string;
          creado_en?: string;
          id?: string;
          nombre?: string;
          numero_identificacion?: string;
          otras_senas?: string | null;
          sucursal?: string;
          terminal?: string;
          tipo_identificacion?: string;
          usuario_id?: string;
        };
        Relationships: [];
      };
      eventos_comprobante: {
        Row: {
          comprobante_id: string;
          creado_en: string;
          detalle: string | null;
          id: number;
          resultado: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          comprobante_id: string;
          creado_en?: string;
          detalle?: string | null;
          id?: never;
          resultado: string;
          tipo: string;
        };
        Update: {
          comprobante_id?: string;
          creado_en?: string;
          detalle?: string | null;
          id?: never;
          resultado?: string;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "eventos_comprobante_comprobante_id_fkey";
            columns: ["comprobante_id"];
            isOneToOne: false;
            referencedRelation: "comprobantes";
            referencedColumns: ["id"];
          },
        ];
      };
      lineas_comprobante: {
        Row: {
          cantidad: number;
          codigo_cabys: string;
          codigo_tarifa: string;
          comprobante_id: string;
          detalle: string;
          impuesto: number | null;
          monto_total: number | null;
          monto_total_linea: number | null;
          numero: number;
          precio_unitario: number;
          sub_total: number | null;
          tarifa: number | null;
          unidad_medida: string;
        };
        ComputedFields: never;
        Insert: {
          cantidad: number;
          codigo_cabys: string;
          codigo_tarifa?: string;
          comprobante_id: string;
          detalle: string;
          impuesto?: number | null;
          monto_total?: number | null;
          monto_total_linea?: number | null;
          numero: number;
          precio_unitario: number;
          sub_total?: number | null;
          tarifa?: number | null;
          unidad_medida: string;
        };
        Update: {
          cantidad?: number;
          codigo_cabys?: string;
          codigo_tarifa?: string;
          comprobante_id?: string;
          detalle?: string;
          impuesto?: number | null;
          monto_total?: number | null;
          monto_total_linea?: number | null;
          numero?: number;
          precio_unitario?: number;
          sub_total?: number | null;
          tarifa?: number | null;
          unidad_medida?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lineas_comprobante_comprobante_id_fkey";
            columns: ["comprobante_id"];
            isOneToOne: false;
            referencedRelation: "comprobantes";
            referencedColumns: ["id"];
          },
        ];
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
          paso: number;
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
          paso?: number;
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
          paso?: number;
          proximo_intento?: string;
          tipo?: string;
          tomado_hasta?: string | null;
          ultimo_error?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "trabajos_comprobante_id_fkey";
            columns: ["comprobante_id"];
            isOneToOne: false;
            referencedRelation: "comprobantes";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      cerrar_trabajo: {
        Args: {
          p_espera_segundos?: number;
          p_estado?: string;
          p_id: string;
          p_intento: number;
          p_mensaje?: string;
          p_paso?: number;
          p_siguiente?: string;
        };
        Returns: boolean;
      };
      emisor_actual: { Args: Record<PropertyKey, never>; Returns: string };
      emitir_comprobante: {
        Args: {
          p_codigo_seguridad: string;
          p_comprobante_id: string;
          p_emisor_id: string;
          p_fecha_emision: string;
          p_lineas: Json;
          p_tipo_cambio: number;
          p_total_comprobante: number;
          p_total_exento: number;
          p_total_impuesto: number;
          p_total_serv_exentos: number;
          p_total_venta: number;
          p_total_venta_neta: number;
        };
        Returns: {
          ambiente: string | null;
          clave: string | null;
          cliente_id: string;
          codigo_seguridad: string | null;
          consecutivo: string | null;
          creado_en: string;
          emisor_actividad_economica: string | null;
          emisor_codigo_postal: string | null;
          emisor_correo: string | null;
          emisor_id: string;
          emisor_nombre: string | null;
          emisor_numero_identificacion: string | null;
          emisor_otras_senas: string | null;
          emisor_tipo_identificacion: string | null;
          estado: string;
          fecha_emision: string | null;
          id: string;
          mensaje: string | null;
          moneda: string;
          receptor_correo: string | null;
          receptor_nombre: string | null;
          receptor_numero_identificacion: string | null;
          receptor_otras_senas: string | null;
          receptor_tipo_identificacion: string | null;
          referencia_id: string | null;
          situacion: string;
          tipo: string;
          tipo_cambio: number | null;
          total_comprobante: number | null;
          total_exento: number | null;
          total_impuesto: number | null;
          total_serv_exentos: number | null;
          total_venta: number | null;
          total_venta_neta: number | null;
        };
        SetofOptions: {
          from: "*";
          to: "comprobantes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      emitir_nota_de_credito: {
        Args: {
          p_codigo_seguridad: string;
          p_emisor_id: string;
          p_factura_id: string;
          p_fecha_emision: string;
        };
        Returns: {
          ambiente: string | null;
          clave: string | null;
          cliente_id: string;
          codigo_seguridad: string | null;
          consecutivo: string | null;
          creado_en: string;
          emisor_actividad_economica: string | null;
          emisor_codigo_postal: string | null;
          emisor_correo: string | null;
          emisor_id: string;
          emisor_nombre: string | null;
          emisor_numero_identificacion: string | null;
          emisor_otras_senas: string | null;
          emisor_tipo_identificacion: string | null;
          estado: string;
          fecha_emision: string | null;
          id: string;
          mensaje: string | null;
          moneda: string;
          receptor_correo: string | null;
          receptor_nombre: string | null;
          receptor_numero_identificacion: string | null;
          receptor_otras_senas: string | null;
          receptor_tipo_identificacion: string | null;
          referencia_id: string | null;
          situacion: string;
          tipo: string;
          tipo_cambio: number | null;
          total_comprobante: number | null;
          total_exento: number | null;
          total_impuesto: number | null;
          total_serv_exentos: number | null;
          total_venta: number | null;
          total_venta_neta: number | null;
        };
        SetofOptions: {
          from: "*";
          to: "comprobantes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      guardar_borrador: {
        Args: {
          p_cliente_id: string;
          p_comprobante_id?: string;
          p_lineas: Json;
        };
        Returns: string;
      };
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
          paso: number;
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
