// Lo que comparten la conversión y la comparación.
import { createHash } from "node:crypto";

/** Una fecha de Firestore, tal como la da su API: en texto, con los microsegundos. */
export class Fecha {
  constructor(iso) {
    this.iso = iso;
  }
}

/** Un valor de la API de Firestore (`{ stringValue: "…" }`) como valor simple. Las fechas quedan como `Fecha`. */
export function valorDe(crudo) {
  const [tipo, valor] = Object.entries(crudo)[0];
  switch (tipo) {
    case "nullValue":
      return null;
    case "stringValue":
    case "booleanValue":
      return valor;
    case "integerValue":
    case "doubleValue": {
      const numero = Number(valor);
      if (!Number.isFinite(numero) || (tipo === "integerValue" && !Number.isSafeInteger(numero))) throw new Error(`Número que no entra en JSON: ${valor}`);
      return numero;
    }
    case "timestampValue":
      return new Fecha(valor);
    case "mapValue":
      return datosDe(valor.fields ?? {});
    case "arrayValue":
      return (valor.values ?? []).map(valorDe);
    default:
      throw new Error(`Tipo de dato desconocido: ${tipo}`);
  }
}

export const datosDe = (campos) => Object.fromEntries(Object.entries(campos).map(([campo, crudo]) => [campo, valorDe(crudo)]));

/** El identificador de una cuenta en Supabase (un UUID) según el de Firebase: siempre el mismo para la misma cuenta. */
export function uuidDe(proyecto, uid) {
  const hash = createHash("sha256").update(`firebase:${proyecto}:${uid}`).digest();
  hash[6] = (hash[6] & 0x0f) | 0x80; // versión 8: armado a medida
  hash[8] = (hash[8] & 0x3f) | 0x80;
  return hash.toString("hex", 0, 16).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
}
