import type { Metadata } from "next";
import { Suspense } from "react";

import { Aviso } from "@/componentes/aviso";
import { Factura } from "@/componentes/factura";
import { Marca } from "@/componentes/marca";
import { Plancha } from "@/componentes/plancha";
import { PRIMER_NUMERO, TIPO_EXPORTACION } from "@/dominio/clave";
import { COMPROBANTE_DE_PRUEBA } from "@/servidor/pdf/comprobante-de-prueba";

import estilos from "./entrar.module.css";
import { FormularioEntrar } from "./formulario";

export const metadata: Metadata = { title: "Entrar a Facturación CR" };

// Los valores de `error` con que /auth/confirmar manda a esta pantalla.
const AVISOS: ReadonlyMap<unknown, string> = new Map([
  ["enlace", "Ese enlace venció o ya se usó. Pida uno nuevo."],
  [
    "sin-comprobar",
    "No se pudo comprobar el enlace. Vuelva a abrirlo en un momento.",
  ],
]);

type Parametros = PageProps<"/entrar">["searchParams"];

export default function PaginaEntrar({ searchParams }: PageProps<"/entrar">) {
  return (
    <main className={estilos.pagina}>
      <div className={estilos.entrada}>
        <div className={estilos.presentacion}>
          <Marca />
          <p className={estilos.lema}>Facture al exterior desde Costa Rica</p>
          <p className={estilos.descripcion}>
            Factura electrónica de exportación, en dólares, para quien trabaja
            por su cuenta
          </p>
        </div>
        <div className={estilos.hoja}>
          <FormularioEntrar>
            <Suspense>
              <AvisoDeEnlace parametros={searchParams} />
            </Suspense>
          </FormularioEntrar>
        </div>
      </div>
      <div className={estilos.muestra}>
        <FacturaDeEjemplo />
      </div>
    </main>
  );
}

/** La factura inventada con la que se prueba el PDF, dibujada en la pantalla. */
function FacturaDeEjemplo() {
  const { emisor, cliente, lineas, total, tipoDeCambio, totalEnColones } =
    COMPROBANTE_DE_PRUEBA;
  return (
    <Plancha
      semilla={emisor.identificacion}
      pie="Factura de ejemplo, con datos inventados. Cada identificación dibuja su propio sello."
    >
      <Factura
        emisor={{
          nombre: emisor.nombre,
          datos: [`Cédula física ${emisor.identificacion}`],
          identificacion: emisor.identificacion,
        }}
        numero={[
          { digitos: "001", nombre: "sucursal" },
          { digitos: "00001", nombre: "terminal" },
          {
            digitos: TIPO_EXPORTACION,
            nombre: "exportación",
            destacada: true,
          },
          { digitos: PRIMER_NUMERO, nombre: "número" },
        ]}
        cliente={{ nombre: cliente.nombre, datos: [cliente.identificacion] }}
        lineas={lineas}
        totales={{
          total,
          detalle: `${totalEnColones} al tipo de cambio de ${tipoDeCambio}`,
        }}
      />
    </Plancha>
  );
}

// Los parámetros de la URL se conocen en cada solicitud; por eso va dentro de <Suspense>.
async function AvisoDeEnlace({ parametros }: { parametros: Parametros }) {
  const { error } = await parametros;
  const aviso = AVISOS.get(error);
  return aviso ? <Aviso>{aviso}</Aviso> : null;
}
