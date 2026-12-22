import type { ReactNode } from "react";

import estilos from "./hoja-suelta.module.css";
import { Marca } from "./marca";
import { SELLO_DE_LA_APP } from "./roseta";
import { Sello } from "./sello";

/**
 * Una pantalla fuera del marco de la app (sin la barra): una hoja sola
 * sobre la plancha verde, con la marca, el título, una explicación y sus acciones. No
 * lee la sesión, así que sirve también dentro de un componente de cliente, como la
 * pantalla de error.
 */
export function HojaSuelta({
  titulo,
  texto,
  children,
}: {
  titulo: string;
  texto: string;
  children: ReactNode;
}) {
  return (
    <main className={estilos.pagina}>
      <div className={estilos.fondo}>
        <Sello semilla={SELLO_DE_LA_APP} />
      </div>
      <div className={estilos.hoja}>
        <Marca />
        <div className={estilos.cabeza}>
          <h1 className={estilos.titulo}>{titulo}</h1>
          <p className={estilos.texto}>{texto}</p>
        </div>
        <div className={estilos.acciones}>{children}</div>
      </div>
    </main>
  );
}
