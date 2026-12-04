"use client";

import { Boton, EnlaceBoton } from "@/componentes/boton";
import { HojaSuelta } from "@/componentes/hoja-suelta";

/**
 * Lo que se ve cuando una pantalla falla al mostrarse por un error inesperado
 * (docs/arquitectura.md, «Errores»). El error no se muestra: su mensaje puede
 * traer detalles internos. `retry` vuelve a pedir la pantalla al servidor.
 */
export default function PantallaDeError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <HojaSuelta
      titulo="No se pudo mostrar esta pantalla"
      texto="Ocurrió un error inesperado. Vuelva a intentarlo en un momento; si sigue pasando, siga desde el inicio."
    >
      <Boton variante="principal" onClick={() => retry()}>
        Volver a intentar
      </Boton>
      <EnlaceBoton href="/">Ir al inicio</EnlaceBoton>
    </HojaSuelta>
  );
}
