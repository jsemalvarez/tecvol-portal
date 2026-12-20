import { leerLimites, type LimitesAvisos } from "@/lib/dominio/avisos";
import { generarCodigo } from "@/lib/dominio/codigo";
import { datosTallerParaGuardar, leerDatosTaller, type DatosTaller, type DatosTallerGuardados } from "@/lib/dominio/datos-taller";
import { esEstado, type EstadoReparacion } from "@/lib/dominio/estados";
import { facturacionParaGuardar, leerFacturacion, type Facturacion } from "@/lib/dominio/facturacion";
import { informeParaGuardar, leerInforme, type Informe, type InformeGuardado } from "@/lib/dominio/informe";
import { esUso, leerPlaca } from "@/lib/dominio/placa";
import { leerCeldas, leerPosiciones, type Celdas, type Posiciones, type ProtocoloGuardado } from "@/lib/dominio/protocolo";
import { esRolPersonal, puede } from "@/lib/dominio/roles";
import {
  conTransformador,
  type ArchivoOrden,
  type CuentaCliente,
  type CuentaComercial,
  type CuentaPersonal,
  type DatosEmpresa,
  type DatosOrden,
  type DatosTransformador,
  type Empresa,
  type EquipoTaller,
  type Registro,
  type RolPersonal,
  type Taller,
  type Transformador,
} from "@/lib/dominio/tipos";
import type { PanelRepositorio } from "../repositorios";
import { enlacePdf, subirPdf } from "./archivos";
import type { Fila, Json } from "./base";
import { obtenerCliente } from "./cliente";
import { crearCuentaEnServidor, enviarEnlaceClave } from "./cuentas";
import { cambiar, errorDePanel, pedir } from "./errores";
import { fecha, leerArchivo, leerEtapas, texto } from "./leer";

/** Cuántas filas devuelve la API como máximo en cada pedido. */
const POR_PEDIDO = 1000;

/** Todas las filas de una tabla, de a `POR_PEDIDO`. El pedido tiene que venir ordenado por una columna que no se repita. */
async function todas<T>(tramo: (desde: number, hasta: number) => PromiseLike<{ data: T[]; error: null } | { data: null; error: object }>): Promise<T[]> {
  const filas: T[] = [];
  for (;;) {
    const nuevas = await pedir(tramo(filas.length, filas.length + POR_PEDIDO - 1));
    filas.push(...nuevas);
    if (nuevas.length < POR_PEDIDO) return filas;
  }
}

const ORDEN_CON_ARCHIVOS = "*, archivos(*)";
const TRAFO_CON_CAMBIOS = "*, cambios_t(*)";

const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, "es");

const iso = (cuando: Date | undefined) => cuando?.toISOString() ?? null;

/** Las planillas y la chapa son objetos simples: la base los guarda como JSON. */
const aJson = (valor: object) => valor as Json;

export class PanelSupabase implements PanelRepositorio {
  async obtenerTaller(rol: RolPersonal): Promise<Taller> {
    const db = obtenerCliente();
    // La base solo deja leer las cuentas a quien puede administrarlas: los demás ni las piden.
    const conCuentas = puede(rol, "cuentas");
    const conComerciales = puede(rol, "comerciales");
    // Los datos de facturación son del administrador: el resto del personal no los usa.
    const conFacturacion = puede(rol, "empresas");
    const [empresas, trafos, ordenes, clientes, personal, comerciales, limites] = await Promise.all([
      todas((a, b) => db.from("empresas").select().order("id").range(a, b)),
      todas((a, b) => db.from("transformadores").select(TRAFO_CON_CAMBIOS).order("id").range(a, b)),
      todas((a, b) => db.from("ordenes").select(ORDEN_CON_ARCHIVOS).order("codigo").range(a, b)),
      conCuentas ? todas((a, b) => db.from("clientes").select().order("uid").range(a, b)) : [],
      conCuentas ? todas((a, b) => db.from("personal").select().order("uid").range(a, b)) : [],
      conComerciales ? todas((a, b) => db.from("comerciales").select().order("uid").range(a, b)) : [],
      pedir(db.from("limites_avisos").select("ingreso, aprobacion").maybeSingle()),
    ]);

    const transformadores = trafos.map(leerTransformador);
    const porId = new Map(transformadores.map((t) => [t.id, t]));
    return {
      empresas: empresas
        .map((e) => ({ ...leerEmpresa(e), ...(conFacturacion ? {} : { facturacion: undefined }) }))
        .sort(porNombre),
      transformadores,
      equipos: ordenes.map((o) => leerOrden(o, o.transformador ? porId.get(o.transformador) : undefined)),
      cuentas: clientes.map((c) => ({ uid: c.uid, email: c.email, empresa: c.empresa, baja: fecha(c.baja) })),
      personal: personal.flatMap((p) => (esRolPersonal(p.rol) ? [{ uid: p.uid, email: p.email, rol: p.rol, baja: fecha(p.baja) }] : [])),
      comerciales: comerciales.map((c) => ({ uid: c.uid, nombre: c.nombre, email: c.email, baja: fecha(c.baja) })).sort(porNombre),
      avisos: leerLimites(limites),
    };
  }

  async guardarAvisos({ ingreso, aprobacion }: LimitesAvisos): Promise<void> {
    await cambiar(obtenerCliente().from("limites_avisos").update({ ingreso, aprobacion }).eq("id", true).select("id"));
  }

  async guardarEstado(codigo: string, estado: EstadoReparacion, etapas: Partial<Record<EstadoReparacion, Date>>): Promise<void> {
    await cambiar(
      obtenerCliente()
        .from("ordenes")
        .update({
          estado,
          etapa_ingresado: iso(etapas.ingresado),
          etapa_diagnostico: iso(etapas.diagnostico),
          etapa_presupuesto: iso(etapas.presupuesto),
          etapa_reparacion: iso(etapas.reparacion),
          etapa_ensayos: iso(etapas.ensayos),
          etapa_listo: iso(etapas.listo),
          etapa_entregado: iso(etapas.entregado),
        })
        .eq("codigo", codigo)
        .select("codigo"),
    );
  }

  async crearOrden(datos: DatosOrden, empresa: string, ingreso: Date): Promise<EquipoTaller> {
    for (let intento = 0; ; intento++) {
      const pedido = await obtenerCliente()
        .from("ordenes")
        .insert({ codigo: generarCodigo(), empresa, etapa_ingresado: iso(ingreso), ...ordenParaGuardar(datos) })
        .select(ORDEN_CON_ARCHIVOS)
        .single();
      // El código es aleatorio: si ya existe, algo muy improbable, se prueba con otro.
      if (pedido.error?.code === "23505" && intento < 4) continue;
      if (pedido.error) throw errorDePanel(pedido.error);
      return leerOrden(pedido.data, undefined);
    }
  }

  async corregirOrdenSinTrafo(codigo: string, empresa: string, ingreso: Date): Promise<void> {
    await cambiar(
      obtenerCliente()
        .from("ordenes")
        .update({ empresa, etapa_ingresado: iso(ingreso) })
        .eq("codigo", codigo)
        .is("transformador", null)
        .select("codigo"),
    );
  }

  async asignarTrafo(
    orden: EquipoTaller,
    trafo: string | { empresa: string; datos: DatosTransformador },
  ): Promise<{ equipo: EquipoTaller; transformador: Transformador }> {
    const db = obtenerCliente();
    let id: string;
    if (typeof trafo === "string") {
      id = trafo;
      // La empresa y el N.º T con el que ingresó los copia la base del transformador.
      await cambiar(db.from("ordenes").update({ transformador: id }).eq("codigo", orden.codigo).is("transformador", null).select("codigo"));
    } else {
      // El alta y la asignación van juntas, en la base: si una falla, no queda la otra.
      const { empresa, numero, provisorio, numero_t, equipo, uso, placa } = { empresa: trafo.empresa, ...trafoParaGuardar(trafo.datos) };
      const nuevo = await pedir(
        db.rpc("asignar_transformador_nuevo", {
          p_orden: orden.codigo,
          p_empresa: empresa,
          p_numero: numero,
          p_provisorio: provisorio,
          p_numero_t: numero_t,
          p_equipo: equipo,
          p_uso: uso,
          p_placa: placa,
        }),
      );
      id = nuevo.id;
    }
    const [guardada, asignado] = await Promise.all([
      pedir(db.from("ordenes").select(ORDEN_CON_ARCHIVOS).eq("codigo", orden.codigo).single()),
      pedir(db.from("transformadores").select(TRAFO_CON_CAMBIOS).eq("id", id).single()),
    ]);
    const transformador = leerTransformador(asignado);
    return { equipo: leerOrden(guardada, transformador), transformador };
  }

  async crearTransformador(empresa: string, datos: DatosTransformador): Promise<Transformador> {
    const nuevo = await cambiar(
      obtenerCliente()
        .from("transformadores")
        .insert({ empresa, ...trafoParaGuardar(datos) })
        .select(TRAFO_CON_CAMBIOS),
    );
    return leerTransformador(nuevo);
  }

  async editarEquipo(codigo: string, datos: DatosOrden): Promise<void> {
    await cambiar(obtenerCliente().from("ordenes").update(ordenParaGuardar(datos)).eq("codigo", codigo).select("codigo"));
  }

  /** Si cambia el N.º T, el de antes lo anota la base con la fecha. Sus órdenes lo leen del transformador: no copian nada. */
  async editarTransformador(id: string, datos: DatosTransformador): Promise<void> {
    await cambiar(obtenerCliente().from("transformadores").update(trafoParaGuardar(datos)).eq("id", id).select("id"));
  }

  async obtenerInforme(codigo: string): Promise<InformeGuardado | null> {
    const informe = await pedir(obtenerCliente().from("informes").select().eq("orden", codigo).maybeSingle());
    return informe && { ...leerInforme(informe.datos), ...firmaDe(informe) };
  }

  // Quién guarda y cuándo lo anota la base, con la sesión: no hace falta mandar `por`.
  async guardarInforme(codigo: string, informe: Informe): Promise<void> {
    await cambiar(
      obtenerCliente()
        .from("informes")
        .upsert({ orden: codigo, datos: aJson(informeParaGuardar(informe)) })
        .select("orden"),
    );
  }

  async obtenerDatosTaller(codigo: string): Promise<DatosTallerGuardados | null> {
    const guardados = await pedir(obtenerCliente().from("datos_taller").select().eq("orden", codigo).maybeSingle());
    return guardados && { ...leerDatosTaller(guardados.datos), ...firmaDe(guardados) };
  }

  async guardarDatosTaller(codigo: string, datos: DatosTaller): Promise<void> {
    await cambiar(
      obtenerCliente()
        .from("datos_taller")
        .upsert({ orden: codigo, datos: aJson(datosTallerParaGuardar(datos)) })
        .select("orden"),
    );
  }

  async obtenerProtocolo(codigo: string): Promise<ProtocoloGuardado | null> {
    const protocolo = await pedir(obtenerCliente().from("protocolos").select().eq("orden", codigo).maybeSingle());
    return protocolo && { celdas: leerCeldas(protocolo.celdas), posiciones: leerPosiciones(protocolo.posiciones), ...firmaDe(protocolo) };
  }

  async guardarProtocolo(codigo: string, celdas: Celdas, posiciones: Posiciones): Promise<void> {
    await cambiar(
      obtenerCliente()
        .from("protocolos")
        .upsert({ orden: codigo, celdas: aJson(leerCeldas(celdas)), posiciones })
        .select("orden"),
    );
  }

  async subirArchivo(codigo: string, archivo: File, _por: string, alAvanzar: (fraccion: number) => void): Promise<ArchivoOrden> {
    const { id, ruta } = await subirPdf(codigo, archivo, alAvanzar);
    // Si esto falla, el PDF queda en el bucket sin anotar: no se ve en ningún lado y se puede volver a subir.
    const anotado = await cambiar(
      obtenerCliente().from("archivos").insert({ id, orden: codigo, nombre: archivo.name, ruta, tamano: archivo.size }).select(),
    );
    return leerArchivo(anotado);
  }

  async cambiarBajaArchivo(codigo: string, id: string, baja: boolean): Promise<void> {
    await cambiar(obtenerCliente().from("archivos").update(conFechaDeBaja(baja)).eq("id", id).eq("orden", codigo).select("id"));
  }

  async enlaceArchivo(codigo: string, id: string): Promise<string> {
    const archivo = await pedir(obtenerCliente().from("archivos").select("ruta").eq("id", id).eq("orden", codigo).maybeSingle());
    return enlacePdf(archivo?.ruta);
  }

  async crearEmpresa(datos: DatosEmpresa): Promise<Empresa> {
    return leerEmpresa(await cambiar(obtenerCliente().from("empresas").insert(empresaParaGuardar(datos)).select()));
  }

  async editarEmpresa(id: string, datos: DatosEmpresa): Promise<void> {
    await cambiar(obtenerCliente().from("empresas").update(empresaParaGuardar(datos)).eq("id", id).select("id"));
  }

  async crearCuenta(email: string, empresa: string): Promise<CuentaCliente> {
    return { uid: await crearCuentaEnServidor({ tipo: "cliente", email, empresa }), email, empresa };
  }

  async editarCuenta(uid: string, empresa: string): Promise<void> {
    await cambiar(obtenerCliente().from("clientes").update({ empresa }).eq("uid", uid).select("uid"));
  }

  async crearPersonal(email: string, rol: RolPersonal): Promise<CuentaPersonal> {
    return { uid: await crearCuentaEnServidor({ tipo: "personal", email, rol }), email, rol };
  }

  async editarPersonal(uid: string, rol: RolPersonal): Promise<void> {
    await cambiar(obtenerCliente().from("personal").update({ rol }).eq("uid", uid).select("uid"));
  }

  async crearComercial(nombre: string, email: string): Promise<CuentaComercial> {
    return { uid: await crearCuentaEnServidor({ tipo: "comercial", email, nombre }), nombre, email };
  }

  async editarComercial(uid: string, nombre: string): Promise<void> {
    await cambiar(obtenerCliente().from("comerciales").update({ nombre }).eq("uid", uid).select("uid"));
  }

  async asignarComercial(id: string, comercial: string | undefined): Promise<void> {
    await cambiar(obtenerCliente().from("transformadores").update({ comercial: comercial ?? null }).eq("id", id).select("id"));
  }

  async reenviarAcceso(email: string): Promise<void> {
    await enviarEnlaceClave(email);
  }

  async cambiarBaja(registro: Registro, id: string, baja: boolean): Promise<void> {
    const db = obtenerCliente();
    const valor = conFechaDeBaja(baja);
    switch (registro) {
      case "equipo":
        return void (await cambiar(db.from("ordenes").update(valor).eq("codigo", id).select("baja")));
      case "transformador":
        return void (await cambiar(db.from("transformadores").update(valor).eq("id", id).select("baja")));
      case "empresa":
        return void (await cambiar(db.from("empresas").update(valor).eq("id", id).select("baja")));
      case "cuenta":
        return void (await cambiar(db.from("clientes").update(valor).eq("uid", id).select("baja")));
      case "personal":
        return void (await cambiar(db.from("personal").update(valor).eq("uid", id).select("baja")));
      case "comercial":
        return void (await cambiar(db.from("comerciales").update(valor).eq("uid", id).select("baja")));
    }
  }
}

/** `now` lo entiende la base: la fecha de la baja es la del servidor, no la de la computadora de quien la hace. */
const conFechaDeBaja = (baja: boolean) => ({ baja: baja ? "now" : null });

const firmaDe = (guardado: { por: string | null; actualizado: string }) => ({ actualizado: fecha(guardado.actualizado) ?? null, por: texto(guardado.por) });

function leerEmpresa(e: Fila<"empresas">): Empresa {
  return {
    id: e.id,
    nombre: e.nombre,
    facturacion: leerFacturacion({
      razonSocial: e.razon_social,
      cuit: e.cuit,
      domicilio: e.domicilio,
      telefonos: e.telefonos,
      inicioActividades: e.inicio_actividades,
    }),
    baja: fecha(e.baja),
  };
}

/** Los campos van siempre, aunque sea vacíos: lo que se borró en el formulario no queda guardado. Lo mismo en los de abajo. */
function empresaParaGuardar({ nombre, facturacion }: DatosEmpresa) {
  const datos: Facturacion = facturacionParaGuardar(facturacion) ?? {};
  return {
    nombre,
    razon_social: datos.razonSocial ?? null,
    cuit: datos.cuit ?? null,
    domicilio: datos.domicilio ?? null,
    telefonos: datos.telefonos ?? null,
    inicio_actividades: datos.inicioActividades ?? null,
  };
}

function leerTransformador(t: Fila<"transformadores"> & { cambios_t: Fila<"cambios_t">[] }): Transformador {
  const cambiosT = [...t.cambios_t].sort((a, b) => a.id - b.id).flatMap((c) => {
    const hasta = fecha(c.hasta);
    return hasta ? [{ numeroT: c.numero_t, hasta }] : [];
  });
  return {
    id: t.id,
    empresa: t.empresa,
    numero: t.numero,
    ...(t.provisorio ? { provisorio: true } : {}),
    numeroT: texto(t.numero_t),
    cambiosT: cambiosT.length ? cambiosT : undefined,
    equipo: t.equipo,
    uso: esUso(t.uso) ? t.uso : undefined,
    placa: leerPlaca(t.placa),
    comercial: t.comercial ?? undefined,
    baja: fecha(t.baja),
  };
}

function trafoParaGuardar(datos: DatosTransformador) {
  return {
    numero: datos.numero,
    provisorio: datos.provisorio ?? false,
    numero_t: datos.numeroT || null,
    equipo: datos.equipo,
    uso: datos.uso ?? null,
    placa: datos.placa ? aJson(datos.placa) : null,
  };
}

/** Una orden con lo de su transformador. Sin transformador todavía, está solo en el panel (`faltaTrafo`). */
function leerOrden(o: Fila<"ordenes"> & { archivos: Fila<"archivos">[] }, trafo: Transformador | undefined): EquipoTaller {
  const orden: EquipoTaller = {
    codigo: o.codigo,
    trafo: o.transformador ?? "",
    ...(o.transformador ? {} : { faltaTrafo: true }),
    empresa: o.empresa,
    estado: esEstado(o.estado) ? o.estado : "ingresado",
    equipo: "",
    etapas: leerEtapas((estado) => o[`etapa_${estado}`]),
    actualizado: fecha(o.actualizado) ?? null,
    referencia: texto(o.referencia),
    numeroOrden: texto(o.numero_orden),
    ...(o.numero_orden_temporal ? { numeroOrdenTemporal: true } : {}),
    motivo: texto(o.motivo),
    compromiso: fecha(o.compromiso),
    numeroTIngreso: texto(o.numero_t_ingreso),
    archivos: o.archivos.map(leerArchivo).sort((a, b) => a.subido.getTime() - b.subido.getTime()),
    baja: fecha(o.baja),
  };
  return conTransformador(orden, trafo);
}

function ordenParaGuardar(datos: DatosOrden) {
  return {
    numero_orden: datos.numeroOrden || null,
    numero_orden_temporal: datos.numeroOrdenTemporal ?? false,
    referencia: datos.referencia || null,
    motivo: datos.motivo || null,
    compromiso: iso(datos.compromiso),
  };
}
