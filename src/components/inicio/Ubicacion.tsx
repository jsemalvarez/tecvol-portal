import { DIRECCION_TALLER, MAPA_TALLER } from "./taller";
import { TornillosMarco } from "./TornillosMarco";

/** Dónde queda el taller: el mapa de Google montado en una placa, con la dirección escrita por si el mapa no carga. */
export function Ubicacion() {
  return (
    <section id="ubicacion" aria-labelledby="titulo-ubicacion" className="px-3.5 pt-20 sm:px-5 lg:px-6 lg:pt-28">
      <div className="grid gap-x-12 gap-y-8 filete-seccion pt-7 lg:grid-cols-12">
        <h2
          id="titulo-ubicacion"
          className="font-cartel text-[2.5rem] font-bold uppercase leading-[0.95] sm:text-5xl lg:col-span-5 lg:text-[3.5rem] xl:col-span-4"
        >
          Dónde estamos
        </h2>

        <div className="marco lg:col-span-7 xl:col-span-8">
          <TornillosMarco />
          <p className="marco-cabecera rotulo text-base">Taller de transformadores</p>
          <iframe
            src={MAPA_TALLER}
            title={`Mapa del taller de transformadores: ${DIRECCION_TALLER}`}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            className="block h-80 w-full border-0 bg-esmalte sm:h-[26rem]"
          />
          <address className="marco-pie px-[var(--marco-px)] py-4 text-lg font-semibold not-italic">{DIRECCION_TALLER}</address>
        </div>
      </div>
    </section>
  );
}
