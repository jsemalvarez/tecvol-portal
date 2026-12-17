"use client";

import { useId, useState, type FormEvent } from "react";
import { CLAVE_CUENTAS_NUEVAS } from "@/lib/datos/local/datos";
import { modoDatos } from "@/lib/datos/repositorios";
import type { CuentaComercial } from "@/lib/dominio/tipos";
import { ErrorFormulario, MensajeCampo, mensajeDeError } from "./Dialogo";
import type { AccionesPanel } from "./usePanel";

const EMAIL_VALIDO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Perfil comercial: sin `cuenta`, lo crea con su nombre y su email, y la persona recibe el email para elegir su
 * contraseña, como un cliente. Con `cuenta`, solo le cambia el nombre.
 */
export function FormularioComercial({
  cuenta,
  acciones,
  onGuardada,
}: {
  cuenta?: CuentaComercial;
  acciones: AccionesPanel;
  onGuardada: (cuenta: CuentaComercial, nueva: boolean) => void;
}) {
  const id = useId();
  const [nombre, setNombre] = useState(cuenta?.nombre ?? "");
  const [email, setEmail] = useState("");
  const [errores, setErrores] = useState<{ nombre?: string; email?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const limpio = nombre.trim().replace(/\s+/g, " ");
    const correo = email.trim().toLowerCase();
    const encontrados = {
      nombre: limpio ? undefined : "Escriba el nombre del comercial, como lo va a elegir en los transformadores.",
      email: cuenta
        ? undefined
        : !correo
          ? "Escriba el email con el que va a ingresar."
          : !EMAIL_VALIDO.test(correo)
            ? "Revise el email: debe tener la forma nombre@empresa.com.ar."
            : undefined,
    };
    setErrores(encontrados);
    if (encontrados.nombre || encontrados.email) {
      document.getElementById(`${id}-${encontrados.nombre ? "nombre" : "email"}`)?.focus();
      return;
    }
    if (cuenta && limpio === cuenta.nombre) return onGuardada(cuenta, false);
    setGuardando(true);
    try {
      if (cuenta) {
        await acciones.editarComercial(cuenta.uid, limpio);
        onGuardada({ ...cuenta, nombre: limpio }, false);
      } else {
        onGuardada(await acciones.crearComercial(limpio, correo), true);
      }
    } catch (e) {
      setError(mensajeDeError(e));
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} noValidate className="flex flex-col gap-6">
      {cuenta ? (
        <p className="max-w-[56ch]">
          Cuenta de <strong className="font-semibold">{cuenta.email}</strong>. El nombre es el que aparece al elegir el comercial de un
          transformador y arriba de su lista.
        </p>
      ) : (
        <p className="max-w-[56ch]">
          Entra con su email y ve solo los transformadores que usted le asigne, con su estado. Al crearla, le llega un email para elegir
          su contraseña: avísele que lo use apenas lo reciba y que, si no lo ve, revise la carpeta de spam.
        </p>
      )}
      <ErrorFormulario texto={error} />
      <div>
        <label htmlFor={`${id}-nombre`} className="rotulo block text-[0.9375rem]">
          Nombre
        </label>
        <input
          id={`${id}-nombre`}
          type="text"
          autoComplete="off"
          maxLength={120}
          value={nombre}
          onChange={(e) => {
            setNombre(e.target.value);
            setErrores((actuales) => ({ ...actuales, nombre: undefined }));
          }}
          aria-invalid={errores.nombre ? true : undefined}
          aria-describedby={errores.nombre ? `${id}-nombre-error` : undefined}
          className="renglon mt-1"
        />
        <MensajeCampo id={`${id}-nombre-error`} texto={errores.nombre} />
      </div>
      {!cuenta && (
        <div>
          <label htmlFor={`${id}-email`} className="rotulo block text-[0.9375rem]">
            Email
          </label>
          <input
            id={`${id}-email`}
            type="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={160}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setErrores((actuales) => ({ ...actuales, email: undefined }));
            }}
            aria-invalid={errores.email ? true : undefined}
            aria-describedby={errores.email ? `${id}-email-error` : undefined}
            className="renglon mt-1"
          />
          <MensajeCampo id={`${id}-email-error`} texto={errores.email} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="placa" disabled={guardando}>
          {guardando ? "Guardando…" : cuenta ? "Guardar el nombre" : "Crear cuenta y enviar email"}
        </button>
        {!cuenta && modoDatos === "local" && (
          <p className="max-w-[44ch] text-[0.9375rem] text-grafito">
            Con datos de prueba no se envía el email: la cuenta entra con la contraseña{" "}
            <strong className="font-semibold text-tinta">{CLAVE_CUENTAS_NUEVAS}</strong>.
          </p>
        )}
      </div>
    </form>
  );
}
