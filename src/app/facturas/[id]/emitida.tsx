import { EnlaceBoton, EnlaceDescarga } from "@/componentes/boton";
import { Estado } from "@/componentes/estado";
import { Factura } from "@/componentes/factura";
import forma from "@/componentes/formulario.module.css";
import { Icono } from "@/componentes/icono";
import { NumeroPartido } from "@/componentes/numero-partido";
import { Cabeza } from "@/componentes/pagina";
import { Plancha } from "@/componentes/plancha";
import { type PartesDeLaClave, partirClave } from "@/dominio/clave";
import type { FacturaEmitida } from "@/servidor/comprobantes/factura";

import {
  enDolares,
  fechaDelInstante,
  montoGuardado,
  totalEnColones,
} from "../cifras";
import { CopiarClave } from "../copiar";
import { FirmaPendiente } from "../emision";
import { COMO_SE_DICE } from "../estados";
import estilos from "../facturas.module.css";
import {
  clienteDelPapel,
  emisorDelPapel,
  lineaDelPapel,
  numeroEmitido,
} from "../papel";

/** Una factura emitida: su estado, su clave en partes, su archivo y el papel como quedó. */
export function Emitida({ factura }: { factura: FacturaEmitida }) {
  const { tono, texto } = COMO_SE_DICE[factura.estado];
  const total = montoGuardado(factura.total_comprobante);

  return (
    <>
      <Cabeza
        titulo="Factura emitida"
        descripcion={
          <>
            <Estado tono={tono}>{texto}</Estado> ·{" "}
            {fechaDelInstante(factura.fecha_emision)}
          </>
        }
        volver={{ href: "/facturas", texto: "Volver a facturas" }}
      />
      <div className={forma.conVista}>
        <div className={estilos.emitida}>
          {factura.clave ? (
            <>
              <Clave clave={factura.clave} />
              <section className={estilos.tarjeta}>
                <h2 className={estilos.tituloDeTarjeta}>Archivo</h2>
                <p className={estilos.texto}>
                  El XML firmado con su llave. Es el comprobante: guárdelo.
                </p>
                <div>
                  <EnlaceDescarga
                    href={`/facturas/${factura.id}/xml`}
                    variante="principal"
                  >
                    <Icono nombre="descargar" />
                    Descargar el XML firmado
                  </EnlaceDescarga>
                </div>
              </section>
            </>
          ) : (
            <FirmaPendiente id={factura.id} />
          )}
          <div>
            <EnlaceBoton href="/facturas/nueva">Hacer otra factura</EnlaceBoton>
          </div>
        </div>

        <div className={forma.vista}>
          <Plancha
            semilla={factura.emisor.numero_identificacion}
            pie="La factura que se emitió, con su número."
          >
            <Factura
              emisor={emisorDelPapel(factura.emisor)}
              numero={numeroEmitido(factura.consecutivo)}
              cliente={clienteDelPapel(factura.cliente)}
              lineas={factura.lineas.map((linea) =>
                lineaDelPapel(linea, montoGuardado(linea.monto_total_linea)),
              )}
              totales={{
                total: enDolares(total),
                detalle: totalEnColones(
                  total,
                  montoGuardado(factura.tipo_cambio),
                ),
              }}
            />
          </Plancha>
        </div>
      </div>
    </>
  );
}

const NOMBRES: readonly [keyof PartesDeLaClave, string][] = [
  ["pais", "país"],
  ["fecha", "fecha"],
  ["emisor", "emisor"],
  ["consecutivo", "consecutivo"],
  ["situacion", "situación"],
  ["codigoDeSeguridad", "código de seguridad"],
];

function Clave({ clave }: { clave: string }) {
  const resultado = partirClave(clave);
  return (
    <section className={estilos.tarjeta}>
      <h2 className={estilos.tituloDeTarjeta}>Clave</h2>
      {resultado.ok ? (
        <NumeroPartido
          titulo="Los 50 dígitos que identifican esta factura"
          partes={NOMBRES.map(([parte, nombre]) => ({
            digitos: resultado.partes[parte],
            nombre,
            destacada: parte === "consecutivo",
          }))}
        />
      ) : (
        <p className={estilos.texto}>{clave}</p>
      )}
      <CopiarClave clave={clave} />
    </section>
  );
}
