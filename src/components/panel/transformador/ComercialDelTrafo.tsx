"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { activos, type Transformador } from "@/lib/dominio/tipos";
import { nombreTrafo } from "@/lib/dominio/trafo";
import { Dialogo, ErrorFormulario, mensajeDeError } from "../Dialogo";
import type { ApiPanel } from "../PaginaPanel";

const enlace = "font-semibold underline decoration-naranja decoration-2 underline-offset-4";

/**
 * El comercial que consiguió el transformador. Solo el administrador lo ve y lo elige: desde ahí el comercial ve
 * este transformador en su lista, con el estado de todas sus O.T., también las de antes.
 */
export function ComercialDelTrafo({ api, trafo }: { api: ApiPanel; trafo: Transformador }) {
  const [abierto, setAbierto] = useState(false);
  if (!api.puede("comerciales")) return null;
  const actual = trafo.comercial ? api.taller.comerciales.find((c) => c.uid === trafo.comercial) : undefined;

  return (
    <section aria-labelledby="comercial-trafo" className="max-w-[60ch] border-t-[3px] border-acero pt-5">
      <h2 id="comercial-trafo" className="rotulo text-base">
        Comercial
      </h2>
      {trafo.comercial ? (
        <p className="mt-2 text-[0.9375rem]">
          Lo consiguió <strong className="font-semibold">{actual?.nombre ?? "un comercial que ya no está en la lista"}</strong>
          {actual?.baja ? ", con la cuenta dada de baja: ya no entra a verlo" : ". Lo ve en su lista, con el estado de cada O.T."}
        </p>
      ) : (
        <p className="mt-2 text-[0.9375rem]">Ninguno. Si lo consiguió un comercial, elíjalo para que lo vea en su lista con el estado de cada O.T.</p>
      )}
      <button type="button" onClick={() => setAbierto(true)} className="placa-secundaria mt-4">
        {trafo.comercial ? "Cambiar el comercial" : "Elegir el comercial"}
      </button>
      <Dialogo abierto={abierto} titulo="Comercial del transformador" onCerrar={() => setAbierto(false)}>
        {abierto && <Formulario api={api} trafo={trafo} onListo={() => setAbierto(false)} />}
      </Dialogo>
    </section>
  );
}

function Formulario({ api, trafo, onListo }: { api: ApiPanel; trafo: Transformador; onListo: () => void }) {
  const id = useId();
  const [elegido, setElegido] = useState(trafo.comercial ?? "");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  // Los dados de baja no se eligen; el que ya tiene, aunque esté dado de baja, queda en la lista para no perderlo.
  const opciones = api.taller.comerciales.filter((c) => !c.baja || c.uid === trafo.comercial);
  const nombreDe = (uid: string) => api.taller.comerciales.find((c) => c.uid === uid)?.nombre ?? "el comercial";

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    if (elegido === (trafo.comercial ?? "")) return onListo();
    setError(null);
    setGuardando(true);
    try {
      await api.acciones.asignarComercial(trafo.id, elegido || undefined);
      api.avisar(
        elegido
          ? `${nombreDe(elegido)} ya ve el transformador ${nombreTrafo(trafo)} en su lista.`
          : `El transformador ${nombreTrafo(trafo)} quedó sin comercial.`,
        () => api.acciones.asignarComercial(trafo.id, trafo.comercial),
      );
      onListo();
    } catch (e) {
      setError(mensajeDeError(e));
      setGuardando(false);
    }
  }

  if (activos(api.taller.comerciales).length === 0 && !trafo.comercial) {
    return (
      <p className="max-w-[56ch]">
        Todavía no hay comerciales.{" "}
        <Link href="/panel/comerciales" className={enlace}>
          Créelo en Comerciales
        </Link>{" "}
        y después vuelva a este transformador para elegirlo.
      </p>
    );
  }

  return (
    <form onSubmit={guardar} noValidate className="flex flex-col gap-6">
      <p className="max-w-[56ch]">
        Transformador <strong className="font-semibold">{nombreTrafo(trafo)}</strong>. El comercial lo ve con su empresa y el estado de
        cada O.T., también las que tuvo antes. No ve el motivo, los informes ni los PDF.
      </p>
      <ErrorFormulario texto={error} />
      <div>
        <label htmlFor={`${id}-comercial`} className="rotulo block text-[0.9375rem]">
          Lo consiguió
        </label>
        <select id={`${id}-comercial`} value={elegido} onChange={(e) => setElegido(e.target.value)} className="renglon mt-1 max-w-[32rem]">
          <option value="">Ningún comercial</option>
          {opciones.map((c) => (
            <option key={c.uid} value={c.uid}>
              {c.baja ? `${c.nombre} (dado de baja)` : c.nombre}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="placa self-start" disabled={guardando}>
        {guardando ? "Guardando…" : "Guardar"}
      </button>
    </form>
  );
}
