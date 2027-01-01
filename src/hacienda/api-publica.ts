import { z } from "zod";

import { PATRON_CABYS } from "@/dominio/cabys";
import type { Monto } from "@/dominio/montos";
import { leerTipoDeCambio } from "@/dominio/tipo-de-cambio";
import { registrarError } from "@/servidor/registro";

// Consultas a la API pública de Hacienda (https://api.hacienda.go.cr/docs).
// Hacienda bloquea la IP diez minutos si se pasa el límite de solicitudes, y la API
// a veces no contesta: quien llama tiene que poder seguir sin la respuesta.

const ORIGEN = process.env.HACIENDA_API_URL ?? "https://api.hacienda.go.cr";
const ESPERA_MAXIMA_MS = 5000;
// Valores vistos en las respuestas de `/fe/ae`: estado «A» en las actividades
// activas y tipo «P» en la principal («S» en las secundarias).
const ACTIVIDAD_ACTIVA = "A";
const ACTIVIDAD_PRINCIPAL = "P";

type Respuesta = { estado: number; ok: boolean; cuerpo: unknown };

function leerJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

/**
 * Pide una ruta de la API. Devuelve `null` si Hacienda no contesta a tiempo, también
 * cuando la respuesta se corta a medio cuerpo.
 */
async function pedir(ruta: string): Promise<Respuesta | null> {
  try {
    const respuesta = await fetch(`${ORIGEN}${ruta}`, {
      signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
    });
    const { status: estado, ok } = respuesta;
    const cuerpo = ok ? leerJson(await respuesta.text()) : null;
    return { estado, ok, cuerpo };
  } catch {
    return null;
  }
}

const codigoDeFalla = (respuesta: Respuesta | null) =>
  respuesta ? `http-${respuesta.estado}` : "sin-respuesta";

/**
 * Deja la falla en el registro y devuelve lo que reciben las pantallas. La línea no
 * lleva la dirección consultada, que trae la identificación o el texto buscado.
 */
function sinRespuesta(
  tipo: "actividades" | "cabys" | "tipo-de-cambio",
  codigo: string,
) {
  registrarError("No se pudo consultar la API de Hacienda", { tipo, codigo });
  return { ok: false, motivo: "sin-respuesta" } as const;
}

// Hacienda manda algunas descripciones con espacios repetidos.
const limpiar = (descripcion: string) =>
  descripcion.replace(/\s+/g, " ").trim();

export type Actividad = {
  codigo: string;
  descripcion: string;
  principal: boolean;
};

export type ConsultaDeActividades =
  | { ok: true; nombre: string; actividades: Actividad[] }
  | { ok: false; motivo: "no-inscrita" | "sin-respuesta" };

const esquemaRespuesta = z.object({
  nombre: z.string(),
  actividades: z.array(
    z.object({
      estado: z.string(),
      tipo: z.string(),
      codigo: z.string(),
      descripcion: z.string(),
    }),
  ),
});

/**
 * Las actividades económicas activas que una identificación tiene inscritas en
 * Hacienda, con la principal primero.
 */
export async function consultarActividades(
  identificacion: string,
): Promise<ConsultaDeActividades> {
  const respuesta = await pedir(
    `/fe/ae?identificacion=${encodeURIComponent(identificacion)}`,
  );
  // 404: Hacienda no tiene esa identificación. 400: no le reconoce el formato.
  if (respuesta?.estado === 404 || respuesta?.estado === 400) {
    return { ok: false, motivo: "no-inscrita" };
  }
  if (!respuesta?.ok) {
    return sinRespuesta("actividades", codigoDeFalla(respuesta));
  }

  const datos = esquemaRespuesta.safeParse(respuesta.cuerpo);
  if (!datos.success) {
    return sinRespuesta("actividades", "formato");
  }

  const actividades = datos.data.actividades
    .filter((actividad) => actividad.estado === ACTIVIDAD_ACTIVA)
    .map((actividad) => ({
      codigo: actividad.codigo,
      descripcion: limpiar(actividad.descripcion),
      principal: actividad.tipo === ACTIVIDAD_PRINCIPAL,
    }))
    .sort((a, b) => Number(b.principal) - Number(a.principal));

  return { ok: true, nombre: datos.data.nombre.trim(), actividades };
}

export type CodigoCabys = { codigo: string; descripcion: string };

export type BusquedaEnCabys =
  | { ok: true; resultados: CodigoCabys[] }
  | { ok: false; motivo: "sin-respuesta" };

const esquemaCodigoCabys = z.object({
  codigo: z.string(),
  descripcion: z.string(),
});
// Por texto, `/fe/cabys` devuelve los códigos dentro de `cabys`; por código, la lista
// sola. Sin resultados responde 200 con la lista vacía, no 404.
const esquemaBusquedaPorTexto = z
  .object({ cabys: z.array(esquemaCodigoCabys) })
  .transform((datos) => datos.cabys);
const esquemaBusquedaPorCodigo = z.array(esquemaCodigoCabys);

/**
 * Busca en el catálogo CAByS: por código si recibe 13 dígitos y, si no, por las
 * palabras de la descripción.
 */
export async function buscarEnCabys(texto: string): Promise<BusquedaEnCabys> {
  const porCodigo = PATRON_CABYS.test(texto);
  const respuesta = await pedir(
    porCodigo
      ? `/fe/cabys?codigo=${texto}`
      : `/fe/cabys?q=${encodeURIComponent(texto)}`,
  );
  if (!respuesta?.ok) {
    return sinRespuesta("cabys", codigoDeFalla(respuesta));
  }

  const esquema = porCodigo
    ? esquemaBusquedaPorCodigo
    : esquemaBusquedaPorTexto;
  const datos = esquema.safeParse(respuesta.cuerpo);
  if (!datos.success) {
    return sinRespuesta("cabys", "formato");
  }

  return {
    ok: true,
    resultados: datos.data.map((resultado) => ({
      codigo: resultado.codigo,
      descripcion: limpiar(resultado.descripcion),
    })),
  };
}

export type ConsultaDelTipoDeCambio =
  | { ok: true; dia: string; venta: Monto; compra: Monto }
  | { ok: false; motivo: "sin-respuesta" };

const esquemaValorDelDia = z.object({
  fecha: z.iso.date(),
  valor: z.number(),
});
const esquemaTipoDeCambio = z.object({
  venta: esquemaValorDelDia,
  compra: esquemaValorDelDia,
});

/**
 * El tipo de cambio de referencia del dólar que Hacienda publica hoy, con el día que
 * dice la respuesta. Quien llama compara ese día con el que necesita.
 */
export async function consultarTipoDeCambio(): Promise<ConsultaDelTipoDeCambio> {
  const respuesta = await pedir("/indicadores/tc/dolar");
  if (!respuesta?.ok) {
    return sinRespuesta("tipo-de-cambio", codigoDeFalla(respuesta));
  }

  const datos = esquemaTipoDeCambio.safeParse(respuesta.cuerpo);
  // Cada valor trae su fecha. Con dos distintas no se sabe de qué día es la pareja.
  if (!datos.success || datos.data.venta.fecha !== datos.data.compra.fecha) {
    return sinRespuesta("tipo-de-cambio", "formato");
  }

  const venta = leerTipoDeCambio(String(datos.data.venta.valor));
  const compra = leerTipoDeCambio(String(datos.data.compra.valor));
  if (!venta.ok || !compra.ok) {
    return sinRespuesta("tipo-de-cambio", "formato");
  }
  return {
    ok: true,
    dia: datos.data.venta.fecha,
    venta: venta.monto,
    compra: compra.monto,
  };
}
