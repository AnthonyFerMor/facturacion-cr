"use client";

import { type ComponentProps, type ReactNode, Suspense, use } from "react";

import type { Monto } from "@/dominio/montos";
import type { FuenteDelTipoDeCambio } from "@/dominio/tipo-de-cambio";

import {
  DE_DONDE_SALIO,
  equivalenteEnColones,
  fechaDelDia,
  montoGuardado,
  tipoDeCambioEnTexto,
  totalEnColones,
} from "./cifras";
import estilos from "./facturas.module.css";

/** El tipo de cambio de hoy como llega al navegador, con el monto en texto. */
export type CambioDeHoy = {
  dia: string;
  venta: string;
  fuente: FuenteDelTipoDeCambio;
};

/**
 * Hacienda puede tardar hasta cinco segundos en contestar: el formulario no la espera y el
 * tipo de cambio llega después. Es `null` si no contestó.
 */
export type CambioPorLlegar = Promise<CambioDeHoy | null>;

/** El total en colones, si ya hay uno, y con qué tipo de cambio se calcula. */
export function Equivalente(props: {
  cambio: CambioPorLlegar;
  total: Monto | null;
}) {
  return (
    <Suspense fallback={<Nota>Consultando el tipo de cambio de hoy…</Nota>}>
      <EquivalenteDeHoy {...props} />
    </Suspense>
  );
}

function EquivalenteDeHoy({
  cambio,
  total,
}: ComponentProps<typeof Equivalente>) {
  const hoy = use(cambio);
  if (!hoy) {
    return (
      <Nota>
        No se pudo consultar el tipo de cambio de hoy. Lo puede escribir a mano
        al revisar la factura.
      </Nota>
    );
  }
  const venta = montoGuardado(hoy.venta);
  const colones = total === null ? null : equivalenteEnColones(total, venta);
  return (
    <>
      {colones ? (
        <p className={estilos.equivalente}>Equivale a {colones}</p>
      ) : null}
      <Nota>
        Tipo de cambio de venta del {fechaDelDia(hoy.dia)}:{" "}
        {tipoDeCambioEnTexto(venta)} por dólar. {DE_DONDE_SALIO[hoy.fuente]}
      </Nota>
    </>
  );
}

/** Lo mismo en una línea, para el papel. Mientras no se sepa, no va nada. */
export function EquivalenteDelPapel(props: {
  cambio: CambioPorLlegar;
  total: Monto;
}) {
  return (
    <Suspense fallback={null}>
      <LineaDelPapel {...props} />
    </Suspense>
  );
}

function LineaDelPapel({
  cambio,
  total,
}: ComponentProps<typeof EquivalenteDelPapel>) {
  const hoy = use(cambio);
  return hoy ? totalEnColones(total, montoGuardado(hoy.venta)) : null;
}

function Nota({ children }: { children: ReactNode }) {
  return <p className={estilos.nota}>{children}</p>;
}
