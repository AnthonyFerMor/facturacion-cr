"use client";

import { useId } from "react";

import { Campo } from "@/componentes/campo";
import { Icono } from "@/componentes/icono";
import { Seleccion } from "@/componentes/seleccion";
import type { Monto } from "@/dominio/montos";
import { unidadDeServicio } from "@/dominio/unidades-de-medida";
import {
  controlDe,
  type ValoresDeLaLinea,
} from "@/servidor/comprobantes/esquema";

import { avisoDelPrecio, precioParaEditar } from "../servicios/precio";
import { avisoDeLaCantidad, enDolares } from "./cifras";
import estilos from "./facturas.module.css";

/** Un servicio en dólares de la lista, con lo que se copia a la línea. */
export type ServicioParaElegir = {
  id: string;
  codigo_cabys: string;
  detalle: string;
  unidad_medida: string;
  precio_unitario: number;
};

/** Los datos que se guardan en la línea sin que se escriban: los pone el servicio elegido. */
const COPIADOS = ["codigo_cabys", "detalle", "unidad_medida"] as const;

/** El servicio del que salió una línea, o `undefined` si cambió desde entonces. */
export function servicioDeLaLinea(
  linea: ValoresDeLaLinea,
  servicios: readonly ServicioParaElegir[],
): ServicioParaElegir | undefined {
  return servicios.find((servicio) =>
    COPIADOS.every((campo) => servicio[campo] === linea[campo]),
  );
}

/**
 * Una línea de la factura: el servicio arriba y, en un renglón, la cantidad, el precio y el
 * total. `guardada` es la línea con que se abrió el borrador.
 */
export function Linea({
  numero,
  linea,
  elegido,
  guardada,
  servicios,
  total,
  errorDe,
  alCambiar,
  alQuitar,
}: {
  numero: number;
  linea: ValoresDeLaLinea;
  /** El `id` del servicio elegido en la lista, o vacío. */
  elegido: string;
  guardada?: ValoresDeLaLinea;
  servicios: readonly ServicioParaElegir[];
  /** Vacío mientras la cantidad o el precio no se puedan calcular. */
  total: Monto | null;
  errorDe: (control: string) => string | undefined;
  alCambiar: (cambios: Record<string, string>) => void;
  /** Sin esto no se ofrece quitarla: una factura tiene al menos una línea. */
  alQuitar?: () => void;
}) {
  const idNombre = useId();
  const { clave } = linea;
  const control = (campo: Parameters<typeof controlDe>[0]) =>
    controlDe(campo, clave);

  // Una línea guardada conserva lo que copió aunque su servicio cambie después: queda como
  // la primera opción de la lista, y elegirla de nuevo devuelve lo guardado.
  const suelta =
    guardada?.detalle && !servicioDeLaLinea(guardada, servicios)
      ? guardada
      : undefined;
  const opciones = [
    { valor: "", texto: suelta?.detalle ?? "Elija un servicio" },
    ...servicios.map(({ id, detalle }) => ({ valor: id, texto: detalle })),
  ];

  function elegir(id: string) {
    const servicio = servicios.find((opcion) => opcion.id === id);
    const origen = servicio ?? suelta;
    alCambiar({
      [control("servicio")]: id,
      ...Object.fromEntries(
        COPIADOS.map((campo) => [control(campo), origen?.[campo] ?? ""]),
      ),
      [control("precio_unitario")]: servicio
        ? precioParaEditar(servicio.precio_unitario)
        : (suelta?.precio_unitario ?? ""),
    });
  }

  const unidad = unidadDeServicio(linea.unidad_medida);

  return (
    <div role="group" aria-labelledby={idNombre} className={estilos.linea}>
      <input type="hidden" name="linea" value={clave} />
      {COPIADOS.map((campo) => (
        <input
          key={campo}
          type="hidden"
          name={control(campo)}
          value={linea[campo]}
        />
      ))}
      <div className={estilos.cabezaDeLinea}>
        <p id={idNombre} className={estilos.nota}>
          Línea {numero}
        </p>
        {alQuitar ? (
          <button
            type="button"
            className={estilos.quitar}
            aria-label={`Quitar la línea ${numero}`}
            onClick={alQuitar}
          >
            <Icono nombre="quitar" />
            Quitar
          </button>
        ) : null}
      </div>
      <div className={estilos.servicio}>
        <Seleccion
          name={control("servicio")}
          etiqueta="Servicio"
          opciones={opciones}
          value={elegido}
          onChange={(evento) => elegir(evento.target.value)}
          ayuda={
            linea.codigo_cabys
              ? `CAByS ${linea.codigo_cabys} · ${unidad?.nombre ?? "Unidad"} (${linea.unidad_medida})`
              : undefined
          }
          error={errorDe(control("servicio"))}
        />
      </div>
      <Campo
        name={control("cantidad")}
        etiqueta="Cantidad"
        inputMode="decimal"
        autoComplete="off"
        aviso={avisoDeLaCantidad(linea.cantidad, linea.unidad_medida)}
        value={linea.cantidad}
        onChange={(evento) =>
          alCambiar({ [control("cantidad")]: evento.target.value })
        }
        error={errorDe(control("cantidad"))}
      />
      <Campo
        name={control("precio_unitario")}
        etiqueta="Precio en USD"
        inputMode="decimal"
        autoComplete="off"
        aviso={avisoDelPrecio(linea.precio_unitario, "USD")}
        value={linea.precio_unitario}
        onChange={(evento) =>
          alCambiar({ [control("precio_unitario")]: evento.target.value })
        }
        error={errorDe(control("precio_unitario"))}
      />
      <div className={estilos.totalDeLinea}>
        <span className={estilos.etiqueta}>Total</span>
        <span className={estilos.cifra}>
          {total === null ? null : enDolares(total)}
        </span>
      </div>
    </div>
  );
}
