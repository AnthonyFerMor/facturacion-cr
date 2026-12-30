import {
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
  useId,
} from "react";

import estilos from "./campo.module.css";
import { Estado } from "./estado";

export type Comunes = {
  etiqueta: string;
  /** Texto fijo debajo del campo. Puede llevar un enlace. */
  ayuda?: ReactNode;
  /** Mensaje de error. Queda asociado al campo para los lectores de pantalla. */
  error?: string;
};

type ConAviso = {
  /**
   * Algo para mirar antes de guardar. No es un error: el campo se puede guardar así. Vacío
   * mientras no haya nada que avisar, que es distinto de no ponerlo: un lector de pantalla
   * anuncia lo que aparece en un lugar que ya estaba.
   */
  aviso?: string;
};

type PropsDeCampo = Comunes &
  ConAviso &
  Omit<InputHTMLAttributes<HTMLInputElement>, "id">;

type PropsDeArea = Comunes &
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id">;

// El `id` de cada control sale de `useId` y no de quien lo usa. Next.js deja en
// el documento, ocultas, las pantallas recién visitadas: con un `id` escrito a
// mano, dos pantallas con un campo «nombre» compartirían la etiqueta.

/** Un campo de texto con su etiqueta, su ayuda, su aviso y su error. */
export function Campo({
  etiqueta,
  ayuda,
  aviso,
  error,
  ...resto
}: PropsDeCampo) {
  const id = useId();
  return (
    <Marco
      id={id}
      etiqueta={etiqueta}
      ayuda={ayuda}
      aviso={aviso}
      error={error}
    >
      <input id={id} {...descripcion(id, ayuda, error, aviso)} {...resto} />
    </Marco>
  );
}

/** Un campo de varias líneas, para un texto largo como una dirección. */
export function AreaDeTexto({ etiqueta, ayuda, error, ...resto }: PropsDeArea) {
  const id = useId();
  return (
    <Marco id={id} etiqueta={etiqueta} ayuda={ayuda} error={error}>
      <textarea id={id} {...descripcion(id, ayuda, error)} {...resto} />
    </Marco>
  );
}

const idDeAyuda = (id: string) => `${id}-ayuda`;
const idDeAviso = (id: string) => `${id}-aviso`;
const idDeError = (id: string) => `${id}-error`;

/** La etiqueta, la ayuda, el aviso y el error que rodean a un control. */
export function Marco({
  id,
  etiqueta,
  ayuda,
  aviso,
  error,
  children,
}: Comunes & ConAviso & { id: string; children: ReactNode }) {
  return (
    <div className={estilos.campo}>
      <label htmlFor={id}>{etiqueta}</label>
      {children}
      {ayuda ? (
        <p id={idDeAyuda(id)} className={estilos.ayuda}>
          {ayuda}
        </p>
      ) : null}
      {aviso === undefined ? null : (
        <p id={idDeAviso(id)} className={estilos.aviso} role="status">
          {aviso ? <Estado tono="espera">{aviso}</Estado> : null}
        </p>
      )}
      {error ? (
        <p id={idDeError(id)} className={estilos.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Los atributos que le dicen a un lector de pantalla qué textos hablan del control. */
export function descripcion(
  id: string,
  ayuda?: ReactNode,
  error?: string,
  aviso?: string,
) {
  const descritoPor = [
    ayuda ? idDeAyuda(id) : "",
    aviso ? idDeAviso(id) : "",
    error ? idDeError(id) : "",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    "aria-invalid": error ? true : undefined,
    "aria-describedby": descritoPor || undefined,
  } as const;
}
