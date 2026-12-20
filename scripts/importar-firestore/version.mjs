// Dice contra qué base corre un sitio, mirando el código que le manda al navegador. Uso: node version.mjs <dirección> [enlace compartido]
const [sitio, compartido] = process.argv.slice(2);
let cookie = "";
if (compartido) {
  const r = await fetch(compartido, { redirect: "manual" });
  cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}
const pedir = (ruta, opciones = {}) => fetch(new URL(ruta, sitio), { redirect: "manual", ...opciones, headers: { cookie, ...opciones.headers } });
const r = await pedir("/ingresar");
const html = await r.text();
const codigos = [...new Set([...html.matchAll(/\/_next\/static\/[^"'\\ ]+?\.js/g)].map((m) => m[0]))];
let base = new Set();
for (const c of codigos) {
  const js = await (await pedir(c)).text();
  for (const m of js.matchAll(/https:\/\/([a-z]{20})\.supabase\.co/g)) base.add(`Supabase ${m[1]}`);
  for (const m of js.matchAll(/projectId:"([a-z-]+)"/g)) base.add(`Firebase ${m[1]}`);
}
const cuentas = await pedir("/api/cuentas", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
console.log(sitio, "|", r.status, "|", codigos.length, "archivos |", [...base].join(", ") || "sin base a la vista", "| /api/cuentas sin sesión:", cuentas.status);
