"use client";

import { useActionState } from "react";

import { Aviso } from "@/componentes/aviso";
import { Boton } from "@/componentes/boton";
import { Campo } from "@/componentes/campo";
import { useFormulario } from "@/componentes/use-formulario";
import {
  type EstadoDelTipoDeCambio,
  guardarTipoDeCambioManual,
} from "@/servidor/tipo-de-cambio/acciones";
import {
  revisarTipoDeCambio,
  valoresDelFormulario,
} from "@/servidor/tipo-de-cambio/esquema";

import estilos from "./facturas.module.css";

const SIN_ENVIAR: EstadoDelTipoDeCambio = {};

// La misma revisión que hace el servidor, antes de enviar.
function erroresDelFormulario(datos: FormData) {
  const revision = revisarTipoDeCambio(valoresDelFormulario(datos));
  return revision.ok ? null : revision.errores;
}

/**
 * El tipo de cambio de hoy escrito a mano, porque Hacienda no lo dio (decisión 0017). Al
 * guardarlo, el servidor vuelve a armar la vista previa. `venta` es el que ya se había
 * escrito, si se está corrigiendo.
 */
export function TipoDeCambioAMano({ venta = "" }: { venta?: string }) {
  const [estado, enviar, guardando] = useActionState(
    guardarTipoDeCambioManual,
    SIN_ENVIAR,
  );
  const { valores, cambiar, errorDe, respuestaVigente, alEnviar } =
    useFormulario({
      inicial: { venta },
      revisar: erroresDelFormulario,
      erroresDelServidor: estado.errores,
    });

  return (
    <form
      action={enviar}
      onSubmit={alEnviar}
      noValidate
      className={estilos.acciones}
    >
      <Campo
        name="venta"
        etiqueta="Tipo de cambio de venta de hoy"
        inputMode="decimal"
        autoComplete="off"
        ayuda="Colones por dólar, el de referencia del Banco Central, como 508,25"
        value={valores.venta}
        onChange={(evento) => cambiar("venta", evento.target.value)}
        error={errorDe("venta")}
      />
      <div>
        <Boton type="submit" disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar tipo de cambio"}
        </Boton>
      </div>
      {estado.error && respuestaVigente ? <Aviso>{estado.error}</Aviso> : null}
    </form>
  );
}
