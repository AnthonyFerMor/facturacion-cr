import type { ReactNode } from "react";

import estilos from "./listado.module.css";

/**
 * La lista de una pantalla: arriba, cuántos hay (`resumen`) y la acción para
 * crear; abajo, la tabla.
 */
export function Listado({
  resumen,
  accion,
  children,
}: {
  resumen: string;
  accion: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={estilos.listado}>
      <div className={estilos.acciones}>
        <p className={estilos.resumen}>{resumen}</p>
        {accion}
      </div>
      {children}
    </div>
  );
}
