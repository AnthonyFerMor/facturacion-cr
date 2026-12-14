import { type ReactNode, useId } from "react";

import estilos from "./tabla.module.css";

/**
 * Una tabla de datos. El título no se ve, pero le da nombre a la tabla para los
 * lectores de pantalla. Adentro van `<thead>` y `<tbody>` con `Fila` y `Celda`.
 * En una pantalla angosta cada fila se apila; si aun así algo no cabe, se desplaza la
 * tabla y no la página.
 */
export function Tabla({
  titulo,
  children,
}: {
  titulo: string;
  children: ReactNode;
}) {
  const idTitulo = useId();

  return (
    // La caja recibe el foco para que se pueda desplazar con el teclado.
    <div
      className={estilos.envoltura}
      role="region"
      aria-labelledby={idTitulo}
      tabIndex={0}
    >
      <table className={estilos.tabla} role="table">
        <caption id={idTitulo} className={estilos.titulo}>
          {titulo}
        </caption>
        {children}
      </table>
    </div>
  );
}

// Al apilarse, las filas y las celdas dejan de tener `display` de tabla, y con eso el
// navegador les puede quitar su papel para los lectores de pantalla. Va escrito.

/** Una fila del cuerpo de la tabla. */
export function Fila({ children }: { children: ReactNode }) {
  return <tr role="row">{children}</tr>;
}

/** Una celda. `cifra` la pone a la derecha; `etiqueta` la nombra cuando la fila se apila. */
export function Celda({
  etiqueta,
  cifra = false,
  children,
}: {
  etiqueta?: string;
  cifra?: boolean;
  children: ReactNode;
}) {
  return (
    <td
      role="cell"
      data-etiqueta={etiqueta}
      data-alinear={cifra ? "derecha" : undefined}
    >
      {children}
    </td>
  );
}
