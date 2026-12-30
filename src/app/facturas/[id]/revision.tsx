import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReactNode } from "react";

import { Aviso } from "@/componentes/aviso";
import { EnlaceBoton } from "@/componentes/boton";
import { Factura } from "@/componentes/factura";
import { Cabeza } from "@/componentes/pagina";
import { Pendiente } from "@/componentes/pendiente";
import { Plancha } from "@/componentes/plancha";
import { ambienteDelEmisor } from "@/dominio/ambientes";
import { aTexto, type Monto } from "@/dominio/montos";
import type { TipoDeCambio } from "@/dominio/tipo-de-cambio";
import { type Falta, prepararEmision } from "@/servidor/comprobantes/emision";
import type { BorradorGuardado } from "@/servidor/comprobantes/factura";
import type { Database } from "@/servidor/supabase/tipos";

import { precioParaEditar } from "../../servicios/precio";
import {
  DE_DONDE_SALIO,
  enDolares,
  equivalenteEnColones,
  fechaDelDia,
  fechaDelInstante,
  tipoDeCambioEnTexto,
  totalEnColones,
} from "../cifras";
import { BotonDeEmitir } from "../emision";
import estilos from "../facturas.module.css";
import {
  clienteDelPapel,
  emisorDelPapel,
  lineaDelPapel,
  numeroSinEmitir,
} from "../papel";
import { TipoDeCambioAMano } from "../tipo-de-cambio";

/** Las dos constantes que van en el XML, `CONDICION_DE_VENTA` y `MEDIO_DE_PAGO`, en palabras. */
const FORMA_DE_PAGO = "Al contado, por transferencia o depósito bancario";

/**
 * La vista previa de un borrador, armada con lo guardado, y el botón que lo emite. Si algo
 * falta para poder emitirlo, en lugar del botón va qué es y dónde se completa.
 */
export async function Revision({
  supabase,
  borrador,
}: {
  supabase: SupabaseClient<Database>;
  borrador: BorradorGuardado;
}) {
  const { id, emisor, cliente, lineas } = borrador;
  const ahora = new Date();
  const preparacion = await prepararEmision(supabase, borrador, ahora);
  const { montos, tipoDeCambio } = preparacion;
  const total = montos?.resumen.totalComprobante ?? null;
  const editar = { href: `/facturas/${id}/editar`, texto: "Volver a editar" };

  return (
    <>
      <Cabeza
        titulo="Revise antes de emitir"
        descripcion="Después de emitir, la factura no se puede cambiar ni borrar"
        volver={editar}
      />
      <div className={estilos.revision}>
        <Plancha
          semilla={emisor.numero_identificacion}
          pie="Esta es la factura completa, como la va a recibir su cliente."
        >
          <Factura
            emisor={emisorDelPapel(emisor)}
            numero={numeroSinEmitir(emisor)}
            cliente={clienteDelPapel(cliente)}
            lineas={lineas.map((linea, indice) =>
              lineaDelPapel(linea, montos?.lineas[indice].montoTotalLinea),
            )}
            totales={
              total === null
                ? undefined
                : {
                    total: enDolares(total),
                    detalle: tipoDeCambio
                      ? totalEnColones(total, tipoDeCambio.venta)
                      : undefined,
                  }
            }
          />
        </Plancha>

        <div className={estilos.lateral}>
          {preparacion.ok ? null : (
            <LoQueFalta falta={preparacion.falta} borrador={borrador} />
          )}
          <section className={estilos.tarjeta}>
            <h2 className={estilos.tituloDeTarjeta}>Va a emitir</h2>
            <dl className={estilos.datos}>
              <Dato nombre="Para">{cliente.nombre}</Dato>
              {total === null ? null : (
                <Dato nombre="Por" nota={enColones(total, tipoDeCambio)}>
                  <span className={estilos.monto}>{enDolares(total)}</span>
                </Dato>
              )}
              {tipoDeCambio ? (
                <Dato nombre="Tipo de cambio">
                  {tipoDeCambioEnTexto(tipoDeCambio.venta)} por dólar, el de
                  venta del {fechaDelDia(tipoDeCambio.dia)}.{" "}
                  {DE_DONDE_SALIO[tipoDeCambio.fuente]}
                </Dato>
              ) : null}
              <Dato nombre="Con fecha">
                {fechaDelInstante(ahora.toISOString())}
              </Dato>
              <Dato
                nombre="Forma de pago"
                nota="Por ahora toda factura sale así"
              >
                {FORMA_DE_PAGO}
              </Dato>
              <Dato
                nombre="Ambiente"
                nota={
                  emisor.ambiente === "simulado"
                    ? "Nada se envía a Hacienda"
                    : undefined
                }
              >
                {ambienteDelEmisor(emisor.ambiente)?.nombre}
              </Dato>
            </dl>
            {tipoDeCambio?.fuente === "manual" ? (
              <details className={estilos.corregir}>
                <summary>Corregir el tipo de cambio</summary>
                <TipoDeCambioAMano
                  venta={precioParaEditar(Number(aTexto(tipoDeCambio.venta)))}
                />
              </details>
            ) : null}
            <div className={estilos.acciones}>
              {preparacion.ok ? (
                <BotonDeEmitir id={id} huella={preparacion.huella} />
              ) : null}
              <EnlaceBoton href={editar.href}>{editar.texto}</EnlaceBoton>
              {preparacion.ok ? (
                <p className={estilos.nota}>
                  Aunque toque el botón dos veces, sale una sola factura.
                </p>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

/** Un renglón de lo que se va a emitir. La `nota` va debajo, más chica. */
function Dato({
  nombre,
  nota,
  children,
}: {
  nombre: string;
  nota?: string;
  children: ReactNode;
}) {
  return (
    <div className={estilos.fila}>
      <dt>{nombre}</dt>
      <dd>{children}</dd>
      {nota ? <dd className={estilos.dato}>{nota}</dd> : null}
    </div>
  );
}

function enColones(total: Monto, cambio: TipoDeCambio | null) {
  const colones = cambio && equivalenteEnColones(total, cambio.venta);
  return colones ? `Equivale a ${colones}` : undefined;
}

function LoQueFalta({
  falta,
  borrador,
}: {
  falta: Falta;
  borrador: BorradorGuardado;
}) {
  switch (falta) {
    case "direccion":
      return (
        <Pendiente
          titulo="Al emisor le falta la dirección"
          enlace={{ href: "/emisor", texto: "Completar la dirección" }}
        >
          <p>Va en cada factura. Complétela para poder emitir esta.</p>
        </Pendiente>
      );
    case "emisor":
      return (
        <Pendiente
          titulo="Hay un dato del emisor por corregir"
          enlace={{ href: "/emisor", texto: "Revisar el emisor" }}
        >
          <p>Hacienda no lo aceptaría así. Corríjalo para poder emitir.</p>
        </Pendiente>
      );
    case "cliente":
      return (
        <Pendiente
          titulo="Hay un dato del cliente por corregir"
          enlace={{
            href: `/clientes/${borrador.cliente.id}`,
            texto: "Revisar el cliente",
          }}
        >
          <p>Hacienda no lo aceptaría así. Corríjalo para poder emitir.</p>
        </Pendiente>
      );
    case "lineas":
      return (
        <Pendiente titulo="Hay una línea que no se puede facturar">
          <p>Edite el borrador, corríjala y guárdelo de nuevo.</p>
        </Pendiente>
      );
    case "tipo-de-cambio":
      return (
        <Pendiente titulo="Falta el tipo de cambio de hoy">
          <p>
            Hacienda no lo dio. Escríbalo para ver el total en colones y poder
            emitir.
          </p>
          <TipoDeCambioAMano />
        </Pendiente>
      );
    case "lectura":
      return (
        <Aviso>
          No se pudo leer el tipo de cambio. Recargue la página en un momento.
        </Aviso>
      );
  }
}
