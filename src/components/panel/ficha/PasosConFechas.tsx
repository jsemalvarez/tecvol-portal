"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import type { EstadoReparacion } from "@/lib/dominio/estados";
import type { Informe } from "@/lib/dominio/informe";
import { anotaSegundaFecha } from "@/lib/dominio/pasos";
import { mensajeDeError } from "../Dialogo";
import { Cotizacion, FilaFecha, guardarFechas, PiePaso, useFechasPaso, useSucio, type PropsPaso } from "./piezas";

interface Fila {
  etapa: EstadoReparacion;
  etiqueta: string;
}

/**
 * Un paso que es sobre todo dos fechas: cada una, con lo que ve la empresa desde ese día. Guardar anota sola la
 * segunda con la fecha de hoy, salvo que se esté guardando la primera (ver `anotaSegundaFecha`). Cuando la va a
 * anotar, el botón lo dice (`marcar`) y es el único: nadie aprueba ni entrega por tocar «Guardar» dos veces.
 */
function PasoConFechas({
  api,
  equipo,
  filas,
  antes,
  despues,
  marcar,
  notaMarcar,
  seguir,
  conGuardar = true,
  nota,
  onSeguir,
  onSucio,
}: PropsPaso & {
  filas: readonly [Fila, Fila];
  antes?: ReactNode;
  despues?: ReactNode;
  /** El botón cuando guardar anota la segunda fecha, y qué pasa al tocarlo. */
  marcar: string;
  notaMarcar: ReactNode;
  /** El botón y la nota cuando se guarda solo lo escrito. */
  seguir?: string;
  conGuardar?: boolean;
  nota?: ReactNode;
}) {
  const id = useId();
  const [primera, segunda] = filas;
  const fechas = useFechasPaso(equipo, [primera.etapa, segunda.etapa]);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  useSucio(fechas.sucias, onSucio);
  const marca = anotaSegundaFecha(equipo.etapas, fechas.valores, primera.etapa, segunda.etapa);

  async function guardar(seguirAlPaso: boolean) {
    setError(null);
    if (!fechas.revisar()) return;
    setGuardando(true);
    try {
      await guardarFechas(api, equipo, fechas, { seguir: seguirAlPaso, marcar: marca ? segunda.etapa : undefined });
      if (seguirAlPaso) onSeguir();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  }

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    guardar(true);
  }

  return (
    <form onSubmit={enviar} noValidate>
      <div className="marco-cuerpo">
        {antes}
        <div className="flex flex-col gap-4">
          {filas.map((f) => (
            <FilaFecha key={f.etapa} id={id} etapa={f.etapa} etiqueta={f.etiqueta} fechas={fechas} />
          ))}
        </div>
        {despues}
      </div>
      <PiePaso
        guardando={guardando}
        seguir={marca ? marcar : seguir}
        onGuardar={conGuardar && !marca ? () => guardar(false) : undefined}
        error={error}
        nota={marca ? notaMarcar : nota}
      />
    </form>
  );
}

/**
 * El paso 4: lo que marcó el diagnóstico, cuándo se envió el presupuesto y cuándo lo aprobó la empresa. La aprobación
 * es la que deja seguir; el envío queda para saber cuánto se tardó en aprobar.
 */
export function PasoPresupuesto({ informe, vaDespues, ...props }: PropsPaso & { informe: Informe | null; vaDespues?: ReactNode }) {
  return (
    <PasoConFechas
      {...props}
      filas={[
        { etapa: "presupuesto", etiqueta: "Enviado el" },
        { etapa: "reparacion", etiqueta: "Aprobado el" },
      ]}
      marcar="Marcar aprobado"
      notaMarcar={
        <>
          Al marcarlo aprobado, queda con la fecha de hoy y la empresa pasa a ver «En reparación».{" "}
          {props.equipo.etapas.presupuesto ? "Si lo aprobó otro día, ponga esa fecha." : "Si todavía no lo aprobó, ponga solo cuándo se envió."}
        </>
      }
      antes={
        <>
          {vaDespues}
          <Cotizacion titulo="Lo que marcó el diagnóstico" inspeccion={informe?.inspeccion ?? {}} className="mb-7" />
        </>
      }
      despues={
        <p className="mt-4 text-[0.9375rem] leading-snug text-grafito">
          La empresa aprueba por fuera de la app; acá se anota cuándo. Desde la aprobación cuenta el aviso de demora de la reparación.
        </p>
      }
    />
  );
}

/** El paso 7: listo para la entrega y entregado. Con «Entregado», la O.T. se cierra. */
export function PasoEntrega({ vaDespues, ...props }: PropsPaso & { vaDespues?: ReactNode }) {
  return (
    <PasoConFechas
      {...props}
      filas={[
        { etapa: "listo", etiqueta: "Desde el" },
        { etapa: "entregado", etiqueta: "El" },
      ]}
      marcar="Marcar entregado"
      notaMarcar={
        <>
          Al marcarlo entregado, queda con la fecha de hoy y la O.T. se cierra.{" "}
          {props.equipo.etapas.listo ? "Si se entregó otro día, ponga esa fecha." : "Si todavía no lo retiraron, ponga solo desde cuándo está listo."}
        </>
      }
      seguir="Guardar"
      conGuardar={false}
      antes={vaDespues}
      nota="Con «Entregado», la O.T. se cierra y queda en el historial del transformador."
    />
  );
}
