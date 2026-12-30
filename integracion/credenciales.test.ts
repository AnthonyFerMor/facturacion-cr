import { randomBytes } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { esAmbiente } from "@/dominio/ambientes";
import { type Contexto, descifrar } from "@/servidor/cifrado";
import {
  abrirLlave,
  abrirUsuario,
  type CredencialesAbiertas,
  type EmisorPropio,
  guardarCifradas,
} from "@/servidor/credenciales/cifradas";
import { crearClienteDeServicio } from "@/servidor/supabase/servicio";

// guardarCifradas contra Postgres de verdad y con la llave maestra que deja
// `npm run setup`: en la tabla no queda ningún dato legible, cada uno se descifra
// solo con su emisor, su ambiente y su campo, y volver a cargar reemplaza la fila.
// Usa el emisor del seed.

const supabase = crearClienteDeServicio();
const TEXTO_CIFRADO = /^v\d+\.[\w-]{16}\.[\w-]{22}\.[\w-]+$/;
const CAMPOS = ["usuario", "contrasena", "llave", "pin"] as const;
let emisor: EmisorPropio;

function credenciales(pin: string): CredencialesAbiertas {
  return {
    usuario: "cpf-01-0000-0000@ejemplo.test",
    contrasena: "contraseña inventada",
    llave: randomBytes(2500),
    pin,
    certificadoVenceEn: new Date("2028-03-01T12:00:00.000Z"),
  };
}

function contexto(campo: Contexto["campo"]): Contexto {
  return { emisor: emisor.id, ambiente: emisor.ambiente, campo };
}

async function filasDelEmisor() {
  const { data, error } = await supabase
    .from("credenciales_hacienda")
    .select("*")
    .eq("emisor_id", emisor.id)
    .eq("ambiente", emisor.ambiente);
  if (error) {
    throw new Error(error.message);
  }
  return data;
}

beforeAll(async () => {
  const { data, error } = await supabase
    .from("emisores")
    .select("id, ambiente")
    .eq("numero_identificacion", "100000042")
    .single();
  if (error || !esAmbiente(data.ambiente)) {
    throw new Error("Falta el emisor del seed: corra npx supabase db reset.");
  }
  emisor = { id: data.id, ambiente: data.ambiente };
});

describe("credenciales guardadas", () => {
  it("quedan cifradas y cada una vuelve entera con su contexto", async () => {
    const abiertas = credenciales("4821");

    expect(await guardarCifradas(emisor, abiertas)).toEqual({ ok: true });

    const [fila] = await filasDelEmisor();
    for (const campo of CAMPOS) {
      expect(fila[campo], campo).toMatch(TEXTO_CIFRADO);
    }
    expect(descifrar(fila.usuario, contexto("usuario"))).toEqual({
      ok: true,
      valor: Buffer.from(abiertas.usuario, "utf8"),
    });
    expect(descifrar(fila.contrasena, contexto("contrasena"))).toEqual({
      ok: true,
      valor: Buffer.from(abiertas.contrasena, "utf8"),
    });
    expect(descifrar(fila.llave, contexto("llave"))).toEqual({
      ok: true,
      valor: abiertas.llave,
    });
    expect(descifrar(fila.pin, contexto("pin"))).toEqual({
      ok: true,
      valor: Buffer.from("4821", "utf8"),
    });
    expect(new Date(fila.certificado_vence_en).toISOString()).toBe(
      abiertas.certificadoVenceEn.toISOString(),
    );
  });

  it("el PIN guardado no se descifra como si fuera la contraseña", async () => {
    await guardarCifradas(emisor, credenciales("4821"));

    const [fila] = await filasDelEmisor();
    expect(descifrar(fila.pin, contexto("contrasena"))).toEqual({
      ok: false,
      motivo: "no-autentica",
    });
  });

  it("volver a cargar reemplaza la fila del emisor", async () => {
    await guardarCifradas(emisor, credenciales("1111"));
    await guardarCifradas(emisor, credenciales("2222"));

    const filas = await filasDelEmisor();
    expect(filas).toHaveLength(1);
    expect(descifrar(filas[0].pin, contexto("pin"))).toEqual({
      ok: true,
      valor: Buffer.from("2222", "utf8"),
    });
  });
});

// Lo que piden los trabajos: la llave para firmar y el usuario para enviar.
describe("credenciales abiertas", () => {
  it("cada una vuelve como se cargó", async () => {
    const { usuario, contrasena, llave, pin } = credenciales("4821");
    await guardarCifradas(emisor, {
      ...credenciales("4821"),
      llave,
    });

    expect(await abrirUsuario(emisor)).toEqual({ usuario, contrasena });
    expect(await abrirLlave(emisor)).toEqual({ llave, pin });
  });

  // Las del modo simulado son inventadas: mandarlas a Hacienda sería un error.
  it("las de un ambiente no sirven para el otro", async () => {
    await guardarCifradas(emisor, credenciales("4821"));

    expect(await abrirUsuario({ ...emisor, ambiente: "pruebas" })).toBeNull();
  });
});
