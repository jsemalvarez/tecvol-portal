/**
 * La forma de la base (`supabase/migrations`), para que TypeScript revise cada pedido. Es lo mismo que genera
 * Supabase (`supabase gen types typescript`), escrito corto: si cambia una tabla o una función, cambia acá.
 */

export type Json = string | number | boolean | null | { [clave: string]: Json | undefined } | Json[];

/** Las columnas que se pueden no mandar al crear una fila: las que aceptan vacío y las que tienen un valor por defecto. */
type Vacias<Fila> = { [Columna in keyof Fila]: null extends Fila[Columna] ? Columna : never }[keyof Fila];

type Referencia<Nombre extends string, Columnas extends string[], Tabla extends string, Claves extends string[], Unica extends boolean> = {
  foreignKeyName: Nombre;
  columns: Columnas;
  isOneToOne: Unica;
  referencedRelation: Tabla;
  referencedColumns: Claves;
};

type Tabla<Fila, PorDefecto extends keyof Fila, Referencias extends Referencia<string, string[], string, string[], boolean>[] = []> = {
  Row: Fila;
  Insert: Omit<Fila, PorDefecto | Vacias<Fila>> & Partial<Pick<Fila, PorDefecto | Vacias<Fila>>>;
  Update: Partial<Fila>;
  Relationships: Referencias;
};

type Empresas = {
  id: string;
  nombre: string;
  razon_social: string | null;
  cuit: string | null;
  domicilio: string | null;
  telefonos: string | null;
  inicio_actividades: string | null;
  creada: string;
  baja: string | null;
};

type Personal = { uid: string; email: string; rol: string; creada: string; baja: string | null };
type Clientes = { uid: string; email: string; empresa: string; creada: string; baja: string | null };
type Comerciales = { uid: string; nombre: string; email: string; creada: string; baja: string | null };

type Transformadores = {
  id: string;
  empresa: string;
  numero: string;
  provisorio: boolean;
  numero_t: string | null;
  equipo: string;
  uso: string | null;
  placa: Json | null;
  comercial: string | null;
  creado: string;
  baja: string | null;
};

type CambiosT = { id: number; transformador: string; numero_t: string; hasta: string };

type Ordenes = {
  codigo: string;
  empresa: string;
  transformador: string | null;
  estado: string;
  etapa_ingresado: string | null;
  etapa_diagnostico: string | null;
  etapa_presupuesto: string | null;
  etapa_reparacion: string | null;
  etapa_ensayos: string | null;
  etapa_listo: string | null;
  etapa_entregado: string | null;
  actualizado: string;
  numero_orden: string | null;
  numero_orden_temporal: boolean;
  referencia: string | null;
  motivo: string | null;
  compromiso: string | null;
  numero_t_ingreso: string | null;
  creada: string;
  baja: string | null;
};

type Archivos = {
  id: string;
  orden: string;
  nombre: string;
  ruta: string;
  tamano: number;
  subido: string;
  por: string;
  baja: string | null;
};

/** `informes` y `datos_taller`: cada planilla va entera. */
type Planillas = { orden: string; datos: Json; por: string | null; actualizado: string };
type Protocolos = { orden: string; celdas: Json; posiciones: number; por: string | null; actualizado: string };
type LimitesAvisos = { id: boolean; ingreso: number; aprobacion: number };

type Consultas = {
  id: string;
  empresa: string;
  nombre: string;
  email: string;
  telefono: string | null;
  localidad: string | null;
  equipo: string | null;
  descripcion: string;
  estado: string;
  creada: string;
};

type SinArgumentos = Record<PropertyKey, never>;

export type Database = {
  __InternalSupabase: { PostgrestVersion: "17.2" };
  public: {
    Tables: {
      empresas: Tabla<Empresas, "id" | "creada">;
      personal: Tabla<Personal, "creada">;
      clientes: Tabla<Clientes, "creada", [Referencia<"clientes_empresa_fkey", ["empresa"], "empresas", ["id"], false>]>;
      comerciales: Tabla<Comerciales, "creada">;
      transformadores: Tabla<
        Transformadores,
        "id" | "provisorio" | "creado",
        [
          Referencia<"transformadores_empresa_fkey", ["empresa"], "empresas", ["id"], false>,
          Referencia<"transformadores_comercial_fkey", ["comercial"], "comerciales", ["uid"], false>,
        ]
      >;
      cambios_t: Tabla<CambiosT, "id" | "hasta", [Referencia<"cambios_t_transformador_fkey", ["transformador"], "transformadores", ["id"], false>]>;
      ordenes: Tabla<
        Ordenes,
        "estado" | "actualizado" | "numero_orden_temporal" | "creada",
        [
          Referencia<"ordenes_empresa_fkey", ["empresa"], "empresas", ["id"], false>,
          Referencia<"ordenes_transformador_empresa_fkey", ["transformador", "empresa"], "transformadores", ["id", "empresa"], false>,
        ]
      >;
      archivos: Tabla<Archivos, "id" | "subido" | "por", [Referencia<"archivos_orden_fkey", ["orden"], "ordenes", ["codigo"], false>]>;
      informes: Tabla<Planillas, "actualizado", [Referencia<"informes_orden_fkey", ["orden"], "ordenes", ["codigo"], true>]>;
      datos_taller: Tabla<Planillas, "actualizado", [Referencia<"datos_taller_orden_fkey", ["orden"], "ordenes", ["codigo"], true>]>;
      protocolos: Tabla<Protocolos, "posiciones" | "actualizado", [Referencia<"protocolos_orden_fkey", ["orden"], "ordenes", ["codigo"], true>]>;
      limites_avisos: Tabla<LimitesAvisos, "id" | "ingreso" | "aprobacion">;
      consultas: Tabla<Consultas, "id" | "estado" | "creada">;
    };
    Views: { [_ in never]: never };
    Functions: {
      seguimiento_publico: { Args: { p_codigo: string }; Returns: Json };
      mi_portal: { Args: SinArgumentos; Returns: Json };
      mis_transformadores: { Args: SinArgumentos; Returns: Json };
      mi_rol: { Args: SinArgumentos; Returns: string | null };
      enlace_de_clave: { Args: { p_codigo: string }; Returns: Json };
      asignar_transformador_nuevo: {
        Args: {
          p_orden: string;
          p_empresa: string;
          p_numero: string;
          p_provisorio: boolean;
          p_numero_t: string | null;
          p_equipo: string;
          p_uso: string | null;
          p_placa: Json | null;
        };
        Returns: Transformadores;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

export type Fila<Nombre extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][Nombre]["Row"];
