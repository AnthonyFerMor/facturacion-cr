import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { armarXml } from "@/hacienda/armado";
import { firmarComprobante } from "@/hacienda/firma";
import type {
  ResultadoDeConsulta,
  ResultadoDeEnvio,
} from "@/hacienda/pasarela";
import {
  CLIENTES_DEL_SIMULADOR,
  crearPasarelaSimulada,
} from "@/hacienda/pasarela-simulada";
import {
  BUCKET_DE_COMPROBANTES,
  rutaDelArchivo,
} from "@/servidor/comprobantes/archivos";
import {
  conBitacora,
  type PasarelaDeUnComprobante,
} from "@/servidor/comprobantes/bitacora";
import { reintentarComprobante } from "@/servidor/comprobantes/reintentar";
import { obtenerXmlFirmado } from "@/servidor/comprobantes/xml-firmado";
import { guardarCifradas } from "@/servidor/credenciales/cifradas";
import { abrirPasarela } from "@/servidor/hacienda/pasarela-del-comprobante";
import { crearRecepcionesSimuladas } from "@/servidor/hacienda/recepciones-simuladas";
import { crearClienteDeServicio } from "@/servidor/supabase/servicio";
import { crearCola } from "@/servidor/trabajos/cola";
import { EJECUTORES } from "@/servidor/trabajos/ejecutores";
import { procesarTrabajos } from "@/servidor/trabajos/procesador";

import { generarLlaveDePrueba } from "../scripts/generar-llave.mjs";
import {
  crearBorradores,
  crearPersona,
  dato,
  emitir,
  type Persona,
} from "./apoyo";

// Los trabajos `enviar` y `consultar` contra Postgres, Storage y el simulador de Hacienda.
// Cada comprobante tiene que llegar a un estado final por cualquiera de los caminos de la
// decisión 0007, sin que nadie lo mande dos veces ni lo firme de nuevo.
// Vacía la tabla `trabajos` antes de cada prueba.

// Siguen siendo las de verdad: `spy` solo deja contar las llamadas y cambiar alguna.
vi.mock("@/hacienda/armado", { spy: true });
vi.mock("@/hacienda/firma", { spy: true });
vi.mock("@/servidor/hacienda/pasarela-del-comprobante", { spy: true });

const PIN = "4821";
const VENCIDO = new Date(0).toISOString();
const SIN_RESPUESTA = { ok: false, motivo: "sin-respuesta" } as const;
const CREDENCIALES = "Hacienda rechazó las credenciales";

const servicio = crearClienteDeServicio();
const archivos = servicio.storage.from(BUCKET_DE_COMPROBANTES);
const cola = crearCola(servicio);

let persona: Persona;
/** El id de cada cliente que hace fallar al simulador, por su identificación. */
let clientes: Map<string, string>;

/** Emite una factura para un cliente del simulador, o para uno cualquiera. */
async function emitirPara(cliente?: string): Promise<string> {
  const clienteId = (cliente && clientes.get(cliente)) || persona.clienteId;
  const [id] = await crearBorradores({ ...persona, clienteId }, 1);
  dato(await emitir(persona, id));
  return id;
}

async function leer(id: string) {
  return dato(
    await servicio
      .from("comprobantes")
      .select("estado, mensaje, clave, emisor_id, ambiente, fecha_emision")
      .eq("id", id)
      .single(),
  );
}

async function archivoDe(id: string, sufijo = "") {
  const { clave, emisor_id, ambiente, fecha_emision } = await leer(id);
  return rutaDelArchivo(
    {
      emisor_id,
      ambiente: String(ambiente),
      fecha_emision: String(fecha_emision),
    },
    `${clave}${sufijo}.xml`,
  );
}

const contenido = async (ruta: string) =>
  dato(await archivos.download(ruta)).text();

/** El XML que recibió el simulador, o `undefined` si no le llegó ninguno. */
async function recibidoPorHacienda(id: string): Promise<string | undefined> {
  const { clave } = await leer(id);
  const { data } = await servicio
    .from("recepciones_simuladas")
    .select("xml")
    .eq("clave", String(clave))
    .maybeSingle();
  return data?.xml;
}

/** La bitácora en orden, como `tipo: resultado`. */
async function bitacora(id: string): Promise<string[]> {
  const eventos = dato(
    await servicio
      .from("eventos_comprobante")
      .select("tipo, resultado")
      .eq("comprobante_id", id)
      .order("id"),
  );
  return eventos.map(({ tipo, resultado }) => `${tipo}: ${resultado}`);
}

async function pendiente(id: string) {
  const { data, error } = await servicio
    .from("trabajos")
    .select("*")
    .eq("comprobante_id", id)
    .eq("estado", "pendiente")
    .maybeSingle();
  expect(error).toBeNull();
  return data;
}

async function cambiarTrabajo(
  id: string,
  cambios: { proximo_intento?: string; tomado_hasta?: string },
) {
  const { error } = await servicio
    .from("trabajos")
    .update(cambios)
    .eq("id", id);
  expect(error).toBeNull();
}

const procesar = () => procesarTrabajos(cola, EJECUTORES);

/**
 * Corre los pasos de un comprobante hasta que no le queda ninguno, y devuelve los segundos
 * que esperó cada uno. En vez de esperarlos, los adelanta en el reloj del simulador.
 */
async function hastaElFinal(
  id: string,
  { adelantarElReloj = true } = {},
): Promise<number[]> {
  const esperas: number[] = [];
  for (;;) {
    const trabajo = await pendiente(id);
    if (!trabajo) {
      return esperas;
    }
    const espera = Math.round(
      (Date.parse(trabajo.proximo_intento) - Date.parse(trabajo.creado_en)) /
        1000,
    );
    esperas.push(espera);
    if (adelantarElReloj) {
      vi.setSystemTime(Date.now() + espera * 1000);
    }
    await cambiarTrabajo(trabajo.id, { proximo_intento: VENCIDO });
    await procesar();
  }
}

/** Para la próxima vez que un trabajo abra la pasarela: contesta lo que se le diga. */
function unaVez(
  id: string,
  respuestas: { envio?: ResultadoDeEnvio; consulta?: ResultadoDeConsulta },
) {
  const doble: PasarelaDeUnComprobante = {
    enviar: async () => respuestas.envio ?? SIN_RESPUESTA,
    consultar: async () => respuestas.consulta ?? SIN_RESPUESTA,
  };
  vi.mocked(abrirPasarela).mockResolvedValueOnce(
    conBitacora(doble, servicio, id),
  );
}

beforeAll(async () => {
  persona = await crearPersona();
  expect(
    await guardarCifradas(
      { id: persona.emisorId, ambiente: "simulado" },
      {
        usuario: "usuario-inventado",
        contrasena: "contraseña inventada",
        llave: generarLlaveDePrueba({ pin: PIN }),
        pin: PIN,
        certificadoVenceEn: new Date(),
      },
    ),
  ).toEqual({ ok: true });
  const filas = dato(
    await persona.sesion
      .from("clientes")
      .insert(
        Object.values(CLIENTES_DEL_SIMULADOR).map((numero) => ({
          numero_identificacion: numero,
          nombre: "Cliente del Simulador",
          correo: "simulador@ejemplo.test",
        })),
      )
      .select("id, numero_identificacion"),
  );
  clientes = new Map(
    filas.map(({ id, numero_identificacion }) => [numero_identificacion, id]),
  );
});

afterAll(async () => {
  // Borrar la cuenta no borra los archivos.
  const raiz = `${persona.emisorId}/simulado`;
  for (const { name: anio } of dato(await archivos.list(raiz))) {
    for (const { name: mes } of dato(await archivos.list(`${raiz}/${anio}`))) {
      const carpeta = `${raiz}/${anio}/${mes}`;
      const guardados = dato(await archivos.list(carpeta));
      await archivos.remove(guardados.map(({ name }) => `${carpeta}/${name}`));
    }
  }
  const { error } = await servicio.auth.admin.deleteUser(persona.usuarioId);
  expect(error).toBeNull();
});

beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { error } = await servicio
    .from("trabajos")
    .delete()
    .not("id", "is", null);
  expect(error).toBeNull();
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("cada resultado de un envío", () => {
  it("recibido: pasa a enviado y, cuando Hacienda responde, a aceptado", async () => {
    const id = await emitirPara();

    await procesar();
    expect(await leer(id)).toMatchObject({ estado: "enviado", mensaje: null });

    // El simulador responde a los 8 segundos: la consulta de los 5 lo encuentra en proceso.
    expect(await hastaElFinal(id)).toEqual([5, 10]);
    const { estado, mensaje, clave } = await leer(id);
    expect({ estado, mensaje }).toEqual({ estado: "aceptado", mensaje: null });
    expect(await recibidoPorHacienda(id)).toBe(
      await contenido(await archivoDe(id)),
    );
    const respuesta = await contenido(await archivoDe(id, "_respuesta"));
    expect(respuesta).toContain(`<Clave>${clave}</Clave>`);
    expect(respuesta).toContain("<EstadoMensaje>Aceptado</EstadoMensaje>");
    expect(await bitacora(id)).toEqual([
      "estado: en_cola",
      "firma: firmado",
      "envio: recibido",
      "estado: enviado",
      "consulta: procesando",
      "consulta: aceptado",
      "estado: aceptado",
    ]);
  });

  // Un procesador lo envió y murió antes de anotarlo. Darlo por malo dejaría en error una
  // factura que Hacienda tiene.
  it("400 porque ya lo tenía: sigue como recibido", async () => {
    const id = await emitirPara();
    const firma = await obtenerXmlFirmado(id);
    if (!firma.ok) {
      throw new Error(firma.motivo);
    }
    await crearPasarelaSimulada(
      crearRecepcionesSimuladas(servicio, persona.emisorId),
    ).enviar(firma.firmado);

    await hastaElFinal(id);

    expect((await leer(id)).estado).toBe("aceptado");
    expect(await bitacora(id)).toEqual([
      "estado: en_cola",
      "firma: firmado",
      "envio: envio-rechazado",
      "consulta: recibido",
      "estado: enviado",
      "consulta: procesando",
      "consulta: aceptado",
      "estado: aceptado",
    ]);
  });

  it("400 porque el XML está mal: pasa a error con el detalle, sin reintentar", async () => {
    const id = await emitirPara();
    await obtenerXmlFirmado(id);
    const ruta = await archivoDe(id);
    await archivos.remove([ruta]);
    dato(
      await archivos.upload(ruta, "<Dañado/>", {
        contentType: "application/xml",
      }),
    );

    expect(await hastaElFinal(id)).toEqual([0]);

    const { estado, mensaje } = await leer(id);
    expect(estado).toBe("error");
    expect(mensaje).toContain("Hacienda no recibió el comprobante.");
    expect(mensaje).toContain("El XML no cumple el XSD.");
    expect(await bitacora(id)).toEqual([
      "estado: en_cola",
      "firma: firmado",
      "envio: envio-rechazado",
      "consulta: no-encontrado",
      "estado: error",
    ]);
  });

  it("credenciales rechazadas: pasa a error y dice qué hacer", async () => {
    const id = await emitirPara(CLIENTES_DEL_SIMULADOR.credenciales);

    expect(await hastaElFinal(id)).toEqual([0]);

    const { estado, mensaje } = await leer(id);
    expect(estado).toBe("error");
    expect(mensaje).toContain(CREDENCIALES);
    expect(await bitacora(id)).toContain("envio: credenciales-rechazadas");
  });

  // Reenviarlo a ciegas daría un 400 y una factura recibida quedaría marcada con error.
  it("sin respuesta pero llegó: lo encuentra por la clave y no lo reenvía", async () => {
    const id = await emitirPara(CLIENTES_DEL_SIMULADOR.corte);

    await hastaElFinal(id);

    expect((await leer(id)).estado).toBe("aceptado");
    expect(await bitacora(id)).toEqual([
      "estado: en_cola",
      "firma: firmado",
      "envio: sin-respuesta",
      "consulta: aceptado",
      "estado: enviado",
      "estado: aceptado",
    ]);
  });

  it.each([
    ["sin respuesta", CLIENTES_DEL_SIMULADOR.sinRespuesta],
    ["error del servidor", CLIENTES_DEL_SIMULADOR.errorDelServidor],
  ])(
    "%s y no llegó: consulta cinco veces en diez minutos, lo reenvía tres y pasa a error",
    async (_caso, cliente) => {
      const id = await emitirPara(cliente);

      const [emision, ...esperas] = await hastaElFinal(id);

      // El reenvío no espera, así que corre en la misma pasada que la última consulta.
      const vuelta = [20, 40, 80, 160, 300];
      expect(emision).toBe(0);
      expect(esperas).toEqual([...vuelta, ...vuelta, ...vuelta, ...vuelta]);
      const { estado, mensaje } = await leer(id);
      expect(estado).toBe("error");
      expect(mensaje).toContain("Hacienda no respondió");
      expect(await recibidoPorHacienda(id)).toBeUndefined();
      expect(firmarComprobante).toHaveBeenCalledOnce();
      const envioYConsultas = [
        "envio: sin-respuesta",
        "consulta: no-encontrado",
      ];
      expect(await bitacora(id)).toEqual([
        "estado: en_cola",
        "firma: firmado",
        ...Array.from({ length: 4 }, () => envioYConsultas).flat(),
        "estado: error",
      ]);
    },
  );

  it("si el reenvío llega, sigue como recibido, con el mismo XML", async () => {
    const id = await emitirPara();
    // Se pierde el primer envío, y las consultas que siguen son las del simulador.
    unaVez(id, { envio: SIN_RESPUESTA });

    await hastaElFinal(id);

    expect((await leer(id)).estado).toBe("aceptado");
    expect(firmarComprobante).toHaveBeenCalledOnce();
    expect(await recibidoPorHacienda(id)).toBe(
      await contenido(await archivoDe(id)),
    );
  });

  it("sin respuesta, y al averiguar rechaza las credenciales: pasa a error", async () => {
    const id = await emitirPara();
    unaVez(id, { envio: SIN_RESPUESTA });
    await procesar();
    unaVez(id, { consulta: { ok: false, motivo: "credenciales-rechazadas" } });

    expect(await hastaElFinal(id)).toEqual([20]);

    const { estado, mensaje } = await leer(id);
    expect(estado).toBe("error");
    expect(mensaje).toContain(CREDENCIALES);
  });

  // La consulta que sigue a un 400 también puede fallar, y entonces no se sabe nada.
  it("400 y la consulta no responde: sigue averiguando", async () => {
    const id = await emitirPara();
    unaVez(id, {
      envio: { ok: false, motivo: "envio-rechazado", codigo: 400 },
      consulta: SIN_RESPUESTA,
    });

    await procesar();

    expect((await leer(id)).estado).toBe("en_cola");
    expect(await pendiente(id)).toMatchObject({ tipo: "enviar", paso: 1 });
  });
});

describe("la consulta del estado", () => {
  it("espera cada vez más hasta que llega la respuesta", async () => {
    const id = await emitirPara(CLIENTES_DEL_SIMULADOR.demora);
    await procesar();

    // La respuesta llega a los cinco minutos.
    expect(await hastaElFinal(id)).toEqual([5, 10, 20, 40, 80, 160]);

    expect((await leer(id)).estado).toBe("aceptado");
  });

  it("un rechazo guarda la respuesta y su motivo", async () => {
    const id = await emitirPara(CLIENTES_DEL_SIMULADOR.rechazo);

    await hastaElFinal(id);

    const { estado, mensaje } = await leer(id);
    expect(estado).toBe("rechazado");
    expect(mensaje).toContain("Rechazo de prueba");
    expect(await contenido(await archivoDe(id, "_respuesta"))).toContain(
      "<EstadoMensaje>Rechazado</EstadoMensaje>",
    );
  });

  // Con el reloj del simulador quieto, el comprobante sigue recibido y sin respuesta.
  it("a las 24 horas sin respuesta pasa a error, sin repetir lo mismo en la bitácora", async () => {
    const id = await emitirPara();
    await procesar();

    const esperas = await hastaElFinal(id, { adelantarElReloj: false });

    expect(esperas.reduce((total, espera) => total + espera)).toBeGreaterThan(
      24 * 60 * 60,
    );
    const { estado, mensaje } = await leer(id);
    expect(estado).toBe("error");
    expect(mensaje).toContain("no respondió en un día");
    expect(await bitacora(id)).toEqual([
      "estado: en_cola",
      "firma: firmado",
      "envio: recibido",
      "estado: enviado",
      "estado: error",
    ]);
  });

  it.each<[string, ResultadoDeConsulta, string]>([
    [
      "Hacienda rechaza las credenciales",
      { ok: false, motivo: "credenciales-rechazadas" },
      CREDENCIALES,
    ],
    [
      "Hacienda no lo pudo procesar",
      { ok: true, estado: "error" },
      "Hacienda tuvo un error",
    ],
  ])("si %s, pasa a error", async (_caso, consulta, texto) => {
    const id = await emitirPara();
    await procesar();
    unaVez(id, { consulta });

    expect(await hastaElFinal(id)).toEqual([5]);

    const { estado, mensaje } = await leer(id);
    expect(estado).toBe("error");
    expect(mensaje).toContain(texto);
  });

  // `aceptado` es final: sin el archivo no habría otra ocasión de guardarlo.
  it("un aceptado que viene sin su XML se vuelve a consultar", async () => {
    const id = await emitirPara();
    await procesar();
    unaVez(id, { consulta: { ok: true, estado: "aceptado" } });

    expect(await hastaElFinal(id)).toEqual([5, 10]);

    expect((await leer(id)).estado).toBe("aceptado");
    expect(await contenido(await archivoDe(id, "_respuesta"))).toContain(
      "Aceptado",
    );
  });
});

describe("una caída entre la firma y el envío", () => {
  it("otro procesador envía el mismo archivo y el comprobante llega a su estado final", async () => {
    const id = await emitirPara();
    // El primer procesador firma, guarda y se queda para siempre en el envío: está muerto.
    const enviar = vi.fn(() => new Promise<never>(() => {}));
    vi.mocked(abrirPasarela).mockResolvedValueOnce({
      enviar,
      consultar: async () => SIN_RESPUESTA,
    });
    void procesar();
    await vi.waitFor(() => expect(enviar).toHaveBeenCalled(), 10_000);

    const xml = await contenido(await archivoDe(id));
    expect((await leer(id)).estado).toBe("en_cola");
    expect(await recibidoPorHacienda(id)).toBeUndefined();

    // Pasan los dos minutos en que el trabajo quedó tomado.
    const trabajo = await pendiente(id);
    await cambiarTrabajo(String(trabajo?.id), { tomado_hasta: VENCIDO });
    await hastaElFinal(id);

    expect((await leer(id)).estado).toBe("aceptado");
    expect(await recibidoPorHacienda(id)).toBe(xml);
    expect(armarXml).toHaveBeenCalledOnce();
    expect(firmarComprobante).toHaveBeenCalledOnce();
  });
});

describe("reintentar un comprobante en error", () => {
  it("manda el mismo XML, con la misma clave", async () => {
    const id = await emitirPara();
    unaVez(id, { envio: { ok: false, motivo: "credenciales-rechazadas" } });
    await procesar();
    const antes = await leer(id);
    const xml = await contenido(await archivoDe(id));
    expect(antes.estado).toBe("error");

    expect(await reintentarComprobante(persona.emisorId, id)).toBe(true);
    expect(await leer(id)).toMatchObject({ estado: "en_cola", mensaje: null });
    await hastaElFinal(id);

    expect(await leer(id)).toMatchObject({
      estado: "aceptado",
      clave: antes.clave,
    });
    expect(await recibidoPorHacienda(id)).toBe(xml);
    expect(firmarComprobante).toHaveBeenCalledOnce();
  });

  it("no toca uno que no está en error, ni el de otro emisor", async () => {
    const id = await emitirPara();
    expect(await reintentarComprobante(persona.emisorId, id)).toBe(false);

    unaVez(id, { envio: { ok: false, motivo: "credenciales-rechazadas" } });
    await procesar();
    const otroEmisor = "00000000-0000-4000-8000-000000000000";

    expect(await reintentarComprobante(otroEmisor, id)).toBe(false);
    expect((await leer(id)).estado).toBe("error");
    expect(await pendiente(id)).toBeNull();
  });
});

describe("lo que falla antes de llegar a Hacienda", () => {
  // Nadie tiene que enterarse de que la base se cayó un momento.
  it("una falla de la app se reintenta sola y no cambia el comprobante", async () => {
    const id = await emitirPara();
    vi.mocked(abrirPasarela).mockRejectedValueOnce(
      new Error("La base no respondió."),
    );

    expect(await procesar()).toEqual({
      hechos: 0,
      reprogramados: 1,
      fallidos: 0,
    });
    expect((await leer(id)).estado).toBe("en_cola");
    expect(await pendiente(id)).toMatchObject({
      intentos: 1,
      ultimo_error: "La base no respondió.",
    });

    await hastaElFinal(id);
    expect((await leer(id)).estado).toBe("aceptado");
  });

  it("sin una llave cargada pasa a error, y nada llega a Hacienda", async () => {
    const sinLlave = await crearPersona();
    const [id] = await crearBorradores(sinLlave, 1);
    dato(await emitir(sinLlave, id));

    expect(await hastaElFinal(id)).toEqual([0]);

    const { estado, mensaje, clave } = await leer(id);
    expect({ estado, clave }).toEqual({ estado: "error", clave: null });
    expect(mensaje).toContain("Faltan las credenciales");
    expect(await bitacora(id)).toEqual(["estado: en_cola", "estado: error"]);
    const { error } = await servicio.auth.admin.deleteUser(sinLlave.usuarioId);
    expect(error).toBeNull();
  });

  it.each([
    [
      "la llave venció",
      {
        ok: false,
        motivo: "llave-invalida",
        detalle: "fuera-de-vigencia",
      },
      "La llave criptográfica venció",
    ],
    [
      "el XML no cumple el XSD",
      { ok: false, motivo: "xml-invalido", detalle: "Falta el nombre." },
      "Falta el nombre.",
    ],
  ] as const)("si %s, pasa a error", async (_caso, resultado, texto) => {
    const id = await emitirPara();
    vi.mocked(firmarComprobante).mockResolvedValueOnce(resultado);

    expect(await hastaElFinal(id)).toEqual([0]);

    const { estado, mensaje } = await leer(id);
    expect(estado).toBe("error");
    expect(mensaje).toContain(texto);
  });

  it("con el validador ocupado vuelve a la cola: el XML puede estar bien", async () => {
    const id = await emitirPara();
    vi.mocked(firmarComprobante).mockResolvedValueOnce({
      ok: false,
      motivo: "validador-ocupado",
    });

    await procesar();

    expect((await leer(id)).estado).toBe("en_cola");
    expect(await pendiente(id)).toMatchObject({ intentos: 1 });
  });
});

it("un trabajo de más no cambia un comprobante aceptado ni llama a Hacienda", async () => {
  const id = await emitirPara();
  await hastaElFinal(id);
  const antes = await bitacora(id);
  vi.mocked(abrirPasarela).mockClear();
  const { error } = await servicio.from("trabajos").insert([
    { tipo: "enviar", comprobante_id: id },
    { tipo: "consultar", comprobante_id: id },
  ]);
  expect(error).toBeNull();

  expect(await procesar()).toEqual({
    hechos: 2,
    reprogramados: 0,
    fallidos: 0,
  });

  expect((await leer(id)).estado).toBe("aceptado");
  expect(await bitacora(id)).toEqual(antes);
  expect(abrirPasarela).not.toHaveBeenCalled();
});

describe("la bitácora de las llamadas a Hacienda", () => {
  it("anota cada falla y cada cambio, con su detalle, y no lo que se repite", async () => {
    const id = await emitirPara();
    const respuestas: ResultadoDeConsulta[] = [
      { ok: true, estado: "procesando" },
      { ok: true, estado: "procesando" },
      { ...SIN_RESPUESTA, codigo: 503 },
      SIN_RESPUESTA,
      { ok: true, estado: "procesando" },
      { ok: true, estado: "rechazado", motivoDelRechazo: "Falta un dato." },
    ];
    const pasarela = conBitacora(
      {
        enviar: async () => ({ ok: true }),
        consultar: async () => respuestas.shift() ?? SIN_RESPUESTA,
      },
      servicio,
      id,
    );
    const consultas = respuestas.length;

    for (let hechas = 0; hechas < consultas; hechas += 1) {
      await pasarela.consultar("clave");
    }

    const eventos = dato(
      await servicio
        .from("eventos_comprobante")
        .select("tipo, resultado, detalle")
        .eq("comprobante_id", id)
        .eq("tipo", "consulta")
        .order("id"),
    );
    expect(
      eventos.map(({ resultado, detalle }) => [resultado, detalle]),
    ).toEqual([
      ["procesando", null],
      ["sin-respuesta", "Código HTTP 503"],
      ["sin-respuesta", null],
      ["procesando", null],
      ["rechazado", "Falta un dato."],
    ]);
  });
});
