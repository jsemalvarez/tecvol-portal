"use client";

import { useCallback, useEffect, useState } from "react";
import { useSesionDe } from "@/components/ingreso/useSesionDe";
import { obtenerComercial } from "@/lib/datos/repositorios";
import type { PortalComercial, Sesion } from "@/lib/dominio/tipos";

export type EstadoComercial =
  | { fase: "verificando" }
  | { fase: "cargando"; sesion: Sesion }
  | { fase: "sin-perfil"; sesion: Sesion }
  | { fase: "error"; sesion: Sesion }
  | { fase: "listo"; sesion: Sesion; comercial: PortalComercial };

/** Sesión de la cuenta comercial y sus transformadores, con el estado de cada uno. */
export function useComercial() {
  const { sesion, salir } = useSesionDe("comercial");
  const [carga, setCarga] = useState<
    { uid: string; fase: "sin-perfil" | "error" } | { uid: string; fase: "listo"; comercial: PortalComercial } | null
  >(null);
  const [intento, setIntento] = useState(0);
  const uid = sesion?.uid ?? null;

  useEffect(() => {
    if (!uid) return;
    let activo = true;
    obtenerComercial()
      .then((repositorio) => repositorio.obtenerComercial(uid))
      .then((comercial) => {
        if (activo) setCarga(comercial ? { uid, fase: "listo", comercial } : { uid, fase: "sin-perfil" });
      })
      .catch(() => {
        if (activo) setCarga({ uid, fase: "error" });
      });
    return () => {
      activo = false;
    };
  }, [uid, intento]);

  const reintentar = useCallback(() => {
    setCarga(null);
    setIntento((n) => n + 1);
  }, []);

  let estado: EstadoComercial = { fase: "verificando" };
  if (sesion) {
    if (!carga || carga.uid !== sesion.uid) estado = { fase: "cargando", sesion };
    else if (carga.fase === "listo") estado = { fase: "listo", sesion, comercial: carga.comercial };
    else estado = { fase: carga.fase, sesion };
  }

  return { estado, reintentar, salir };
}
