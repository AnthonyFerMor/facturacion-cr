import type { ReactNode } from "react";

import { EnlaceBoton } from "./boton";
import estilos from "./pendiente.module.css";

/**
 * Algo que falta para poder seguir: qué es, por qué hace falta y dónde se completa. No es
 * un error, porque nada falló: eso va en un `Aviso`.
 */
export function Pendiente({
  titulo,
  enlace,
  children,
}: {
  titulo: string;
  enlace?: { href: string; texto: string };
  children: ReactNode;
}) {
  return (
    <div className={estilos.pendiente}>
      <span className={estilos.punto} aria-hidden="true" />
      <div className={estilos.cuerpo}>
        <p className={estilos.titulo}>{titulo}</p>
        {children}
        {enlace ? (
          <EnlaceBoton href={enlace.href}>{enlace.texto}</EnlaceBoton>
        ) : null}
      </div>
    </div>
  );
}
