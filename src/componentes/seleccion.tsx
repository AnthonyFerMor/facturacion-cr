import { type SelectHTMLAttributes, useId } from "react";

import { type Comunes, descripcion, Marco } from "./campo";

type Props = Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> &
  Comunes & {
    opciones: readonly { valor: string; texto: string }[];
  };

/** Una lista desplegable con su etiqueta, su ayuda y su error. Se ve igual que un campo de texto. */
export function Seleccion({
  etiqueta,
  ayuda,
  error,
  opciones,
  ...resto
}: Props) {
  // Por qué el `id` no viene de afuera: ver campo.tsx.
  const id = useId();
  return (
    <Marco id={id} etiqueta={etiqueta} ayuda={ayuda} error={error}>
      <select id={id} {...descripcion(id, ayuda, error)} {...resto}>
        {opciones.map((opcion) => (
          <option key={opcion.valor} value={opcion.valor}>
            {opcion.texto}
          </option>
        ))}
      </select>
    </Marco>
  );
}
