"use client";

import Link from "next/link";
import { type FormEvent, useActionState, useId, useState } from "react";

import { Aviso } from "@/componentes/aviso";
import { Boton } from "@/componentes/boton";
import { Campo } from "@/componentes/campo";
import forma from "@/componentes/formulario.module.css";
import { Icono } from "@/componentes/icono";
import { useFormulario } from "@/componentes/use-formulario";
import { ambienteDelEmisor } from "@/dominio/ambientes";
import {
  guardarCredenciales,
  type EstadoDeCredenciales,
} from "@/servidor/credenciales/acciones";
import {
  revisarCredenciales,
  type CampoDeCredenciales,
} from "@/servidor/credenciales/esquema";

import { ProbarConexion } from "./conexion";
import estilos from "./credenciales.module.css";

const SIN_ENVIAR: EstadoDeCredenciales = {};

// Nada se llena con datos del servidor: la contraseña, la llave y el PIN solo viajan
// del navegador al servidor.
const VACIO: Record<CampoDeCredenciales, string> = {
  usuario: "",
  contrasena: "",
  llave: "",
  pin: "",
};

// La misma revisión que hace el servidor, antes de enviar.
function erroresDelFormulario(datos: FormData) {
  const revision = revisarCredenciales(datos);
  return revision.ok ? null : revision.errores;
}

// Lo que promete el diseño (docs/seguridad.md y la decisión 0005).
const CUIDADOS = [
  "Se cifran antes de guardarse, con una llave que no está en la base de datos.",
  "Solo las lee el servidor. Ninguna pantalla las vuelve a mostrar.",
  "La llave criptográfica se abre en la memoria del servidor y nunca se escribe en disco.",
  "Para cambiarlas, se cargan otra vez y reemplazan a las anteriores.",
];

const formatoDeFecha = new Intl.DateTimeFormat("es-CR", { dateStyle: "long" });

export function FormularioCredenciales({
  ambiente,
}: {
  /** El ambiente que tiene guardado el emisor. */
  ambiente: string;
}) {
  const [estado, enviar, enviando] = useActionState(
    guardarCredenciales,
    SIN_ENVIAR,
  );
  const formulario = useFormulario({
    inicial: VACIO,
    revisar: erroresDelFormulario,
    erroresDelServidor: estado.errores,
  });
  const idCuidado = useId();
  const { valores, cambiar, errorDe, respuestaVigente } = formulario;

  // Guardadas, no se vuelven a mostrar: cada respuesta nueva que dice que se
  // guardaron vacía los campos una vez. Con un error, lo escrito se queda para
  // corregir solo lo que falló.
  const [respuestaAtendida, setRespuestaAtendida] = useState(estado);
  // Lo que contestó «Probar conexión» era de las credenciales anteriores.
  const [guardadas, setGuardadas] = useState(0);
  if (estado !== respuestaAtendida) {
    setRespuestaAtendida(estado);
    if (estado.guardada) {
      formulario.ponerValores(VACIO);
      setGuardadas(guardadas + 1);
    }
  }

  // Al mostrar la respuesta, React reinicia el formulario, y eso vacía el archivo
  // de la llave, el único campo que no se puede controlar. Con un error se
  // cancela el reinicio para que el archivo siga elegido, como lo escrito en los
  // otros campos. Si se guardaron, el reinicio sigue y lo vacía.
  function alReiniciar(evento: FormEvent<HTMLFormElement>) {
    if (!estado.guardada) {
      evento.preventDefault();
    }
  }

  return (
    <div className={forma.conVista}>
      <div className={estilos.columna}>
        <form
          action={enviar}
          onSubmit={formulario.alEnviar}
          onReset={alReiniciar}
          noValidate
          className={forma.formulario}
        >
          <p className={estilos.texto}>
            Estas credenciales se guardan para:{" "}
            <strong className={estilos.ambiente}>
              {ambienteDelEmisor(ambiente)?.nombre ?? ambiente}
            </strong>
            . El ambiente se elige en{" "}
            <Link href="/emisor">los datos del emisor</Link>.
          </p>
          {/* Lo que dice la pantalla: el servidor no guarda si ya no es el del emisor. */}
          <input type="hidden" name="ambiente" value={ambiente} />
          <fieldset className={forma.grupo}>
            <legend className={forma.leyenda}>Usuario de Hacienda</legend>
            <div className={forma.campos}>
              <Campo
                name="usuario"
                etiqueta="Usuario"
                autoComplete="off"
                spellCheck={false}
                ayuda="Se pide en la oficina virtual de TRIBU-CR"
                value={valores.usuario}
                onChange={(evento) => cambiar("usuario", evento.target.value)}
                error={errorDe("usuario")}
              />
              {/* Es la contraseña de Hacienda, no la de esta app: el navegador no la guarda. */}
              <Campo
                name="contrasena"
                etiqueta="Contraseña"
                type="password"
                autoComplete="off"
                value={valores.contrasena}
                onChange={(evento) =>
                  cambiar("contrasena", evento.target.value)
                }
                error={errorDe("contrasena")}
              />
            </div>
          </fieldset>

          <fieldset className={forma.grupo}>
            <legend className={forma.leyenda}>Llave criptográfica</legend>
            <div className={forma.campos}>
              <Campo
                name="llave"
                etiqueta="Archivo de la llave"
                type="file"
                accept=".p12,application/x-pkcs12"
                className={estilos.archivo}
                ayuda="El archivo .p12 que descargó de Hacienda"
                onChange={(evento) =>
                  cambiar("llave", evento.target.files?.[0]?.name ?? "")
                }
                error={errorDe("llave")}
              />
              <Campo
                name="pin"
                etiqueta="PIN"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                ayuda="Los 4 dígitos que eligió al descargar la llave"
                value={valores.pin}
                onChange={(evento) => cambiar("pin", evento.target.value)}
                error={errorDe("pin")}
              />
            </div>
          </fieldset>

          <div className={forma.pie}>
            <Boton type="submit" variante="principal" disabled={enviando}>
              {enviando ? "Guardando…" : "Guardar credenciales"}
            </Boton>
            <div role="status">
              {estado.guardada && respuestaVigente ? (
                <p className={estilos.guardada}>
                  Credenciales guardadas. El certificado vence el{" "}
                  {formatoDeFecha.format(new Date(estado.guardada.venceEn))}.
                </p>
              ) : null}
            </div>
          </div>
          {estado.error && respuestaVigente ? (
            <Aviso>{estado.error}</Aviso>
          ) : null}
        </form>
        <ProbarConexion key={guardadas} />
      </div>
      <section className={estilos.cuidado} aria-labelledby={idCuidado}>
        <h2 id={idCuidado} className={estilos.cuidadoTitulo}>
          Qué pasa con lo que cargue acá
        </h2>
        <ul className={estilos.puntos}>
          {CUIDADOS.map((cuidado) => (
            <li key={cuidado}>
              <Icono nombre="listo" />
              {cuidado}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
