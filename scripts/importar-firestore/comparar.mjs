// Comprueba una importación: lee lo que bajó `bajar.mjs` con el código de antes (el de Firestore, que sigue en git) y la
// base local con el de ahora, como lo ve cada cuenta, y tienen que dar lo mismo.
//
//   node scripts/importar-firestore/comparar.mjs <carpeta>
//
// Solo contra la base local: para entrar como cada cuenta sin su contraseña usa la clave secreta de ahí. En stage y en
// producción corre después el mismo `importar.sql` que se comprobó acá.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { datosDe, Fecha, uuidDe } from "./formato.mjs";

/** El último commit con la app en Firestore. */
const COMMIT = "445e864";
const URL_LOCAL = "http://127.0.0.1:54321";

const carpeta = process.argv[2];
const { SUPABASE_PUBLICA: publica, SUPABASE_SECRETA: secreta } = process.env;
if (!carpeta || !publica || !secreta) {
  console.error("Uso: node scripts/importar-firestore/comparar.mjs <carpeta>, con SUPABASE_PUBLICA y SUPABASE_SECRETA de la base local");
  process.exit(1);
}
process.env.NEXT_PUBLIC_SUPABASE_URL = URL_LOCAL;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = publica;

const { proyecto, colecciones } = JSON.parse(readFileSync(join(carpeta, "firestore.json"), "utf8"));
const { usuarios } = JSON.parse(readFileSync(join(carpeta, "cuentas.json"), "utf8"));

// ---- Un Firestore de solo lectura con lo bajado, para el código de antes ----

class Timestamp {
  constructor(iso) {
    this.iso = iso;
  }
  toDate() {
    return new Date(this.iso);
  }
}
const conTimestamps = (v) =>
  v instanceof Fecha
    ? new Timestamp(v.iso)
    : Array.isArray(v)
      ? v.map(conTimestamps)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, conTimestamps(x)]))
        : v;
const origen = Object.fromEntries(
  Object.entries(colecciones).map(([c, docs]) => [c, new Map(Object.entries(docs).map(([id, campos]) => [id, conTimestamps(datosDe(campos))]))]),
);
const foto = (id, datos) => ({ id, exists: () => datos !== undefined, data: () => datos });
const sinEscribir = () => {
  throw new Error("El código de antes quiso escribir: hay algo sin migrar.");
};
globalThis.firebaseDePrueba = {
  Timestamp,
  FirebaseError: class extends Error {},
  collection: (_db, coleccion) => ({ coleccion, filtros: [] }),
  where: (campo, _igual, valor) => [campo, valor],
  query: (q, ...filtros) => ({ ...q, filtros }),
  doc: (_db, coleccion, id) => ({ coleccion, id }),
  getDoc: async ({ coleccion, id }) => foto(id, origen[coleccion]?.get(id)),
  getDocs: async ({ coleccion, filtros }) => ({
    docs: [...(origen[coleccion] ?? [])].filter(([, d]) => filtros.every(([campo, valor]) => d[campo] === valor)).map(([id, d]) => foto(id, d)),
  }),
};

// ---- Cargar las dos versiones de la app ----

const raiz = new URL("../../", import.meta.url);
const deGit = (ruta) => execFileSync("git", ["show", `${COMMIT}:${ruta}`], { cwd: fileURLToPath(raiz), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const enGit = new Set(execFileSync("git", ["ls-tree", "-r", "--name-only", COMMIT, "src"], { cwd: fileURLToPath(raiz), encoding: "utf8" }).split("\n"));
const NOMBRES = ["Timestamp", "FirebaseError", "collection", "where", "query", "doc", "getDoc", "getDocs"];

/** Los que el código de antes usa para escribir o para ingresar: acá no se llaman. */
const SIN_USO = ["addDoc", "arrayUnion", "deleteField", "runTransaction", "serverTimestamp", "setDoc", "updateDoc", "writeBatch",
  "getApps", "initializeApp", "createUserWithEmailAndPassword", "inMemoryPersistence", "initializeAuth", "sendPasswordResetEmail", "signOut"];
globalThis.firebaseDePrueba.sinEscribir = sinEscribir;

registerHooks({
  resolve(pedido, contexto, seguir) {
    if (pedido.startsWith("firebase/")) return { url: "viejo:///firebase", shortCircuit: true };
    const padre = contexto.parentURL ?? "";
    const propio = pedido.startsWith("@/") || (pedido.startsWith(".") && (padre.startsWith("viejo:") || padre.includes("/src/")));
    if (!propio) return seguir(pedido, contexto);
    const viejo = padre.startsWith("viejo:");
    const base = pedido.startsWith("@/") ? new URL(`src/${pedido.slice(2)}`, viejo ? "viejo:///" : raiz) : new URL(pedido, padre);
    for (const final of ["", ".ts", "/index.ts"]) {
      const url = base.href + final;
      if (!url.endsWith(".ts")) continue;
      if (viejo ? enGit.has(url.slice("viejo:///".length)) : existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
    throw new Error(`No se encuentra ${pedido} desde ${padre}`);
  },
  load(url, contexto, seguir) {
    if (url === "viejo:///firebase") {
      const source = [
        `const { ${NOMBRES.join(", ")}, sinEscribir } = globalThis.firebaseDePrueba;`,
        `export { ${NOMBRES.join(", ")} };`,
        ...SIN_USO.map((n) => `export const ${n} = sinEscribir;`),
      ].join("\n");
      return { format: "module", source, shortCircuit: true };
    }
    if (url === "viejo:///src/lib/datos/firebase/app.ts") {
      return { format: "module", source: "export const obtenerFirestore = () => ({});\nexport const obtenerAuth = () => ({});", shortCircuit: true };
    }
    if (!url.endsWith(".ts")) return seguir(url, contexto);
    const codigo = url.startsWith("viejo:") ? deGit(url.slice("viejo:///".length)) : readFileSync(fileURLToPath(url), "utf8");
    return { format: "module", source: stripTypeScriptTypes(codigo, { mode: "transform" }), shortCircuit: true };
  },
});

const antes = (archivo) => import(`viejo:///src/lib/datos/firebase/${archivo}.ts`);
const ahora = (archivo) => import(new URL(`src/lib/datos/supabase/${archivo}.ts`, raiz).href);
const [{ PanelFirestore }, { PortalFirestore }, { ComercialFirestore }, { SeguimientoFirestore }] = await Promise.all(["panel", "portal", "comercial", "seguimiento"].map(antes));
const [{ PanelSupabase }, { PortalSupabase }, { ComercialSupabase }, { SeguimientoSupabase }, { obtenerCliente }] = await Promise.all(["panel", "portal", "comercial", "seguimiento", "cliente"].map(ahora));

const { createClient } = await import("@supabase/supabase-js");
const servidor = createClient(URL_LOCAL, secreta, { auth: { persistSession: false, autoRefreshToken: false } });

// ---- Comparar ----

const nuevoUid = new Map(usuarios.map((u) => [u.localId, uuidDe(proyecto, u.localId)]));
/** Sin los vacíos (una lista sin nada también) y con los ids nuevos de las cuentas. Las listas con id o código, ordenadas: cada página las ordena. */
function parejo(v) {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "string") return nuevoUid.get(v) ?? v;
  if (Array.isArray(v)) {
    const lista = v.map(parejo);
    const clave = ["uid", "id", "codigo"].find((c) => lista.length && lista.every((x) => typeof x?.[c] === "string"));
    return clave ? lista.sort((a, b) => (a[clave] < b[clave] ? -1 : 1)) : lista;
  }
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).flatMap(([k, x]) => (x === undefined || (Array.isArray(x) && !x.length) ? [] : [[k, parejo(x)]])));
  return v;
}

let comparadas = 0;
const distintas = [];
/** Dónde está la primera diferencia, sin mostrar los datos. */
function diferencia(a, b, ruta = "") {
  if (isDeepStrictEqual(a, b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = diferencia(a[k], b[k], `${ruta}.${k}`);
      if (d) return d;
    }
  }
  return `${ruta || "todo"} (antes ${a === undefined ? "vacío" : typeof a}, ahora ${b === undefined ? "vacío" : typeof b})`;
}
function comparar(que, a, b) {
  comparadas++;
  const d = diferencia(parejo(a), parejo(b));
  if (d) distintas.push(`${que}: ${d}`);
}

/** Entra en la base local como esa cuenta, sin su contraseña. */
async function entrar(email) {
  const { data, error } = await servidor.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const { error: alEntrar } = await obtenerCliente().auth.verifyOtp({ token_hash: data.properties.hashed_token, type: "magiclink" });
  if (alEntrar) throw alEntrar;
}
const salir = () => obtenerCliente().auth.signOut({ scope: "local" });
const emailDe = (uid) => usuarios.find((u) => u.localId === uid).email;
const habilitada = (uid) => !usuarios.find((u) => u.localId === uid).disabled;
const docs = (coleccion) => [...(origen[coleccion] ?? [])];

// Cualquiera, sin cuenta: cada código que existe.
for (const [codigo] of docs("ordenes")) {
  comparar(`consulta pública ${codigo}`, await new SeguimientoFirestore().obtenerPorCodigo(codigo), await new SeguimientoSupabase().obtenerPorCodigo(codigo));
}

// El personal: el panel completo, según su rol, y las planillas de cada orden.
const vistos = new Set();
for (const [uid, perfil] of docs("personal")) {
  if (perfil.baja || !habilitada(uid) || vistos.has(perfil.rol)) continue;
  vistos.add(perfil.rol);
  await entrar(emailDe(uid));
  const [viejo, nuevo] = [new PanelFirestore(), new PanelSupabase()];
  comparar(`panel como ${perfil.rol}`, await viejo.obtenerTaller(perfil.rol), await nuevo.obtenerTaller(perfil.rol));
  for (const [codigo] of docs("ordenes")) {
    for (const planilla of ["obtenerInforme", "obtenerDatosTaller", "obtenerProtocolo"]) {
      comparar(`${planilla} ${codigo}`, await viejo[planilla](codigo), await nuevo[planilla](codigo));
    }
  }
  await salir();
}

/** Antes el portal recibía quién subió cada PDF, sin mostrarlo. Ahora la base no se lo manda al cliente. */
const sinFirma = (portal) =>
  portal && { ...portal, equipos: portal.equipos.map((e) => ({ ...e, archivos: e.archivos?.map((a) => ({ ...a, por: "" })) })) };
for (const [uid] of docs("clientes")) {
  if (!habilitada(uid)) continue;
  await entrar(emailDe(uid));
  comparar(`portal de ${uid}`, sinFirma(await new PortalFirestore().obtenerPortal(uid)), await new PortalSupabase().obtenerPortal());
  await salir();
}
for (const [uid] of docs("comerciales")) {
  if (!habilitada(uid)) continue;
  await entrar(emailDe(uid));
  comparar(`lista del comercial ${uid}`, await new ComercialFirestore().obtenerComercial(uid), await new ComercialSupabase().obtenerComercial());
  await salir();
}

// Lo que ninguna página muestra: dónde está cada PDF y las consultas.
const filas = async (pedido) => {
  const { data, error } = await pedido;
  if (error) throw error;
  return data;
};
const rutas = docs("ordenes").flatMap(([, o]) => (o.archivos ?? []).map((a) => ({ id: a.id, ruta: a.ruta })));
comparar("rutas de los PDF", rutas, await filas(servidor.from("archivos").select("id, ruta")));
const enTexto = (lista) => lista.map((c) => JSON.stringify(Object.entries(c).filter(([, v]) => v).sort())).sort();
comparar(
  "consultas",
  enTexto(docs("consultas").map(([, c]) => ({ ...c, creada: c.creada.toDate().getTime() }))),
  enTexto((await filas(servidor.from("consultas").select("empresa, nombre, email, telefono, localidad, equipo, descripcion, estado, creada"))).map((c) => ({ ...c, creada: new Date(c.creada).getTime() }))),
);

for (const d of distintas) console.error(`DISTINTO  ${d}`);
console.log(`${comparadas} comparaciones, ${distintas.length} distintas.`);
process.exit(distintas.length ? 1 : 0);
