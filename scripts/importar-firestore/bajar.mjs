// Baja a una carpeta todo Firestore y las cuentas de un proyecto de Firebase. Solo lee: no cambia nada del proyecto.
//
//   node scripts/importar-firestore/bajar.mjs <proyecto> <carpeta>
//
// Usa la sesión de `firebase login` (firebase-tools instalado global). El proyecto hay que escribirlo siempre: el que
// figura por defecto en `.firebaserc` es el de producción. La carpeta queda con datos de clientes y contraseñas
// cifradas: va fuera del repositorio o en `supabase/.temp`, que git ignora, y se borra al terminar.
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const [proyecto, carpeta] = process.argv.slice(2);
if (!proyecto || !carpeta) {
  console.error("Uso: node scripts/importar-firestore/bajar.mjs <proyecto> <carpeta>");
  process.exit(1);
}

const herramientas = join(execSync("npm root -g", { encoding: "utf8" }).trim(), "firebase-tools", "lib");
const require = createRequire(import.meta.url);
const { getGlobalDefaultAccount } = require(join(herramientas, "auth"));
const { requireAuth } = require(join(herramientas, "requireAuth"));
const { Client } = require(join(herramientas, "apiv2"));

const cuenta = getGlobalDefaultAccount();
if (!cuenta) throw new Error("No hay una sesión de Firebase: corra `firebase login`.");
await requireAuth({ user: cuenta.user, tokens: cuenta.tokens, project: proyecto });

const firestore = new Client({ urlPrefix: "https://firestore.googleapis.com", apiVersion: "v1" });
const identidad = new Client({ urlPrefix: "https://identitytoolkit.googleapis.com" });
const raiz = `/projects/${proyecto}/databases/(default)/documents`;

// Todo se lee como estaba en este momento, aunque alguien guarde algo mientras tanto.
const momento = new Date().toISOString();

const colecciones = {};
const ids = [];
for (let pagina; ; ) {
  const { body } = await firestore.post(`${raiz}:listCollectionIds`, { pageSize: 100, readTime: momento, ...(pagina && { pageToken: pagina }) });
  ids.push(...(body.collectionIds ?? []));
  if (!(pagina = body.nextPageToken)) break;
}
for (const id of ids) {
  const documentos = (colecciones[id] = {});
  for (let pagina; ; ) {
    const queryParams = { pageSize: 300, readTime: momento, ...(pagina && { pageToken: pagina }) };
    const { body } = await firestore.get(`${raiz}/${id}`, { queryParams });
    for (const documento of body.documents ?? []) documentos[documento.name.split("/").pop()] = documento.fields ?? {};
    if (!(pagina = body.nextPageToken)) break;
  }
}

const usuarios = [];
for (let pagina; ; ) {
  const pedido = { targetProjectId: proyecto, maxResults: 1000, ...(pagina && { nextPageToken: pagina }) };
  const { body } = await identidad.post("/identitytoolkit/v3/relyingparty/downloadAccount", pedido);
  usuarios.push(...(body.users ?? []));
  if (!body.users?.length || !(pagina = body.nextPageToken)) break;
}
// Con qué se cifraron las contraseñas: sin esto no se pueden comprobar en otro lado.
const { body: configuracion } = await identidad.get(`/admin/v2/projects/${proyecto}/config`);

mkdirSync(carpeta, { recursive: true });
const guardar = (nombre, datos) => writeFileSync(join(carpeta, nombre), JSON.stringify(datos, null, 1));
guardar("firestore.json", { proyecto, momento, colecciones });
guardar("cuentas.json", { proyecto, momento, cifrado: configuracion.signIn?.hashConfig, usuarios });

console.log(`${proyecto}, ${momento}`);
for (const [id, documentos] of Object.entries(colecciones)) console.log(`  ${id}: ${Object.keys(documentos).length}`);
console.log(`  cuentas: ${usuarios.length}`);
