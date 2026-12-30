import { z } from "zod";

import {
  calcularFactura,
  calcularLineaEnTexto,
  MAXIMO_DE_LINEAS,
  TARIFAS,
} from "@/dominio/factura-de-exportacion";

import { numeroEnTexto, valoresDe } from "../formulario";
import { esquemaServicio, precioEnTexto } from "../servicios/esquema";

/** Lo que una línea copia del servicio elegido (decisión 0022). */
const DATOS_DEL_SERVICIO = {
  codigo_cabys: true,
  detalle: true,
  unidad_medida: true,
} as const;

/** Los campos de una línea en el formulario, con el nombre de su columna. */
export const CAMPOS_DE_LA_LINEA = [
  "codigo_cabys",
  "detalle",
  "unidad_medida",
  "cantidad",
  "precio_unitario",
] as const;

export type CampoDeLaLinea = (typeof CAMPOS_DE_LA_LINEA)[number];

export type ValoresDeLaLinea = Record<
  CampoDeLaLinea | "codigo_tarifa",
  string
> & {
  /** La distingue de las otras en el formulario y va en el nombre de sus controles. */
  clave: string;
};

export type ValoresDelBorrador = {
  cliente_id: string;
  lineas: ValoresDeLaLinea[];
};

/**
 * Los errores van con el nombre del control que se corrige. El de `lineas` habla de todas
 * juntas y no es de ningún control.
 */
export type ErroresDelBorrador = Partial<Record<string, string>>;

/** El nombre de un control de una línea: «cantidad-2». `servicio` es la lista de servicios. */
export const controlDe = (campo: CampoDeLaLinea | "servicio", clave: string) =>
  `${campo}-${clave}`;

// Diez mil millones es el tope de un monto (decisión 0003).
const PASA_DEL_TOPE = "tiene que ser menor que USD 10 000 000 000";

const esquemaLinea = z
  .object({
    ...esquemaServicio.pick(DATOS_DEL_SERVICIO).shape,
    // El XSD admite 3 decimales.
    cantidad: numeroEnTexto(/^\d{1,10}(\.\d{1,3})?$/, {
      vacio: "Escriba la cantidad",
      formato: "Escriba la cantidad con números, como 40 o 1,5",
      largo: "La cantidad admite hasta 10 enteros y 3 decimales",
      cero: "La cantidad tiene que ser mayor que cero",
    }),
    precio_unitario: precioEnTexto,
    codigo_tarifa: z
      .string()
      .refine(
        (codigo) => TARIFAS.some((tarifa) => tarifa.codigo === codigo),
        "Elija la tarifa",
      ),
  })
  .superRefine((linea, contexto) => {
    const calculo = calcularLineaEnTexto(linea);
    if (!calculo.ok && calculo.motivo === "fuera-de-rango") {
      contexto.addIssue({
        code: "custom",
        path: ["precio_unitario"],
        message: `El total de la línea ${PASA_DEL_TOPE}`,
      });
    }
  });

const esquemaBorrador = z.object({
  cliente_id: z.uuid("Elija un cliente"),
  lineas: z
    .array(esquemaLinea)
    .min(1, "La factura necesita al menos una línea")
    .max(MAXIMO_DE_LINEAS, `La factura admite hasta ${MAXIMO_DE_LINEAS} líneas`)
    .refine((lineas) => {
      const calculo = calcularFactura(lineas);
      return calculo.ok || calculo.motivo !== "fuera-de-rango";
    }, `El total de la factura ${PASA_DEL_TOPE}`),
});

export type Borrador = z.infer<typeof esquemaBorrador>;

export type RevisionDelBorrador =
  { ok: true; borrador: Borrador } | { ok: false; errores: ErroresDelBorrador };

/**
 * Revisa un borrador. La usan el formulario, antes de enviar, la acción que lo guarda y,
 * con lo que hay en la base, la que lo emite: las tres pasan por el mismo esquema.
 */
export function revisarBorrador(
  valores: ValoresDelBorrador,
): RevisionDelBorrador {
  const resultado = esquemaBorrador.safeParse(valores);
  if (resultado.success) {
    return { ok: true, borrador: resultado.data };
  }
  const errores: ErroresDelBorrador = {};
  for (const problema of resultado.error.issues) {
    const { control, mensaje } = ubicar(problema, valores.lineas);
    errores[control] ??= mensaje;
  }
  return { ok: false, errores };
}

/** En qué control del formulario se corrige un problema, y qué se dice ahí. */
function ubicar(
  { path, message }: { path: PropertyKey[]; message: string },
  lineas: ValoresDeLaLinea[],
): { control: string; mensaje: string } {
  const [campo, posicion, columna] = path;
  if (columna === undefined) {
    return { control: String(campo), mensaje: message };
  }
  // La tarifa se elige una vez para toda la factura.
  if (columna === "codigo_tarifa") {
    return { control: columna, mensaje: message };
  }
  const { clave } = lineas[Number(posicion)];
  // Lo que se copia del servicio no se escribe: se corrige eligiendo otro.
  if (columna in DATOS_DEL_SERVICIO) {
    return {
      control: controlDe("servicio", clave),
      mensaje: "Elija un servicio",
    };
  }
  return {
    control: controlDe(columna as CampoDeLaLinea, clave),
    mensaje: message,
  };
}

/**
 * Lee del formulario el cliente y las líneas, sin espacios a los lados. Cada línea manda
 * su clave en un campo `linea`, en el orden en que van en la factura.
 */
export function valoresDelFormulario(datos: FormData): ValoresDelBorrador {
  const { cliente_id, codigo_tarifa } = valoresDe(datos, [
    "cliente_id",
    "codigo_tarifa",
  ]);
  return {
    cliente_id,
    lineas: datos.getAll("linea").map((dato) => {
      const clave = String(dato);
      return valoresDeLaLinea(clave, codigo_tarifa, (control) =>
        String(datos.get(control) ?? "").trim(),
      );
    }),
  };
}

/** Junta los campos de una línea. `leer` da lo que hay escrito en un control. */
export function valoresDeLaLinea(
  clave: string,
  codigoTarifa: string,
  leer: (control: string) => string,
): ValoresDeLaLinea {
  const campos = Object.fromEntries(
    CAMPOS_DE_LA_LINEA.map((campo) => [campo, leer(controlDe(campo, clave))]),
  ) as Record<CampoDeLaLinea, string>;
  return { clave, codigo_tarifa: codigoTarifa, ...campos };
}
