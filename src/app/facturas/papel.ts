// Lo que muestra el papel de una factura, a partir de lo que hay en la base.

import type { ComponentProps } from "react";

import type { Factura } from "@/componentes/factura";
import { partirConsecutivo, TIPO_EXPORTACION } from "@/dominio/clave";
import { tipoDeIdentificacion } from "@/dominio/identificacion";
import type { Monto } from "@/dominio/montos";

import { cantidadEnTexto, cifra } from "./cifras";

type Papel = ComponentProps<typeof Factura>;

type Emisor = {
  nombre: string;
  tipo_identificacion: string;
  numero_identificacion: string;
  actividad_economica: string;
  correo: string;
};

/** Lo que va debajo del nombre del emisor, en el inicio y en la factura. */
export function datosDelEmisor(emisor: Emisor): string[] {
  const tipo = tipoDeIdentificacion(emisor.tipo_identificacion);
  return [
    `${tipo?.nombre ?? "Identificación"} ${emisor.numero_identificacion}`,
    `Actividad ${emisor.actividad_economica}`,
    emisor.correo,
  ];
}

export function emisorDelPapel(emisor: Emisor): NonNullable<Papel["emisor"]> {
  return {
    nombre: emisor.nombre,
    datos: datosDelEmisor(emisor),
    identificacion: emisor.numero_identificacion,
  };
}

export function clienteDelPapel(cliente: {
  nombre: string;
  numero_identificacion: string;
  correo: string;
  otras_senas: string | null;
}): NonNullable<Papel["cliente"]> {
  return {
    nombre: cliente.nombre,
    datos: [
      cliente.numero_identificacion,
      cliente.correo,
      cliente.otras_senas ?? "",
    ].filter(Boolean),
  };
}

/** Una línea con su cantidad y su total. Sin total todavía, queda solo el detalle. */
export function lineaDelPapel(
  linea: { detalle: string; cantidad: string; unidad_medida: string },
  total?: Monto,
): NonNullable<Papel["lineas"]>[number] {
  return total === undefined
    ? { detalle: linea.detalle }
    : {
        detalle: linea.detalle,
        cantidad: `${cantidadEnTexto(linea.cantidad)} ${linea.unidad_medida}`,
        total: cifra(total),
      };
}

/**
 * El número de un borrador: la serie, que ya se sabe, y el lugar del número. No se muestra
 * el que le tocaría, porque hasta emitir otra factura puede tomarlo (decisión 0022).
 */
export function numeroSinEmitir(emisor: {
  sucursal: string;
  terminal: string;
}): Papel["numero"] {
  return enPartes(emisor.sucursal, emisor.terminal, TIPO_EXPORTACION, {
    nombre: "número, al emitir",
  });
}

/** El número de una factura emitida, partido en sus partes. */
export function numeroEmitido(consecutivo: string): Papel["numero"] {
  const partes = partirConsecutivo(consecutivo);
  return partes
    ? enPartes(partes.sucursal, partes.terminal, partes.tipo, {
        digitos: partes.numero,
        nombre: "número",
      })
    : undefined;
}

function enPartes(
  sucursal: string,
  terminal: string,
  tipo: string,
  numero: { digitos?: string; nombre: string },
): Papel["numero"] {
  return [
    { digitos: sucursal, nombre: "sucursal" },
    { digitos: terminal, nombre: "terminal" },
    { digitos: tipo, nombre: "exportación", destacada: true },
    numero,
  ];
}
