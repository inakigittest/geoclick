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
      cambio_estado_cuenta: {
        Row: {
          creado_en: string
          estado_anterior: Database["public"]["Enums"]["estado_cuenta"]
          estado_nuevo: Database["public"]["Enums"]["estado_cuenta"]
          hecho_por: string | null
          id: string
          motivo: string
          perfil_id: string
        }
        Insert: {
          creado_en?: string
          estado_anterior: Database["public"]["Enums"]["estado_cuenta"]
          estado_nuevo: Database["public"]["Enums"]["estado_cuenta"]
          hecho_por?: string | null
          id?: string
          motivo: string
          perfil_id: string
        }
        Update: {
          creado_en?: string
          estado_anterior?: Database["public"]["Enums"]["estado_cuenta"]
          estado_nuevo?: Database["public"]["Enums"]["estado_cuenta"]
          hecho_por?: string | null
          id?: string
          motivo?: string
          perfil_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cambio_estado_cuenta_hecho_por_fkey"
            columns: ["hecho_por"]
            isOneToOne: false
            referencedRelation: "perfil"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambio_estado_cuenta_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfil"
            referencedColumns: ["id"]
          },
        ]
      }
      consulta: {
        Row: {
          area: unknown
          area_km2: number | null
          comparar_desde: string | null
          comparar_hasta: string | null
          cotizacion: Json
          creada_en: string
          creditos_cobrados: number | null
          creditos_reservados: number
          estado: Database["public"]["Enums"]["estado_consulta"]
          factor_area: number
          fecha_desde: string
          fecha_hasta: string
          id: string
          perfil_id: string
          servicios: string[]
          terminada_en: string | null
          tiempo_resp_ms: number | null
        }
        Insert: {
          area: unknown
          area_km2?: number | null
          comparar_desde?: string | null
          comparar_hasta?: string | null
          cotizacion: Json
          creada_en?: string
          creditos_cobrados?: number | null
          creditos_reservados: number
          estado?: Database["public"]["Enums"]["estado_consulta"]
          factor_area: number
          fecha_desde: string
          fecha_hasta: string
          id?: string
          perfil_id: string
          servicios: string[]
          terminada_en?: string | null
          tiempo_resp_ms?: number | null
        }
        Update: {
          area?: unknown
          area_km2?: number | null
          comparar_desde?: string | null
          comparar_hasta?: string | null
          cotizacion?: Json
          creada_en?: string
          creditos_cobrados?: number | null
          creditos_reservados?: number
          estado?: Database["public"]["Enums"]["estado_consulta"]
          factor_area?: number
          fecha_desde?: string
          fecha_hasta?: string
          id?: string
          perfil_id?: string
          servicios?: string[]
          terminada_en?: string | null
          tiempo_resp_ms?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "consulta_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfil"
            referencedColumns: ["id"]
          },
        ]
      }
      consulta_producto: {
        Row: {
          consulta_id: string
          estado: Database["public"]["Enums"]["estado_producto"]
          mensaje_error: string | null
          producto_id: number
          resultado_id: string | null
        }
        Insert: {
          consulta_id: string
          estado?: Database["public"]["Enums"]["estado_producto"]
          mensaje_error?: string | null
          producto_id: number
          resultado_id?: string | null
        }
        Update: {
          consulta_id?: string
          estado?: Database["public"]["Enums"]["estado_producto"]
          mensaje_error?: string | null
          producto_id?: number
          resultado_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "consulta_producto_consulta_id_fkey"
            columns: ["consulta_id"]
            isOneToOne: false
            referencedRelation: "consulta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consulta_producto_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "producto"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consulta_producto_resultado_id_fkey"
            columns: ["resultado_id"]
            isOneToOne: false
            referencedRelation: "resultado"
            referencedColumns: ["id"]
          },
        ]
      }
      incidencia: {
        Row: {
          cerrada_en: string | null
          consulta_id: string | null
          creada_en: string
          descripcion: string
          estado: Database["public"]["Enums"]["estado_incidencia"]
          id: string
          origen: Database["public"]["Enums"]["origen_incidencia"]
          perfil_id: string | null
          prioridad: Database["public"]["Enums"]["prioridad_incidencia"] | null
          respondida_en: string | null
          respuesta: string | null
        }
        Insert: {
          cerrada_en?: string | null
          consulta_id?: string | null
          creada_en?: string
          descripcion: string
          estado?: Database["public"]["Enums"]["estado_incidencia"]
          id?: string
          origen: Database["public"]["Enums"]["origen_incidencia"]
          perfil_id?: string | null
          prioridad?: Database["public"]["Enums"]["prioridad_incidencia"] | null
          respondida_en?: string | null
          respuesta?: string | null
        }
        Update: {
          cerrada_en?: string | null
          consulta_id?: string | null
          creada_en?: string
          descripcion?: string
          estado?: Database["public"]["Enums"]["estado_incidencia"]
          id?: string
          origen?: Database["public"]["Enums"]["origen_incidencia"]
          perfil_id?: string | null
          prioridad?: Database["public"]["Enums"]["prioridad_incidencia"] | null
          respondida_en?: string | null
          respuesta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "incidencia_consulta_id_fkey"
            columns: ["consulta_id"]
            isOneToOne: false
            referencedRelation: "consulta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencia_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfil"
            referencedColumns: ["id"]
          },
        ]
      }
      lote_credito: {
        Row: {
          asignacion_id: string | null
          comprado_en: string
          creado_en: string
          creditos: number
          disponibles: number
          id: string
          lote_origen: string | null
          orden_id: string | null
          organizacion_id: string | null
          paquete_id: number | null
          perfil_id: string | null
          precio_credito: number | null
        }
        Insert: {
          asignacion_id?: string | null
          comprado_en: string
          creado_en?: string
          creditos: number
          disponibles: number
          id?: string
          lote_origen?: string | null
          orden_id?: string | null
          organizacion_id?: string | null
          paquete_id?: number | null
          perfil_id?: string | null
          precio_credito?: number | null
        }
        Update: {
          asignacion_id?: string | null
          comprado_en?: string
          creado_en?: string
          creditos?: number
          disponibles?: number
          id?: string
          lote_origen?: string | null
          orden_id?: string | null
          organizacion_id?: string | null
          paquete_id?: number | null
          perfil_id?: string | null
          precio_credito?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "lote_credito_asignacion_id_fkey"
            columns: ["asignacion_id"]
            isOneToOne: false
            referencedRelation: "movimiento_credito"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lote_credito_lote_origen_fkey"
            columns: ["lote_origen"]
            isOneToOne: false
            referencedRelation: "lote_credito"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lote_credito_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "orden_pago"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lote_credito_organizacion_id_fkey"
            columns: ["organizacion_id"]
            isOneToOne: false
            referencedRelation: "organizacion"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lote_credito_paquete_id_fkey"
            columns: ["paquete_id"]
            isOneToOne: false
            referencedRelation: "paquete"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lote_credito_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfil"
            referencedColumns: ["id"]
          },
        ]
      }
      movimiento_credito: {
        Row: {
          asignado_a: string | null
          consulta_id: string | null
          creado_en: string
          creditos: number
          id: string
          organizacion_id: string | null
          paquete_id: number | null
          perfil_id: string | null
          referencia_pago: string | null
          tipo: Database["public"]["Enums"]["tipo_movimiento"]
        }
        Insert: {
          asignado_a?: string | null
          consulta_id?: string | null
          creado_en?: string
          creditos: number
          id?: string
          organizacion_id?: string | null
          paquete_id?: number | null
          perfil_id?: string | null
          referencia_pago?: string | null
          tipo: Database["public"]["Enums"]["tipo_movimiento"]
        }
        Update: {
          asignado_a?: string | null
          consulta_id?: string | null
          creado_en?: string
          creditos?: number
          id?: string
          organizacion_id?: string | null
          paquete_id?: number | null
          perfil_id?: string | null
          referencia_pago?: string | null
          tipo?: Database["public"]["Enums"]["tipo_movimiento"]
        }
        Relationships: [
          {
            foreignKeyName: "movimiento_credito_asignado_a_fkey"
            columns: ["asignado_a"]
            isOneToOne: false
            referencedRelation: "perfil"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimiento_credito_consulta_id_fkey"
            columns: ["consulta_id"]
            isOneToOne: false
            referencedRelation: "consulta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimiento_credito_organizacion_id_fkey"
            columns: ["organizacion_id"]
            isOneToOne: false
            referencedRelation: "organizacion"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimiento_credito_paquete_id_fkey"
            columns: ["paquete_id"]
            isOneToOne: false
            referencedRelation: "paquete"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimiento_credito_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfil"
            referencedColumns: ["id"]
          },
        ]
      }
      movimiento_lote: {
        Row: {
          creditos: number
          id: number
          lote_id: string
          movimiento_id: string
        }
        Insert: {
          creditos: number
          id?: never
          lote_id: string
          movimiento_id: string
        }
        Update: {
          creditos?: number
          id?: never
          lote_id?: string
          movimiento_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "movimiento_lote_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "lote_credito"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimiento_lote_movimiento_id_fkey"
            columns: ["movimiento_id"]
            isOneToOne: false
            referencedRelation: "movimiento_credito"
            referencedColumns: ["id"]
          },
        ]
      }
      orden_pago: {
        Row: {
          beneficiario: Database["public"]["Enums"]["beneficiario_orden"]
          creada_en: string
          creditos: number
          estado: Database["public"]["Enums"]["estado_orden"]
          expira_en: string
          id: string
          modo: Database["public"]["Enums"]["modo_pago"]
          monto_clp: number
          organizacion_id: string | null
          pagada_en: string | null
          paquete_id: number
          pasarela: Database["public"]["Enums"]["pasarela_pago"]
          perfil_id: string
          proposito: Database["public"]["Enums"]["proposito_orden"]
          referencia_pasarela: string | null
          token_pasarela: string | null
          url_pago: string | null
        }
        Insert: {
          beneficiario: Database["public"]["Enums"]["beneficiario_orden"]
          creada_en?: string
          creditos: number
          estado?: Database["public"]["Enums"]["estado_orden"]
          expira_en: string
          id?: string
          modo: Database["public"]["Enums"]["modo_pago"]
          monto_clp: number
          organizacion_id?: string | null
          pagada_en?: string | null
          paquete_id: number
          pasarela: Database["public"]["Enums"]["pasarela_pago"]
          perfil_id: string
          proposito: Database["public"]["Enums"]["proposito_orden"]
          referencia_pasarela?: string | null
          token_pasarela?: string | null
          url_pago?: string | null
        }
        Update: {
          beneficiario?: Database["public"]["Enums"]["beneficiario_orden"]
          creada_en?: string
          creditos?: number
          estado?: Database["public"]["Enums"]["estado_orden"]
          expira_en?: string
          id?: string
          modo?: Database["public"]["Enums"]["modo_pago"]
          monto_clp?: number
          organizacion_id?: string | null
          pagada_en?: string | null
          paquete_id?: number
          pasarela?: Database["public"]["Enums"]["pasarela_pago"]
          perfil_id?: string
          proposito?: Database["public"]["Enums"]["proposito_orden"]
          referencia_pasarela?: string | null
          token_pasarela?: string | null
          url_pago?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orden_pago_organizacion_id_fkey"
            columns: ["organizacion_id"]
            isOneToOne: false
            referencedRelation: "organizacion"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_pago_paquete_id_fkey"
            columns: ["paquete_id"]
            isOneToOne: false
            referencedRelation: "paquete"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_pago_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfil"
            referencedColumns: ["id"]
          },
        ]
      }
      organizacion: {
        Row: {
          creada_en: string
          id: string
          nombre: string
          rut: string
          saldo_creditos: number
        }
        Insert: {
          creada_en?: string
          id?: string
          nombre: string
          rut: string
          saldo_creditos?: number
        }
        Update: {
          creada_en?: string
          id?: string
          nombre?: string
          rut?: string
          saldo_creditos?: number
        }
        Relationships: []
      }
      paquete: {
        Row: {
          activo: boolean
          codigo: string
          creditos: number
          id: number
          mensual: boolean
          nombre: string
          pasarela: Database["public"]["Enums"]["pasarela_pago"] | null
          precio_clp: number
        }
        Insert: {
          activo?: boolean
          codigo: string
          creditos: number
          id?: never
          mensual?: boolean
          nombre: string
          pasarela?: Database["public"]["Enums"]["pasarela_pago"] | null
          precio_clp: number
        }
        Update: {
          activo?: boolean
          codigo?: string
          creditos?: number
          id?: never
          mensual?: boolean
          nombre?: string
          pasarela?: Database["public"]["Enums"]["pasarela_pago"] | null
          precio_clp?: number
        }
        Relationships: []
      }
      parametro_precio: {
        Row: {
          anios_historicos_min: number
          anios_referencia: number
          factor_area_doble: number
          factor_periodo_max: number
          factor_periodo_min: number
          fecha_minima: string
          id: boolean
          informe_denominador: number
          informe_numerador: number
          minutos_orden_pago: number
          modo_flow: Database["public"]["Enums"]["modo_pago"]
          modo_khipu: Database["public"]["Enums"]["modo_pago"]
          paquete_alta: string
          umbral_doble_km2: number
        }
        Insert: {
          anios_historicos_min?: number
          anios_referencia?: number
          factor_area_doble?: number
          factor_periodo_max?: number
          factor_periodo_min?: number
          fecha_minima?: string
          id?: boolean
          informe_denominador?: number
          informe_numerador?: number
          minutos_orden_pago?: number
          modo_flow?: Database["public"]["Enums"]["modo_pago"]
          modo_khipu?: Database["public"]["Enums"]["modo_pago"]
          paquete_alta?: string
          umbral_doble_km2?: number
        }
        Update: {
          anios_historicos_min?: number
          anios_referencia?: number
          factor_area_doble?: number
          factor_periodo_max?: number
          factor_periodo_min?: number
          fecha_minima?: string
          id?: boolean
          informe_denominador?: number
          informe_numerador?: number
          minutos_orden_pago?: number
          modo_flow?: Database["public"]["Enums"]["modo_pago"]
          modo_khipu?: Database["public"]["Enums"]["modo_pago"]
          paquete_alta?: string
          umbral_doble_km2?: number
        }
        Relationships: []
      }
      perfil: {
        Row: {
          correo: string
          creado_en: string
          creditos_mes: number
          estado: Database["public"]["Enums"]["estado_cuenta"]
          id: string
          mes_creditos: string
          nombre: string
          organizacion_id: string | null
          rol: Database["public"]["Enums"]["rol"]
          saldo_creditos: number
          tipo_cuenta: Database["public"]["Enums"]["tipo_cuenta"]
          tipo_usuario_id: number
          tope_mensual: number | null
        }
        Insert: {
          correo: string
          creado_en?: string
          creditos_mes?: number
          estado?: Database["public"]["Enums"]["estado_cuenta"]
          id: string
          mes_creditos?: string
          nombre: string
          organizacion_id?: string | null
          rol?: Database["public"]["Enums"]["rol"]
          saldo_creditos?: number
          tipo_cuenta: Database["public"]["Enums"]["tipo_cuenta"]
          tipo_usuario_id: number
          tope_mensual?: number | null
        }
        Update: {
          correo?: string
          creado_en?: string
          creditos_mes?: number
          estado?: Database["public"]["Enums"]["estado_cuenta"]
          id?: string
          mes_creditos?: string
          nombre?: string
          organizacion_id?: string | null
          rol?: Database["public"]["Enums"]["rol"]
          saldo_creditos?: number
          tipo_cuenta?: Database["public"]["Enums"]["tipo_cuenta"]
          tipo_usuario_id?: number
          tope_mensual?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "perfil_organizacion_id_fkey"
            columns: ["organizacion_id"]
            isOneToOne: false
            referencedRelation: "organizacion"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "perfil_tipo_usuario_id_fkey"
            columns: ["tipo_usuario_id"]
            isOneToOne: false
            referencedRelation: "tipo_usuario"
            referencedColumns: ["id"]
          },
        ]
      }
      producto: {
        Row: {
          activo: boolean
          codigo: string
          id: number
          nombre: string
          proveedor_id: number
          resolucion_m: number | null
          respaldo_id: number | null
          tarea_codigo: string
          unidad: string | null
        }
        Insert: {
          activo?: boolean
          codigo: string
          id?: never
          nombre: string
          proveedor_id: number
          resolucion_m?: number | null
          respaldo_id?: number | null
          tarea_codigo: string
          unidad?: string | null
        }
        Update: {
          activo?: boolean
          codigo?: string
          id?: never
          nombre?: string
          proveedor_id?: number
          resolucion_m?: number | null
          respaldo_id?: number | null
          tarea_codigo?: string
          unidad?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "producto_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "producto_respaldo_id_fkey"
            columns: ["respaldo_id"]
            isOneToOne: false
            referencedRelation: "proveedor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "producto_tarea_codigo_fkey"
            columns: ["tarea_codigo"]
            isOneToOne: false
            referencedRelation: "tarea"
            referencedColumns: ["codigo"]
          },
        ]
      }
      proveedor: {
        Row: {
          bandas: Json | null
          bloqueado_hasta: string | null
          coleccion: string | null
          creado_en: string
          estado: Database["public"]["Enums"]["estado_proveedor"]
          fallos_seguidos: number
          id: number
          nombre: string
          probado_en: string | null
          tipo: string
          url_base: string | null
        }
        Insert: {
          bandas?: Json | null
          bloqueado_hasta?: string | null
          coleccion?: string | null
          creado_en?: string
          estado?: Database["public"]["Enums"]["estado_proveedor"]
          fallos_seguidos?: number
          id?: never
          nombre: string
          probado_en?: string | null
          tipo?: string
          url_base?: string | null
        }
        Update: {
          bandas?: Json | null
          bloqueado_hasta?: string | null
          coleccion?: string | null
          creado_en?: string
          estado?: Database["public"]["Enums"]["estado_proveedor"]
          fallos_seguidos?: number
          id?: never
          nombre?: string
          probado_en?: string | null
          tipo?: string
          url_base?: string | null
        }
        Relationships: []
      }
      reporte: {
        Row: {
          consulta_id: string
          creado_en: string
          expira_en: string
          id: string
          ruta_storage: string
        }
        Insert: {
          consulta_id: string
          creado_en?: string
          expira_en?: string
          id?: string
          ruta_storage: string
        }
        Update: {
          consulta_id?: string
          creado_en?: string
          expira_en?: string
          id?: string
          ruta_storage?: string
        }
        Relationships: [
          {
            foreignKeyName: "reporte_consulta_id_fkey"
            columns: ["consulta_id"]
            isOneToOne: true
            referencedRelation: "consulta"
            referencedColumns: ["id"]
          },
        ]
      }
      resultado: {
        Row: {
          archivos_borrados_en: string | null
          clave_cache: string
          creado_en: string
          expira_en: string
          fecha_dato: string | null
          formato: string
          id: string
          producto_id: number
          proveedor_id: number
          ruta_storage: string
        }
        Insert: {
          archivos_borrados_en?: string | null
          clave_cache: string
          creado_en?: string
          expira_en?: string
          fecha_dato?: string | null
          formato: string
          id?: string
          producto_id: number
          proveedor_id: number
          ruta_storage: string
        }
        Update: {
          archivos_borrados_en?: string | null
          clave_cache?: string
          creado_en?: string
          expira_en?: string
          fecha_dato?: string | null
          formato?: string
          id?: string
          producto_id?: number
          proveedor_id?: number
          ruta_storage?: string
        }
        Relationships: [
          {
            foreignKeyName: "resultado_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "producto"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resultado_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedor"
            referencedColumns: ["id"]
          },
        ]
      }
      servicio: {
        Row: {
          codigo: string
          creditos_catalogo: number
          descripcion: string
          nombre: string
          orden: number
        }
        Insert: {
          codigo: string
          creditos_catalogo: number
          descripcion: string
          nombre: string
          orden: number
        }
        Update: {
          codigo?: string
          creditos_catalogo?: number
          descripcion?: string
          nombre?: string
          orden?: number
        }
        Relationships: []
      }
      servicio_tarea: {
        Row: {
          servicio_codigo: string
          tarea_codigo: string
        }
        Insert: {
          servicio_codigo: string
          tarea_codigo: string
        }
        Update: {
          servicio_codigo?: string
          tarea_codigo?: string
        }
        Relationships: [
          {
            foreignKeyName: "servicio_tarea_servicio_codigo_fkey"
            columns: ["servicio_codigo"]
            isOneToOne: false
            referencedRelation: "servicio"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "servicio_tarea_tarea_codigo_fkey"
            columns: ["tarea_codigo"]
            isOneToOne: false
            referencedRelation: "tarea"
            referencedColumns: ["codigo"]
          },
        ]
      }
      tarea: {
        Row: {
          codigo: string
          escala_con_periodo: boolean
          esfuerzo_base: number
          grupo: Database["public"]["Enums"]["grupo_tarea"]
          nombre: string
          orden: number | null
        }
        Insert: {
          codigo: string
          escala_con_periodo?: boolean
          esfuerzo_base: number
          grupo: Database["public"]["Enums"]["grupo_tarea"]
          nombre: string
          orden?: number | null
        }
        Update: {
          codigo?: string
          escala_con_periodo?: boolean
          esfuerzo_base?: number
          grupo?: Database["public"]["Enums"]["grupo_tarea"]
          nombre?: string
          orden?: number | null
        }
        Relationships: []
      }
      tipo_usuario: {
        Row: {
          area_max_km2: number
          codigo: string
          descripcion: string
          id: number
        }
        Insert: {
          area_max_km2: number
          codigo: string
          descripcion: string
          id: number
        }
        Update: {
          area_max_km2?: number
          codigo?: string
          descripcion?: string
          id?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      anios_periodo: {
        Args: { p_desde: string; p_hasta: string }
        Returns: number
      }
      anular_ordenes_vencidas: { Args: never; Returns: number }
      archivar_tarea: {
        Args: { p_cola: string; p_msg_id: number }
        Returns: boolean
      }
      asignar_creditos: {
        Args: { p_creditos: number; p_integrante: string }
        Returns: undefined
      }
      cambiar_estado_cuenta: {
        Args: {
          p_estado: Database["public"]["Enums"]["estado_cuenta"]
          p_motivo: string
          p_perfil: string
        }
        Returns: {
          correo: string
          creado_en: string
          creditos_mes: number
          estado: Database["public"]["Enums"]["estado_cuenta"]
          id: string
          mes_creditos: string
          nombre: string
          organizacion_id: string | null
          rol: Database["public"]["Enums"]["rol"]
          saldo_creditos: number
          tipo_cuenta: Database["public"]["Enums"]["tipo_cuenta"]
          tipo_usuario_id: number
          tope_mensual: number | null
        }
        SetofOptions: {
          from: "*"
          to: "perfil"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cambiar_tipo_usuario: { Args: { p_tipo: string }; Returns: undefined }
      clima_celda: {
        Args: { p_latitud: number; p_longitud: number }
        Returns: {
          desde: string
          fuente: string
          hasta: string
          serie: Json
        }[]
      }
      completar_tarea: {
        Args: { p_consulta: string; p_productos: Json; p_tarea: string }
        Returns: {
          area: unknown
          area_km2: number | null
          comparar_desde: string | null
          comparar_hasta: string | null
          cotizacion: Json
          creada_en: string
          creditos_cobrados: number | null
          creditos_reservados: number
          estado: Database["public"]["Enums"]["estado_consulta"]
          factor_area: number
          fecha_desde: string
          fecha_hasta: string
          id: string
          perfil_id: string
          servicios: string[]
          terminada_en: string | null
          tiempo_resp_ms: number | null
        }
        SetofOptions: {
          from: "*"
          to: "consulta"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      configurar_worker: {
        Args: { p_secreto: string; p_url: string }
        Returns: undefined
      }
      confirmar_cierre_incidencia: {
        Args: { p_incidencia: string }
        Returns: undefined
      }
      confirmar_pago: {
        Args: { p_aprobado: boolean; p_orden: string; p_referencia?: string }
        Returns: {
          beneficiario: Database["public"]["Enums"]["beneficiario_orden"]
          creada_en: string
          creditos: number
          estado: Database["public"]["Enums"]["estado_orden"]
          expira_en: string
          id: string
          modo: Database["public"]["Enums"]["modo_pago"]
          monto_clp: number
          organizacion_id: string | null
          pagada_en: string | null
          paquete_id: number
          pasarela: Database["public"]["Enums"]["pasarela_pago"]
          perfil_id: string
          proposito: Database["public"]["Enums"]["proposito_orden"]
          referencia_pasarela: string | null
          token_pasarela: string | null
          url_pago: string | null
        }
        SetofOptions: {
          from: "*"
          to: "orden_pago"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cotizar: {
        Args: {
          p_area_km2: number
          p_desde: string
          p_hasta: string
          p_servicios: string[]
        }
        Returns: Json
      }
      crear_orden: {
        Args: { p_paquete: string }
        Returns: {
          beneficiario: Database["public"]["Enums"]["beneficiario_orden"]
          creada_en: string
          creditos: number
          estado: Database["public"]["Enums"]["estado_orden"]
          expira_en: string
          id: string
          modo: Database["public"]["Enums"]["modo_pago"]
          monto_clp: number
          organizacion_id: string | null
          pagada_en: string | null
          paquete_id: number
          pasarela: Database["public"]["Enums"]["pasarela_pago"]
          perfil_id: string
          proposito: Database["public"]["Enums"]["proposito_orden"]
          referencia_pasarela: string | null
          token_pasarela: string | null
          url_pago: string | null
        }
        SetofOptions: {
          from: "*"
          to: "orden_pago"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cuentas_admin: {
        Args: never
        Returns: {
          consultas: number
          correo: string
          creado_en: string
          estado: Database["public"]["Enums"]["estado_cuenta"]
          id: string
          nombre: string
          organizacion: string
          rol: Database["public"]["Enums"]["rol"]
          saldo_creditos: number
          tipo_cuenta: Database["public"]["Enums"]["tipo_cuenta"]
          tipo_usuario: string
          ultima_consulta: string
          ultimo_cambio_en: string
          ultimo_motivo: string
        }[]
      }
      fijar_tope_mensual: {
        Args: { p_integrante: string; p_tope: number }
        Returns: undefined
      }
      gestionar_incidencia: {
        Args: {
          p_incidencia: string
          p_prioridad: Database["public"]["Enums"]["prioridad_incidencia"]
          p_resolver?: boolean
          p_respuesta?: string
        }
        Returns: undefined
      }
      guardar_clima_celda: {
        Args: {
          p_desde: string
          p_elevacion: number
          p_fuente: string
          p_hasta: string
          p_latitud: number
          p_longitud: number
          p_serie: Json
        }
        Returns: undefined
      }
      guardar_reporte: {
        Args: { p_consulta: string; p_ruta: string }
        Returns: undefined
      }
      guardar_token_sas: {
        Args: { p_expira: string; p_token: string; p_url: string }
        Returns: undefined
      }
      liquidar_consulta: {
        Args: { p_consulta: string; p_tareas_fallidas?: string[] }
        Returns: {
          area: unknown
          area_km2: number | null
          comparar_desde: string | null
          comparar_hasta: string | null
          cotizacion: Json
          creada_en: string
          creditos_cobrados: number | null
          creditos_reservados: number
          estado: Database["public"]["Enums"]["estado_consulta"]
          factor_area: number
          fecha_desde: string
          fecha_hasta: string
          id: string
          perfil_id: string
          servicios: string[]
          terminada_en: string | null
          tiempo_resp_ms: number | null
        }
        SetofOptions: {
          from: "*"
          to: "consulta"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      registrar_cobro: {
        Args: { p_orden: string; p_token: string; p_url: string }
        Returns: {
          beneficiario: Database["public"]["Enums"]["beneficiario_orden"]
          creada_en: string
          creditos: number
          estado: Database["public"]["Enums"]["estado_orden"]
          expira_en: string
          id: string
          modo: Database["public"]["Enums"]["modo_pago"]
          monto_clp: number
          organizacion_id: string | null
          pagada_en: string | null
          paquete_id: number
          pasarela: Database["public"]["Enums"]["pasarela_pago"]
          perfil_id: string
          proposito: Database["public"]["Enums"]["proposito_orden"]
          referencia_pasarela: string | null
          token_pasarela: string | null
          url_pago: string | null
        }
        SetofOptions: {
          from: "*"
          to: "orden_pago"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      registrar_proveedor: {
        Args: { p_nombre: string; p_ok: boolean }
        Returns: {
          bandas: Json | null
          bloqueado_hasta: string | null
          coleccion: string | null
          creado_en: string
          estado: Database["public"]["Enums"]["estado_proveedor"]
          fallos_seguidos: number
          id: number
          nombre: string
          probado_en: string | null
          tipo: string
          url_base: string | null
        }
        SetofOptions: {
          from: "*"
          to: "proveedor"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reservar_consulta: {
        Args: {
          p_area: Json
          p_comparar_desde?: string
          p_comparar_hasta?: string
          p_desde: string
          p_hasta: string
          p_perfil: string
          p_servicios: string[]
        }
        Returns: {
          area: unknown
          area_km2: number | null
          comparar_desde: string | null
          comparar_hasta: string | null
          cotizacion: Json
          creada_en: string
          creditos_cobrados: number | null
          creditos_reservados: number
          estado: Database["public"]["Enums"]["estado_consulta"]
          factor_area: number
          fecha_desde: string
          fecha_hasta: string
          id: string
          perfil_id: string
          servicios: string[]
          terminada_en: string | null
          tiempo_resp_ms: number | null
        }
        SetofOptions: {
          from: "*"
          to: "consulta"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      revisar_consulta: {
        Args: {
          p_area: Json
          p_comparar_desde?: string
          p_comparar_hasta?: string
          p_desde: string
          p_hasta: string
          p_perfil: string
          p_servicios: string[]
        }
        Returns: Json
      }
      rut_disponible: { Args: { p_rut: string }; Returns: boolean }
      rut_valido: { Args: { rut: string }; Returns: boolean }
      tokens_sas: {
        Args: never
        Returns: {
          expira_en: string
          token: string
          url: string
        }[]
      }
      tomar_reportes_vencidos: {
        Args: { p_cantidad?: number }
        Returns: {
          ruta_storage: string
        }[]
      }
      tomar_resultados_vencidos: {
        Args: { p_cantidad?: number }
        Returns: {
          clave_cache: string
          id: string
        }[]
      }
      tomar_tareas: {
        Args: {
          p_cantidad?: number
          p_cola: string
          p_segundos?: number
          p_tarea?: string
        }
        Returns: {
          consulta_id: string
          intentos: number
          msg_id: number
          tarea_codigo: string
        }[]
      }
      valor_consultas_admin: {
        Args: never
        Returns: {
          consulta_id: string
          creditos: number
          pago_real: boolean
          paquete: string
          pesos: number
        }[]
      }
    }
    Enums: {
      beneficiario_orden: "cuenta" | "organizacion"
      estado_consulta:
        | "pendiente"
        | "procesando"
        | "completada"
        | "parcial"
        | "fallida"
      estado_cuenta: "pendiente_pago" | "activa" | "suspendida"
      estado_incidencia: "abierta" | "en_curso" | "resuelta" | "cerrada"
      estado_orden: "pendiente" | "pagada" | "rechazada" | "anulada"
      estado_producto: "pendiente" | "listo" | "desde_cache" | "no_disponible"
      estado_proveedor: "operativo" | "degradado" | "no_disponible"
      grupo_tarea: "rapida" | "historica"
      modo_pago: "simulado" | "sandbox" | "produccion"
      origen_incidencia: "usuario" | "monitoreo"
      pasarela_pago: "flow" | "khipu"
      prioridad_incidencia: "P1" | "P2" | "P3" | "P4"
      proposito_orden: "alta" | "recarga"
      rol: "usuario" | "admin_org" | "admin"
      tipo_cuenta: "persona" | "organizacion"
      tipo_movimiento: "compra" | "asignacion" | "consumo" | "devolucion"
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
      beneficiario_orden: ["cuenta", "organizacion"],
      estado_consulta: [
        "pendiente",
        "procesando",
        "completada",
        "parcial",
        "fallida",
      ],
      estado_cuenta: ["pendiente_pago", "activa", "suspendida"],
      estado_incidencia: ["abierta", "en_curso", "resuelta", "cerrada"],
      estado_orden: ["pendiente", "pagada", "rechazada", "anulada"],
      estado_producto: ["pendiente", "listo", "desde_cache", "no_disponible"],
      estado_proveedor: ["operativo", "degradado", "no_disponible"],
      grupo_tarea: ["rapida", "historica"],
      modo_pago: ["simulado", "sandbox", "produccion"],
      origen_incidencia: ["usuario", "monitoreo"],
      pasarela_pago: ["flow", "khipu"],
      prioridad_incidencia: ["P1", "P2", "P3", "P4"],
      proposito_orden: ["alta", "recarga"],
      rol: ["usuario", "admin_org", "admin"],
      tipo_cuenta: ["persona", "organizacion"],
      tipo_movimiento: ["compra", "asignacion", "consumo", "devolucion"],
    },
  },
} as const
