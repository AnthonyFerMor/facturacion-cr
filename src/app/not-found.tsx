import type { Metadata } from "next";

import { EnlaceBoton } from "@/componentes/boton";
import { HojaSuelta } from "@/componentes/hoja-suelta";

export const metadata: Metadata = {
  title: "Página no encontrada · Facturación CR",
};

/** La respuesta 404: la dirección no lleva a ninguna pantalla. */
export default function NoEncontrada() {
  return (
    <HojaSuelta
      titulo="Esa página no existe"
      texto="La dirección no lleva a ninguna pantalla de Facturación CR. Revise si está bien escrita o siga desde el inicio."
    >
      <EnlaceBoton href="/" variante="principal">
        Ir al inicio
      </EnlaceBoton>
    </HojaSuelta>
  );
}
