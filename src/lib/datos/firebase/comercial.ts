import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { armarTrafosComercial, type OrdenComercial } from "@/lib/dominio/comercial";
import type { PortalComercial } from "@/lib/dominio/tipos";
import type { ComercialRepositorio } from "../repositorios";
import { obtenerFirestore } from "./app";
import { leerSeguimiento } from "./seguimiento";

const texto = (valor: unknown) => (typeof valor === "string" && valor.trim() ? valor.trim() : undefined);

/**
 * Lista de una cuenta comercial. Las reglas le dejan leer solo esto:
 * 1. `comerciales/{uid}`, su perfil (el nombre, y que no esté dado de baja).
 * 2. Los `transformadores` con `comercial` igual a su UID. Traen copiado el nombre de su empresa
 *    (`nombreEmpresa`): las empresas no las lee, porque tienen los datos de facturación.
 * 3. Los `seguimiento` con su UID, que llevan el transformador (`trafo`): el estado y las etapas de cada O.T.,
 *    lo mismo que ve cualquiera con el código. Las `ordenes` (motivo, PDF) no las lee.
 * Lo copia el administrador al elegir el comercial del transformador (ver `PanelFirestore.asignarComercial`).
 */
export class ComercialFirestore implements ComercialRepositorio {
  async obtenerComercial(uid: string): Promise<PortalComercial | null> {
    const db = obtenerFirestore();
    const perfil = await getDoc(doc(db, "comerciales", uid));
    if (!perfil.exists() || perfil.data().baja) return null;

    const [trafos, seguimientos] = await Promise.all([
      getDocs(query(collection(db, "transformadores"), where("comercial", "==", uid))),
      getDocs(query(collection(db, "seguimiento"), where("comercial", "==", uid))),
    ]);
    // Lo dado de baja ya no le corresponde: un transformador que se destruyó o una O.T. cargada por error.
    const activos = trafos.docs.filter((t) => !t.data().baja);
    const ordenes = seguimientos.docs.flatMap((s): OrdenComercial[] => {
      const trafo = texto(s.data().trafo);
      const publico = leerSeguimiento(s.id, s.data());
      return trafo && publico && !s.data().baja ? [{ ...publico, trafo }] : [];
    });
    return {
      nombre: texto(perfil.data().nombre) ?? "",
      trafos: armarTrafosComercial(
        activos.map((t) => {
          const datos = t.data();
          return {
            id: t.id,
            numero: texto(datos.numero) ?? "Sin número",
            provisorio: datos.provisorio === true,
            numeroT: texto(datos.numeroT),
            equipo: texto(datos.equipo) ?? "Transformador",
            nombreEmpresa: texto(datos.nombreEmpresa) ?? "",
          };
        }),
        ordenes,
      ),
    };
  }
}
