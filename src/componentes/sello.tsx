import { useId } from "react";

import { type Detalle, LADO, roseta } from "./roseta";
import estilos from "./sello.module.css";

/**
 * El sello de una identificación (ver roseta.ts). Ocupa el ancho de quien lo contiene.
 * Es un adorno al lado de un nombre o un número escritos: los lectores de pantalla no
 * lo anuncian. Sin identificación todavía, queda el lugar marcado con dos círculos.
 */
export function Sello({
  semilla,
  detalle = "fino",
}: {
  semilla: string;
  detalle?: Detalle;
}) {
  const id = useId();
  return (
    <svg
      className={estilos.sello}
      viewBox={`0 0 ${LADO} ${LADO}`}
      aria-hidden="true"
      focusable="false"
    >
      {semilla ? (
        roseta(semilla, detalle).map(({ trazo, giros }, indice) => (
          <g key={indice} className={estilos.banda}>
            <path id={`${id}-${indice}`} d={trazo} />
            {giros.slice(1).map((giro) => (
              <use
                key={giro}
                href={`#${id}-${indice}`}
                transform={`rotate(${giro} ${LADO / 2} ${LADO / 2})`}
              />
            ))}
          </g>
        ))
      ) : (
        <g className={estilos.vacio}>
          <circle cx={LADO / 2} cy={LADO / 2} r={LADO * 0.46} />
          <circle cx={LADO / 2} cy={LADO / 2} r={LADO * 0.26} />
        </g>
      )}
    </svg>
  );
}
