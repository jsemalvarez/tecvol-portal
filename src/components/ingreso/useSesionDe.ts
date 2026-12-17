"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { obtenerAutenticacion } from "@/lib/datos/repositorios";
import { esPersonal } from "@/lib/dominio/roles";
import type { Rol, Sesion } from "@/lib/dominio/tipos";
import { destinoDe } from "./FormularioIngreso";

/**
 * Las partes privadas del sitio: el panel es del personal (cualquier rol); el portal, de los clientes; la lista
 * de transformadores (`/comercial`), de los comerciales.
 */
export type Area = "panel" | "portal" | "comercial";

const areaDe = (rol: Rol): Area => (esPersonal(rol) ? "panel" : rol === "comercial" ? "comercial" : "portal");
const esDe = (area: Area, sesion: Sesion) => areaDe(sesion.rol) === area;

/**
 * Sesión de una página privada. Sin sesión vuelve a /ingresar; con una que no es de esta área, va a su destino.
 * Devuelve la sesión solo cuando es del área pedida (`null` mientras se verifica o se redirige).
 */
export function useSesionDe(area: Area) {
  const router = useRouter();
  const [sesion, setSesion] = useState<Sesion | null | undefined>(undefined);

  useEffect(() => {
    let dejarDeEscuchar = () => {};
    let activo = true;
    obtenerAutenticacion()
      .then((autenticacion) => {
        if (activo) dejarDeEscuchar = autenticacion.observarSesion(setSesion);
      })
      .catch(() => setSesion(null));
    return () => {
      activo = false;
      dejarDeEscuchar();
    };
  }, []);

  useEffect(() => {
    if (sesion === null) router.replace("/ingresar");
    else if (sesion && !esDe(area, sesion)) router.replace(destinoDe(sesion.rol));
  }, [sesion, area, router]);

  const salir = useCallback(async () => {
    const autenticacion = await obtenerAutenticacion();
    await autenticacion.salir();
  }, []);

  return { sesion: sesion && esDe(area, sesion) ? sesion : null, salir };
}
