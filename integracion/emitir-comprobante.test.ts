import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { armarConsecutivo } from "@/dominio/clave";
import { crearClienteDeServicio } from "@/servidor/supabase/servicio";

import {
  aceptar,
  anular,
  crearBorradores,
  crearPersona,
  dato,
  emitir,
  type Persona,
  SUCURSAL,
  TERMINAL,
} from "./apoyo";

// emitir_comprobante y emitir_nota_de_credito contra Postgres de verdad y con muchas llamadas
// a la vez. pgTAP corre en una sola sesión y no puede probar que dos emisiones no se llevan
// el mismo número.
// Cada corrida crea su persona, su emisor y su cliente, y al final borra la cuenta.

const servicio = crearClienteDeServicio();
const EMISIONES = 20;

let persona: Persona;

async function ultimoNumero(tipo = "09"): Promise<number> {
  const { data, error } = await servicio
    .from("consecutivos")
    .select("ultimo_numero")
    .eq("emisor_id", persona.emisorId)
    .eq("tipo", tipo)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  return data?.ultimo_numero ?? 0;
}

/** Los consecutivos que siguen al número dado, armados por el dominio. */
function consecutivosDesde(anterior: number, cuantos: number): string[] {
  return Array.from({ length: cuantos }, (_, orden) => {
    const armado = armarConsecutivo({
      sucursal: SUCURSAL,
      terminal: TERMINAL,
      tipo: "09",
      numero: anterior + orden + 1,
    });
    if (!armado.ok) {
      throw new Error(armado.motivo);
    }
    return armado.consecutivo;
  });
}

beforeAll(async () => {
  persona = await crearPersona();
});

afterAll(async () => {
  const { error } = await servicio.auth.admin.deleteUser(persona.usuarioId);
  expect(error).toBeNull();
});

describe("veinte emisiones a la vez", () => {
  it("toman veinte números seguidos, sin repetir ninguno ni dejar huecos", async () => {
    const ids = await crearBorradores(persona, EMISIONES);
    const anterior = await ultimoNumero();

    const respuestas = await Promise.all(ids.map((id) => emitir(persona, id)));

    expect(
      respuestas.map((respuesta) => dato(respuesta).consecutivo).sort(),
    ).toEqual(consecutivosDesde(anterior, EMISIONES));
  });

  // Las que fallan ya habían reservado un número: el código de seguridad se revisa al
  // guardar el comprobante. Si ese número no volviera atrás, quedaría un hueco.
  it("las que fallan en el medio no dejan huecos", async () => {
    const ids = await crearBorradores(persona, EMISIONES);
    const anterior = await ultimoNumero();
    const falla = (orden: number) => orden % 4 === 0;

    const respuestas = await Promise.all(
      ids.map((id, orden) =>
        emitir(persona, id, falla(orden) ? { codigoDeSeguridad: "corto" } : {}),
      ),
    );

    const fallidas = respuestas.filter((_, orden) => falla(orden));
    expect(fallidas.map(({ error }) => error?.code)).toEqual(
      fallidas.map(() => "23514"),
    );
    const emitidas = respuestas.filter((_, orden) => !falla(orden));
    expect(
      emitidas.map((respuesta) => dato(respuesta).consecutivo).sort(),
    ).toEqual(consecutivosDesde(anterior, emitidas.length));
  });
});

describe("el mismo borrador emitido diez veces a la vez", () => {
  it("sale una sola vez y todas las llamadas devuelven el mismo", async () => {
    const [id] = await crearBorradores(persona, 1);
    const anterior = await ultimoNumero();

    const respuestas = await Promise.all(
      Array.from({ length: 10 }, () => emitir(persona, id)),
    );

    const [consecutivo] = consecutivosDesde(anterior, 1);
    for (const respuesta of respuestas) {
      expect(dato(respuesta)).toMatchObject({ id, consecutivo });
    }
    expect(await ultimoNumero()).toBe(anterior + 1);
  });
});

describe("la misma factura anulada diez veces a la vez", () => {
  it("deja una sola nota de crédito, y las facturas siguen con su numeración", async () => {
    const [id] = await crearBorradores(persona, 1);
    dato(await emitir(persona, id));
    await aceptar(id);
    const facturas = await ultimoNumero();

    // Cada llamada trae su código, como diez pedidos distintos.
    const respuestas = await Promise.all(
      Array.from({ length: 10 }, (_, orden) =>
        anular(persona, id, { codigoDeSeguridad: `1234567${orden}` }),
      ),
    );

    const [nota, ...repetidas] = respuestas.map((respuesta) => dato(respuesta));
    expect(nota).toMatchObject({
      tipo: "03",
      consecutivo: "00100001030000000001",
      referencia_id: id,
    });
    expect(repetidas).toEqual(repetidas.map(() => nota));
    expect(await ultimoNumero("03")).toBe(1);
    expect(await ultimoNumero()).toBe(facturas);
  });
});
