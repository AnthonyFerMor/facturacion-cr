import type { ReactNode } from "react";

import estilos from "./plancha.module.css";
import { Sello } from "./sello";

/** Un papel apoyado sobre la plancha verde, con el sello de `semilla` de fondo y una leyenda. */
export function Plancha({
  semilla,
  pie,
  children,
}: {
  semilla: string;
  pie: ReactNode;
  children: ReactNode;
}) {
  return (
    <figure className={estilos.plancha}>
      <div className={estilos.fondo}>
        <Sello semilla={semilla} />
      </div>
      <figcaption className={estilos.pie}>{pie}</figcaption>
      <div className={estilos.contenido}>{children}</div>
    </figure>
  );
}
