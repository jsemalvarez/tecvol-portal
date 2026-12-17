"use client";

import { useState, type ReactNode } from "react";
import { Alerta } from "@/components/iconos";
import { TornillosMarco } from "@/components/inicio/TornillosMarco";
import { EsqueletoAcceso } from "@/components/ingreso/piezas";
import { CargaPortal, Chevron, LineaEtapas, plural, TextoEstado } from "@/components/portal/piezas";
import { Senal } from "@/components/senal/Senal";
import { PICTOGRAMA_DE_FORMA } from "@/components/senal/pictogramas";
import { modoDatos } from "@/lib/datos/repositorios";
import { agruparTrafosComercial, ordenActual } from "@/lib/dominio/comercial";
import { DEFINICIONES, FORMAS } from "@/lib/dominio/estados";
import { formatearFecha } from "@/lib/dominio/fechas";
import type { PortalComercial, TrafoComercial } from "@/lib/dominio/tipos";
import { nombreTrafo } from "@/lib/dominio/trafo";
import { useComercial } from "./useComercial";

/** La clave de las señales, contada para el comercial: el presupuesto lo aprueba la empresa, no él. */
const SENALES = FORMAS.map((f) => (f.forma === "obligacion" ? { ...f, indica: "Espera la aprobación de la empresa" } : f));

/**
 * Lo que ve una cuenta comercial: solo los transformadores que el taller le asignó, con su empresa y el estado de
 * su O.T. más nueva. Cada fila se abre para ver las etapas y las veces que pasó antes por el taller. Solo mira.
 */
export function PaginaComercial() {
  const { estado, reintentar, salir } = useComercial();
  const sesion = estado.fase === "verificando" ? null : estado.sesion;
  const comercial = estado.fase === "listo" ? estado.comercial : null;
  const grupos = comercial ? agruparTrafosComercial(comercial.trafos) : null;

  let contenido: ReactNode;
  if (estado.fase === "verificando" || estado.fase === "cargando") {
    contenido = <CargaPortal />;
  } else if (estado.fase === "sin-perfil") {
    contenido = <p className="mt-8 max-w-[56ch] text-lg">Su cuenta no tiene un perfil comercial activo. Comuníquese con el taller.</p>;
  } else if (estado.fase === "error") {
    contenido = (
      <div className="mt-8 flex flex-col items-start gap-5">
        <p role="alert" className="flex max-w-[52ch] items-start gap-2 text-lg font-medium text-rojo">
          <Alerta className="mt-1 size-5 shrink-0" />
          No se pudieron cargar sus transformadores. Revise su conexión e intente de nuevo.
        </p>
        <button type="button" onClick={reintentar} className="placa-secundaria">
          Reintentar
        </button>
      </div>
    );
  } else if (estado.comercial.trafos.length === 0) {
    contenido = (
      <p className="mt-8 max-w-[56ch] text-lg">
        Todavía no tiene transformadores asignados. Cuando el taller le asigne uno, aparece acá con su estado.
      </p>
    );
  } else {
    contenido = <Lista comercial={estado.comercial} />;
  }

  return (
    <EsqueletoAcceso
      derecha={
        sesion ? (
          <div className="flex items-center gap-5">
            <span className="hidden text-[0.9375rem] md:inline">{sesion.email}</span>
            <button type="button" onClick={salir} className="placa-secundaria">
              Salir
            </button>
          </div>
        ) : null
      }
      banda={
        <>
          <p className="max-w-[60ch] text-[0.9375rem]">
            <strong className="font-semibold">El estado de cada transformador lo carga el taller.</strong> Para consultar por uno, por su
            presupuesto o por la entrega, comuníquese con el taller.
          </p>
          {modoDatos === "local" && (
            <p className="rounded-[0.25rem] border-2 border-dashed border-acero px-4 py-3 text-[0.9375rem]">
              <span className="rotulo block text-[0.8125rem]">Datos de prueba</span>
              Los transformadores y las empresas son de ejemplo.
            </p>
          )}
        </>
      }
    >
      <section
        aria-labelledby="titulo-comercial"
        aria-busy={estado.fase === "verificando" || estado.fase === "cargando"}
        className="mx-auto w-full max-w-[1500px] flex-1 px-7 pb-20 pt-10 sm:px-12 sm:pt-14 xl:px-24"
      >
        <p className="rotulo text-[0.9375rem] text-grafito">{comercial?.nombre || "Comercial"}</p>
        <h1 id="titulo-comercial" className="mt-2 font-cartel text-[3rem] font-bold leading-[0.92] sm:text-[4rem]">
          Sus transformadores
        </h1>
        {grupos && comercial && comercial.trafos.length > 0 && (
          <p className="mt-4 text-lg">
            {plural(grupos.enTaller.length, "en el taller", "en el taller")} · {plural(grupos.entregados.length, "entregado", "entregados")}
            {grupos.sinIngresar.length > 0 && <> · {plural(grupos.sinIngresar.length, "sin ingresar", "sin ingresar")}</>}
          </p>
        )}
        {contenido}
      </section>
    </EsqueletoAcceso>
  );
}

function Lista({ comercial }: { comercial: PortalComercial }) {
  const { enTaller, entregados, sinIngresar } = agruparTrafosComercial(comercial.trafos);
  return (
    <div className="mt-10 grid gap-x-12 gap-y-12 lg:grid-cols-12">
      <div className="flex flex-col gap-10 lg:col-span-8">
        {enTaller.length > 0 && <Tabla id="en-taller" titulo="En el taller" trafos={enTaller} />}
        {entregados.length > 0 && <Tabla id="entregados" titulo="Entregados" trafos={entregados} />}
        {sinIngresar.length > 0 && <Tabla id="sin-ingresar" titulo="Todavía no ingresaron" trafos={sinIngresar} />}
      </div>
      <aside aria-labelledby="titulo-claves" className="lg:col-span-4">
        <div className="lg:sticky lg:top-8">
          <h2 id="titulo-claves" className="rotulo border-b-[3px] border-acero pb-2 text-[0.9375rem]">
            Cómo leer las señales
          </h2>
          <ul>
            {SENALES.map((f) => (
              <li key={f.forma} className="flex items-center gap-4 border-b border-acero py-3">
                <Senal forma={f.forma} pictograma={PICTOGRAMA_DE_FORMA[f.forma]} simple className="size-10 shrink-0" />
                <p>
                  <span className="block font-semibold">{f.figura}</span>
                  <span className="text-[0.9375rem] text-grafito">{f.indica}</span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}

const FILA =
  "grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 px-[var(--marco-px)] py-4 text-left sm:grid-cols-[auto_minmax(0,0.85fr)_minmax(0,1.35fr)_auto] sm:gap-x-6";

function Tabla({ id, titulo, trafos }: { id: string; titulo: string; trafos: TrafoComercial[] }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  return (
    <section aria-labelledby={`titulo-${id}`} className="marco">
      <TornillosMarco />
      <div className="marco-cabecera">
        <h2 id={`titulo-${id}`} className="rotulo text-base">
          {titulo}
        </h2>
        <span className="rotulo text-base">{trafos.length}</span>
      </div>
      <ul>
        {trafos.map((trafo) => {
          const orden = ordenActual(trafo);
          const estaAbierto = abierto === trafo.id;
          const panel = `etapas-${trafo.id}`;
          const datos = (
            <span className="col-span-2 col-start-2 row-start-2 min-w-0 sm:col-span-1 sm:col-start-auto sm:row-start-auto">
              <span className="block font-semibold">Trafo {nombreTrafo(trafo)}</span>
              <span className="block text-[0.9375rem]">{trafo.empresa}</span>
              <span className="block text-[0.9375rem]">{trafo.equipo}</span>
            </span>
          );
          // Sin O.T. no hay etapas que mostrar: la fila no se abre.
          if (!orden) {
            return (
              <li key={trafo.id} className="marco-fila">
                <div className={FILA}>
                  <Senal forma="registro" pictograma="ingresado" variante="futura" simple className="size-12 sm:size-14" />
                  <span className="min-w-0">
                    <span className="rotulo block text-lg font-extrabold">Sin ingresar</span>
                    <span className="block text-[0.9375rem]">Todavía no llegó al taller</span>
                  </span>
                  {datos}
                </div>
              </li>
            );
          }
          const definicion = DEFINICIONES[orden.estado];
          const anteriores = trafo.ordenes.slice(1);
          return (
            <li key={trafo.id} className="marco-fila">
              <button
                type="button"
                aria-expanded={estaAbierto}
                aria-controls={panel}
                onClick={() => setAbierto(estaAbierto ? null : trafo.id)}
                className={`${FILA} cursor-pointer transition-colors hover:bg-esmalte focus-visible:outline-offset-[-3px]`}
              >
                <Senal forma={definicion.forma} pictograma={orden.estado} simple className="size-12 sm:size-14" />
                <span className="min-w-0">
                  <span className="rotulo block text-lg font-extrabold">{definicion.rotulo}</span>
                  <span className="block text-[0.9375rem]">
                    <TextoEstado equipo={orden} />
                  </span>
                </span>
                {datos}
                <Chevron abierto={estaAbierto} />
              </button>
              <div id={panel} hidden={!estaAbierto} className="border-t border-dashed border-acero bg-esmalte/60 px-[var(--marco-px)] pb-6 pt-5">
                <LineaEtapas equipo={orden} />
                {anteriores.length > 0 && (
                  <div className="mt-6">
                    <h3 className="rotulo text-[0.8125rem]">Antes pasó por el taller</h3>
                    <ul className="mt-1.5 space-y-1 text-[0.9375rem]">
                      {anteriores.map((o) => (
                        <li key={o.codigo}>
                          {o.etapas.ingresado ? `Ingresó el ${formatearFecha(o.etapas.ingresado)}` : "Sin fecha de ingreso"} ·{" "}
                          <TextoEstado equipo={o} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
