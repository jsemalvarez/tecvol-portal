// Convierte lo que bajó `bajar.mjs` en un archivo SQL para la base nueva. No se conecta a nada.
//
//   node scripts/importar-firestore/convertir.mjs <carpeta>      → <carpeta>/importar.sql
//
// Es estricto: ante un campo, un tipo o un caso que no conoce, lo dice y no arma el SQL, para no perder nada callado.
// El SQL es un solo bloque, que entra entero o no entra. Corre solo en una base con las migraciones aplicadas y sin
// datos, y al final cuenta lo que entró: si algo no da, no queda nada.
import { randomBytes } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { datosDe, Fecha, uuidDe } from "./formato.mjs";

const carpeta = process.argv[2];
if (!carpeta) {
  console.error("Uso: node scripts/importar-firestore/convertir.mjs <carpeta>");
  process.exit(1);
}
const salida = join(carpeta, "importar.sql");
rmSync(salida, { force: true });

const { proyecto, momento, colecciones } = JSON.parse(readFileSync(join(carpeta, "firestore.json"), "utf8"));
const { proyecto: proyectoCuentas, cifrado, usuarios } = JSON.parse(readFileSync(join(carpeta, "cuentas.json"), "utf8"));
if (proyecto !== proyectoCuentas) throw new Error("Los datos y las cuentas son de proyectos distintos.");

/** Impiden importar: hay que resolverlos antes. */
const errores = [];
/** Para mirar, pero no impiden importar. */
const avisos = [];

const ESTADOS = ["ingresado", "diagnostico", "presupuesto", "reparacion", "ensayos", "listo", "entregado"];
const CONOCIDAS = ["empresas", "personal", "clientes", "comerciales", "transformadores", "ordenes", "seguimiento", "informes", "datosTaller", "protocolos", "consultas", "ajustes"];
for (const id of Object.keys(colecciones)) if (!CONOCIDAS.includes(id)) errores.push(`Colección desconocida: ${id}`);

/** Lee un documento campo por campo. `cerrar` avisa lo que nadie leyó. */
class Documento {
  constructor(ruta, datos) {
    this.ruta = ruta;
    this.datos = datos;
    this.leidos = new Set();
  }
  error(mensaje) {
    errores.push(`${this.ruta}: ${mensaje}`);
  }
  leer(campo, sirve, tipo) {
    this.leidos.add(campo);
    const valor = this.datos[campo];
    if (valor === undefined || valor === null) return null;
    if (sirve(valor)) return valor;
    this.error(`"${campo}" no es ${tipo}`);
    return null;
  }
  /** Sin espacios en las puntas; `null` si no tiene nada escrito. */
  texto(campo) {
    return this.leer(campo, (v) => typeof v === "string", "un texto")?.trim() || null;
  }
  fecha(campo) {
    return this.leer(campo, (v) => v instanceof Fecha, "una fecha")?.iso ?? null;
  }
  si(campo) {
    return this.leer(campo, (v) => typeof v === "boolean", "sí o no") === true;
  }
  entero(campo) {
    return this.leer(campo, Number.isInteger, "un entero");
  }
  lista(campo) {
    return (this.leer(campo, Array.isArray, "una lista") ?? []).map((datos, i) => new Documento(`${this.ruta}.${campo}[${i}]`, datos));
  }
  /** Un objeto que se guarda entero, como está. */
  mapa(campo) {
    const valor = this.leer(campo, esMapa, "un objeto");
    if (valor && conFechas(valor)) this.error(`"${campo}" tiene una fecha adentro`);
    return valor;
  }
  anidado(campo) {
    return new Documento(`${this.ruta}.${campo}`, this.leer(campo, esMapa, "un objeto") ?? {});
  }
  falta(campo, valor) {
    if (valor === null) this.error(`falta "${campo}"`);
    return valor;
  }
  cerrar() {
    for (const campo of Object.keys(this.datos)) if (!this.leidos.has(campo)) this.error(`campo desconocido "${campo}"`);
  }
}
const esMapa = (v) => typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Fecha);
const conFechas = (v) => v instanceof Fecha || (typeof v === "object" && v !== null && Object.values(v).some(conFechas));

/** Los documentos de una colección, por su id. */
const leidos = (coleccion) =>
  new Map(Object.entries(colecciones[coleccion] ?? {}).map(([id, campos]) => [id, new Documento(`${coleccion}/${id}`, datosDe(campos))]));
/** Una fila por documento. */
function filasDe(coleccion, convertir) {
  return [...leidos(coleccion)].map(([id, documento]) => {
    const fila = convertir(id, documento);
    documento.cerrar();
    return fila;
  });
}

// ---- Cuentas ----

const porUid = new Map(usuarios.map((u) => [u.localId, u]));
const base64 = (valor) => {
  const normal = valor.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  return normal.padEnd(Math.ceil(normal.length / 4) * 4, "=");
};
const desdeMs = (ms) => (ms ? new Date(Number(ms)).toISOString() : null);
/** Las que entran: las que tienen un perfil. */
const conPerfil = new Set();

/** El id nuevo de la cuenta de un perfil, y cuándo se creó si el perfil no lo dice. */
function cuentaDe(uid, documento) {
  const usuario = porUid.get(uid);
  if (!usuario) {
    documento.error("no tiene una cuenta para ingresar");
    return { uid: null, creada: null };
  }
  conPerfil.add(uid);
  const email = documento.datos.email;
  if (typeof email === "string" && email.trim().toLowerCase() !== usuario.email?.toLowerCase()) {
    avisos.push(`${documento.ruta}: el email del perfil no es el de la cuenta. Ingresa con el de la cuenta.`);
  }
  return { uid: uuidDe(proyecto, uid), creada: desdeMs(usuario.createdAt) };
}

/** El cifrado de Firebase como lo lee Supabase Auth: la contraseña sigue siendo la misma. */
function claveDe(usuario) {
  if (!usuario.passwordHash || !usuario.salt) return "";
  // Con otra versión, la contraseña se cifró con parámetros de antes, que Firebase no informa.
  if (usuario.version) {
    avisos.push(`Una cuenta (${usuario.localId}) tiene la contraseña con un cifrado viejo: va a tener que elegir otra.`);
    return "";
  }
  const { memoryCost, rounds, saltSeparator, signerKey } = cifrado;
  return `$fbscrypt$v=1,n=${memoryCost},r=${rounds},p=1,ss=${base64(saltSeparator)},sk=${base64(signerKey)}$${base64(usuario.salt)}$${base64(usuario.passwordHash)}`;
}

// El primer administrador se cargó a mano, con `creado` en lugar de `creada`.
const personal = filasDe("personal", (id, d) => {
  const cuenta = cuentaDe(id, d);
  return { uid: cuenta.uid, email: d.falta("email", d.texto("email")), rol: d.falta("rol", d.texto("rol")), creada: d.fecha("creada") ?? d.fecha("creado") ?? cuenta.creada, baja: d.fecha("baja") };
});
const clientes = filasDe("clientes", (id, d) => {
  const cuenta = cuentaDe(id, d);
  return { uid: cuenta.uid, email: d.falta("email", d.texto("email")), empresa: d.falta("empresa", d.texto("empresa")), creada: d.fecha("creada") ?? cuenta.creada, baja: d.fecha("baja") };
});
const comerciales = filasDe("comerciales", (id, d) => {
  const cuenta = cuentaDe(id, d);
  const email = d.falta("email", d.texto("email"));
  return { uid: cuenta.uid, nombre: d.texto("nombre") ?? email, email, creada: d.fecha("creada") ?? cuenta.creada, baja: d.fecha("baja") };
});
const uidsComerciales = new Set(comerciales.map((c) => c.uid));

if (conPerfil.size && (cifrado?.algorithm !== "SCRYPT" || !cifrado.signerKey)) errores.push("Cuentas: falta con qué se cifraron las contraseñas.");
const cuentas = errores.length
  ? []
  : usuarios.flatMap((u) => {
      if (!conPerfil.has(u.localId)) return [];
      const creada = desdeMs(u.createdAt) ?? momento;
      return [
        {
          id: uuidDe(proyecto, u.localId),
          email: u.email.toLowerCase(),
          encrypted_password: claveDe(u),
          created_at: creada,
          last_sign_in_at: desdeMs(u.lastLoginAt),
          // Una deshabilitada a mano en la consola de Firebase sigue sin poder entrar.
          banned_until: u.disabled ? "2999-01-01T00:00:00Z" : null,
        },
      ];
    });
const sinPerfil = usuarios.length - conPerfil.size;
if (sinPerfil) avisos.push(`${sinPerfil} cuenta(s) sin perfil no se importan: hoy tampoco entran a ningún lado.`);

// ---- Datos ----

const empresas = filasDe("empresas", (id, d) => {
  const f = d.anidado("facturacion");
  const fila = {
    id,
    nombre: d.falta("nombre", d.texto("nombre")),
    razon_social: f.texto("razonSocial"),
    cuit: f.texto("cuit"),
    domicilio: f.texto("domicilio"),
    telefonos: f.texto("telefonos"),
    inicio_actividades: f.texto("inicioActividades"),
    creada: d.fecha("creada") ?? momento,
    baja: d.fecha("baja"),
  };
  f.cerrar();
  return fila;
});
const nombres = new Map(empresas.map((e) => [e.id, e.nombre]));

const cambiosT = [];
const transformadores = filasDe("transformadores", (id, d) => {
  for (const c of d.lista("cambiosT")) {
    cambiosT.push({ transformador: id, numero_t: c.falta("numeroT", c.texto("numeroT")), hasta: c.falta("hasta", c.fecha("hasta")) });
    c.cerrar();
  }
  const empresa = d.falta("empresa", d.texto("empresa"));
  const comercial = d.texto("comercial");
  if (comercial && !uidsComerciales.has(uuidDe(proyecto, comercial))) d.error("su comercial no existe");
  // Una copia para el comercial, que no leía las empresas. Ahora el nombre sale siempre de la empresa.
  const copia = d.texto("nombreEmpresa");
  if (copia && copia !== nombres.get(empresa)) avisos.push(`${d.ruta}: el nombre de la empresa copiado es distinto. Queda el de la empresa.`);
  return {
    id,
    empresa,
    numero: d.texto("numero") ?? "Sin número",
    provisorio: d.si("provisorio"),
    numero_t: d.texto("numeroT"),
    equipo: d.texto("equipo") ?? "Transformador",
    uso: d.texto("uso"),
    placa: d.mapa("placa"),
    comercial: comercial && uuidDe(proyecto, comercial),
    creado: d.fecha("creado") ?? momento,
    baja: d.fecha("baja"),
  };
});
const porId = new Map(transformadores.map((t) => [t.id, t]));

const seguimientos = leidos("seguimiento");
const archivos = [];
const ordenes = filasDe("ordenes", (codigo, d) => {
  for (const a of d.lista("archivos")) {
    archivos.push({
      id: a.falta("id", a.texto("id")),
      orden: codigo,
      nombre: a.texto("nombre") ?? "Sin nombre.pdf",
      ruta: a.falta("ruta", a.texto("ruta")),
      tamano: a.entero("tamano") ?? 0,
      subido: a.falta("subido", a.fecha("subido")),
      por: a.texto("por") ?? "",
      baja: a.fecha("baja"),
    });
    a.cerrar();
  }

  const id = d.texto("trafo");
  const faltaTrafo = d.si("faltaTrafo");
  const s = seguimientos.get(codigo);
  seguimientos.delete(codigo);
  const trafo = porId.get(id);
  const empresa = d.falta("empresa", d.texto("empresa"));
  if (faltaTrafo && (id || s)) d.error("dice que le falta el transformador y ya lo tiene");
  if (!faltaTrafo && !s) d.error("no tiene seguimiento");
  if (!faltaTrafo && !id) d.error("es de antes de los transformadores: entre una vez al panel publicado, que se lo asigna");
  if (id && !trafo) d.error("su transformador no existe");
  if (trafo && trafo.empresa !== empresa) d.error("su empresa no es la de su transformador");

  // Copias de datos que ahora salen siempre del transformador.
  const serie = d.texto("serie");
  if (trafo && serie && serie !== trafo.numero) avisos.push(`${d.ruta}: el N.º de trafo copiado es distinto. Queda el del transformador.`);
  d.texto("uso");
  d.mapa("placa");

  const ingreso = d.fecha("ingreso");
  const creada = d.fecha("creada");
  const etapas = Object.fromEntries(ESTADOS.map((e) => [`etapa_${e}`, null]));
  const bajaOrden = d.fecha("baja");
  let [estado, actualizado, baja] = ["ingresado", creada, bajaOrden];
  if (s) {
    estado = s.falta("estado", s.texto("estado"));
    actualizado = s.fecha("actualizado") ?? creada;
    baja = s.fecha("baja");
    if (!baja !== !bajaOrden) d.error("está de baja en un lado y en el otro no");
    const alcanzadas = s.anidado("etapas");
    for (const e of ESTADOS) etapas[`etapa_${e}`] = alcanzadas.fecha(e);
    alcanzadas.cerrar();
    const equipo = s.texto("equipo");
    if (trafo && equipo !== trafo.equipo) avisos.push(`${s.ruta}: la descripción copiada es distinta. Queda la del transformador.`);
    const comercial = s.texto("comercial");
    if (trafo && (comercial && uuidDe(proyecto, comercial)) !== trafo.comercial) avisos.push(`${s.ruta}: el comercial copiado es distinto. Queda el del transformador.`);
    s.texto("trafo");
    s.cerrar();
  } else {
    etapas.etapa_ingresado = ingreso;
  }
  const numeroTrafo = d.texto("numeroTrafo");
  return {
    codigo,
    empresa,
    transformador: id,
    estado,
    ...etapas,
    actualizado: actualizado ?? momento,
    numero_orden: d.texto("numeroOrden"),
    numero_orden_temporal: d.si("numeroOrdenTemporal"),
    referencia: d.texto("referencia"),
    motivo: d.texto("motivo"),
    compromiso: d.fecha("compromiso"),
    // Las cargadas antes de que existieran los transformadores tienen el N.º T como `numeroTrafo`.
    numero_t_ingreso: d.texto("numeroTIngreso") ?? numeroTrafo,
    creada: creada ?? ingreso ?? etapas.etapa_ingresado ?? momento,
    baja,
  };
});
for (const s of seguimientos.values()) s.error("no tiene orden");
const codigos = new Set(ordenes.map((o) => o.codigo));

/** Una planilla de la orden, entera en `columna`. */
const planillas = (coleccion, armar) =>
  filasDe(coleccion, (orden, d) => {
    if (!codigos.has(orden)) d.error("no tiene orden");
    return { orden, ...armar(d), por: d.texto("por"), actualizado: d.fecha("actualizado") ?? momento };
  });
/** Todos los campos menos la firma, que va en sus columnas. */
function enteros(d) {
  const datos = Object.fromEntries(Object.entries(d.datos).filter(([campo]) => campo !== "por" && campo !== "actualizado"));
  for (const campo of Object.keys(datos)) d.leidos.add(campo);
  if (conFechas(datos)) d.error("tiene una fecha adentro");
  return { datos };
}
const informes = planillas("informes", enteros);
const datosTaller = planillas("datosTaller", enteros);
const protocolos = planillas("protocolos", (d) => ({ celdas: d.mapa("celdas") ?? {}, posiciones: d.entero("posiciones") ?? 5 }));

const consultas = filasDe("consultas", (_id, d) => ({
  empresa: d.falta("empresa", d.texto("empresa")),
  nombre: d.falta("nombre", d.texto("nombre")),
  email: d.falta("email", d.texto("email")),
  telefono: d.texto("telefono"),
  localidad: d.texto("localidad"),
  equipo: d.texto("equipo"),
  descripcion: d.falta("descripcion", d.texto("descripcion")),
  estado: d.texto("estado") ?? "nueva",
  creada: d.fecha("creada") ?? momento,
}));

const ajustes = filasDe("ajustes", (id, d) => {
  if (id !== "avisos") d.error("ajuste desconocido");
  return { ingreso: d.entero("ingreso"), aprobacion: d.entero("aprobacion") };
});

// ---- SQL ----

for (const aviso of avisos) console.log(`AVISO  ${aviso}`);
if (errores.length) {
  for (const error of errores) console.error(`ERROR  ${error}`);
  console.error(`\nNo se armó el SQL: ${errores.length} cosa(s) para resolver.`);
  process.exit(1);
}

// Los datos van como JSON entre marcas que no pueden aparecer adentro.
const azar = randomBytes(8).toString("hex");
const marca = `$datos_${azar}$`;
const bloque = `$importar_${azar}$`;
const tablas = [
  ["empresas", empresas],
  ["personal", personal],
  ["clientes", clientes],
  ["comerciales", comerciales],
  ["transformadores", transformadores],
  ["cambios_t", cambiosT],
  ["ordenes", ordenes],
  ["archivos", archivos],
  ["informes", informes],
  ["datos_taller", datosTaller],
  ["protocolos", protocolos],
  ["consultas", consultas],
].filter(([, filas]) => filas.length);

const insertar = ([tabla, filas]) => {
  const columnas = Object.keys(filas[0]).join(", ");
  return `insert into public.${tabla} (${columnas})\nselect ${columnas} from jsonb_populate_recordset(null::public.${tabla}, ${marca}${JSON.stringify(filas)}${marca});`;
};
const contar = ([tabla, filas]) => `  if (select count(*) from ${tabla}) <> ${filas.length} then raise exception 'No entraron todas las filas de ${tabla}'; end if;`;
const conCuentas = [["auth.users", cuentas], ...tablas.map(([tabla, filas]) => [`public.${tabla}`, filas])];

const sql = `-- Datos de ${proyecto} al ${momento}. Tiene datos de clientes y contraseñas cifradas: no compartir.
do ${bloque} begin

  if exists (select 1 from auth.users) or exists (select 1 from public.empresas) or exists (select 1 from public.transformadores)
    or exists (select 1 from public.ordenes) or exists (select 1 from public.consultas)
  then raise exception 'La base ya tiene datos: la importación es solo para una vacía'; end if;

with nuevas as (
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, last_sign_in_at, banned_until,
    -- Vacíos y no nulos: Supabase Auth no puede leer la cuenta si son nulos.
    confirmation_token, recovery_token, email_change, email_change_token_new
  )
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, encrypted_password, created_at,
    '{"provider": "email", "providers": ["email"]}', '{}', created_at, now(), last_sign_in_at, banned_until, '', '', '', ''
  from jsonb_populate_recordset(null::auth.users, ${marca}${JSON.stringify(cuentas)}${marca})
  returning id, email, created_at, last_sign_in_at
)
insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, 'email', jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
  last_sign_in_at, created_at, now()
from nuevas;

${tablas.map(insertar).join("\n\n")}
${ajustes.map((a) => `\nupdate public.limites_avisos set ingreso = ${a.ingreso ?? 30}, aprobacion = ${a.aprobacion ?? 15};\n`).join("")}
${conCuentas.map(contar).join("\n")}

end ${bloque};
`;
writeFileSync(salida, sql);

console.log(`${proyecto}, ${momento} → ${salida}`);
for (const [tabla, filas] of conCuentas) console.log(`  ${tabla}: ${filas.length}`);
