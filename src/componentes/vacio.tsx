import type { ReactNode } from "react";

import { Sello } from "./sello";
import estilos from "./vacio.module.css";

/**
 * Lo que se muestra en lugar de una lista que todavía no tiene nada: qué va a
 * haber ahí y la acción para crear lo primero.
 */
export function Vacio({
  titulo,
  children,
}: {
  titulo: string;
  children: ReactNode;
}) {
  return (
    <div className={estilos.vacio}>
      <div className={estilos.lugar}>
        <Sello semilla="" />
      </div>
      <div className={estilos.texto}>
        <h2 className={estilos.titulo}>{titulo}</h2>
        {children}
      </div>
    </div>
  );
}
