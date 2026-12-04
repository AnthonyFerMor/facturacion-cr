import type { ReactNode } from "react";

import estilos from "./membrete.module.css";

/**
 * El encabezado de las facturas del emisor: su nombre y los datos que lo
 * identifican, cerrado por una raya como en el papel. En el inicio el nombre es
 * el título de la pantalla; en la vista previa del emisor es solo texto.
 * `aparte` va a la derecha (en un teléfono, debajo).
 */
export function Membrete({
  nombre,
  datos,
  comoTitulo = false,
  aparte,
}: {
  nombre: string;
  datos: string[];
  comoTitulo?: boolean;
  aparte?: ReactNode;
}) {
  const Nombre = comoTitulo ? "h1" : "p";
  return (
    <div className={estilos.membrete}>
      <div className={estilos.emisor}>
        <Nombre className={estilos.nombre}>{nombre}</Nombre>
        <ul className={estilos.datos}>
          {datos.map((dato) => (
            <li key={dato}>{dato}</li>
          ))}
        </ul>
      </div>
      {aparte ? <div className={estilos.aparte}>{aparte}</div> : null}
    </div>
  );
}
