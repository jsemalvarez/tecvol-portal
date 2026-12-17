"use client";

import Link from "next/link";
import { TornillosMarco } from "@/components/inicio/TornillosMarco";
import { CUENTAS_DE_PRUEBA } from "@/lib/datos/local/autenticacion";
import { CLAVE_CUENTAS_NUEVAS } from "@/lib/datos/local/datos";
import { modoDatos } from "@/lib/datos/repositorios";
import { activos, type CuentaComercial } from "@/lib/dominio/tipos";
import { PaginaPanel, type ApiPanel } from "./PaginaPanel";
import { ReenviarAcceso } from "./ReenviarAcceso";

const enlace = "cursor-pointer text-[0.9375rem] font-semibold underline decoration-naranja decoration-2 underline-offset-4";

/**
 * Perfiles comerciales: personas de afuera de Tecvol que le consiguen transformadores al taller. Cada uno entra
 * con su cuenta y ve solo los transformadores que el administrador le asigna desde la ficha de cada uno.
 */
export function PanelComerciales() {
  return (
    <PaginaPanel
      seccion="comerciales"
      nota={
        <>
          <strong className="font-semibold">El comercial solo mira.</strong> Ve los transformadores que usted le asigna, con su empresa y el
          estado de cada O.T. No ve O.T. de otros transformadores, informes, PDF ni datos de facturación.
        </>
      }
    >
      {(api) => <Comerciales api={api} />}
    </PaginaPanel>
  );
}

function Comerciales({ api }: { api: ApiPanel }) {
  const vigentes = activos(api.taller.comerciales);
  const bajas = api.taller.comerciales.filter((c) => c.baja);
  return (
    <div className="mt-10 flex flex-col gap-10">
      <p className="max-w-[64ch] text-lg">
        Para que un comercial vea un transformador, ábralo en{" "}
        <Link href="/panel/transformadores" className={enlace}>
          Transformadores
        </Link>{" "}
        y elíjalo en «Comercial». Ve también las O.T. que el transformador tuvo antes.
      </p>
      <Lista api={api} titulo="Comerciales activos" cuentas={vigentes} />
      {bajas.length > 0 && <Lista api={api} titulo="Dados de baja" cuentas={bajas} />}
    </div>
  );
}

function Lista({ api, titulo, cuentas }: { api: ApiPanel; titulo: string; cuentas: CuentaComercial[] }) {
  return (
    <section aria-label={titulo} className="marco">
      <TornillosMarco />
      <div className="marco-cabecera">
        <h2 className="rotulo text-base">{titulo}</h2>
        <span className="rotulo text-base">{cuentas.length}</span>
      </div>
      {cuentas.length === 0 ? (
        <p className="marco-cuerpo">Todavía no hay comerciales. Créelos con «Nuevo comercial».</p>
      ) : (
        <ul>
          {cuentas.map((cuenta) => {
            const trafos = activos(api.taller.transformadores).filter((t) => t.comercial === cuenta.uid).length;
            return (
              <li key={cuenta.uid} className="marco-fila flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-[var(--marco-px)] py-4">
                <div className="min-w-0">
                  <p className={`font-semibold leading-snug ${cuenta.baja ? "text-grafito" : ""}`}>{cuenta.nombre}</p>
                  <p className="text-[0.9375rem] leading-snug">
                    {cuenta.email} · {trafos === 0 ? "sin transformadores" : trafos === 1 ? "1 transformador" : `${trafos} transformadores`}
                    {modoDatos === "local" && (
                      <span className="text-grafito">
                        {" "}
                        · contraseña de prueba: {CUENTAS_DE_PRUEBA.find((c) => c.email === cuenta.email)?.clave ?? CLAVE_CUENTAS_NUEVAS}
                      </span>
                    )}
                  </p>
                </div>
                <Acciones api={api} cuenta={cuenta} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Acciones({ api, cuenta }: { api: ApiPanel; cuenta: CuentaComercial }) {
  if (cuenta.baja) {
    return (
      <button type="button" onClick={() => api.reactivar("comercial", cuenta.uid, cuenta.nombre)} className={enlace}>
        Reactivar
      </button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <ReenviarAcceso api={api} email={cuenta.email} className={enlace} />
      <button
        type="button"
        onClick={() => api.abrir({ tipo: "editar-comercial", cuenta })}
        className={enlace}
        aria-label={`Cambiar el nombre de ${cuenta.nombre}`}
      >
        Cambiar nombre
      </button>
      <button
        type="button"
        onClick={() => api.darDeBaja("comercial", cuenta.uid, cuenta.nombre)}
        className={enlace}
        aria-label={`Dar de baja la cuenta de ${cuenta.nombre}`}
      >
        Dar de baja
      </button>
    </div>
  );
}
