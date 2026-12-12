// La pasarela contra el ambiente de pruebas de Hacienda, con el SDK (decisión 0002).
// Nunca usa el de producción: la versión 1 no emite comprobantes reales.

import {
  ApiError,
  AuthError,
  Environment,
  getEnvironmentConfig,
  getStatus,
  HttpClient,
  submitDocument,
  TokenManager,
} from "@dojocoding/hacienda-sdk";
import { z } from "zod";

import { motivoDelRechazo } from "./motivo-del-rechazo";
import type { PasarelaHacienda, ResultadoDeConexion } from "./pasarela";

export type CredencialesDeHacienda = { usuario: string; contrasena: string };

// Vale por separado para pedir el token y para la llamada que sigue. Las dos juntas
// caben de sobra en los dos minutos que la cola le da a un trabajo (decisión 0004).
const ESPERA_MAXIMA_MS = 10_000;

// La documentación de la API dice 201; el SDK y la decisión 0007, 202.
const CODIGOS_DE_RECIBIDO: readonly number[] = [201, 202];
const CODIGOS_DE_CREDENCIALES: readonly number[] = [401, 403];

// AuthError no trae el código HTTP: solo está en el texto, con el error de OAuth. Es el
// texto de la versión fijada del SDK: si una nueva lo cambia, las pruebas fallan.
const FALLA_DEL_TOKEN = /failed with status (\d{3})(?: — (\w+))?/;
const USUARIO_O_CONTRASENA_INVALIDOS = "invalid_grant";

// A una clave que no tiene, la API contesta 404 según su documentación. El ambiente de
// pruebas contesta 400 con esta causa (docs/referencias.md).
const CAUSA_NO_RECIBIDO = /no ha sido recibido/i;

const ESTADOS = [
  "recibido",
  "procesando",
  "aceptado",
  "rechazado",
  "error",
] as const;

/**
 * La dirección de la recepción de pruebas. El Anexo da una y el SDK usa otra, así que
 * se puede cambiar sin tocar el código. El Anexo la escribe con una barra al final.
 */
function urlDeRecepcion(): string {
  const url =
    process.env.HACIENDA_RECEPCION_URL ||
    getEnvironmentConfig(Environment.Sandbox).apiBaseUrl;
  return url.replace(/\/+$/, "");
}

const codigoDe = (error: unknown) =>
  error instanceof ApiError ? error.statusCode : undefined;

/**
 * El resultado de una falla que no es propia de una operación. Todo lo que no se
 * reconoce es `sin-respuesta`: si se lanzara, un envío que quizás llegó pasaría por uno
 * que no salió.
 */
function resultadoDeLaFalla(
  error: unknown,
): Exclude<ResultadoDeConexion, { ok: true }> {
  let codigo = codigoDe(error);
  let errorDeOauth: string | undefined;
  if (error instanceof AuthError) {
    const partes = FALLA_DEL_TOKEN.exec(error.message);
    codigo = partes ? Number(partes[1]) : undefined;
    errorDeOauth = partes?.[2];
  }
  if (codigo === undefined) {
    return { ok: false, motivo: "sin-respuesta" };
  }
  return CODIGOS_DE_CREDENCIALES.includes(codigo) ||
    errorDeOauth === USUARIO_O_CONTRASENA_INVALIDOS
    ? { ok: false, motivo: "credenciales-rechazadas" }
    : { ok: false, motivo: "sin-respuesta", codigo };
}

export function crearPasarelaSdk(
  credenciales: CredencialesDeHacienda,
): PasarelaHacienda {
  const envConfig = {
    ...getEnvironmentConfig(Environment.Sandbox),
    apiBaseUrl: urlDeRecepcion(),
  };

  async function pedirToken(): Promise<TokenManager> {
    const tokenManager = new TokenManager({
      envConfig,
      requestTimeoutMs: ESPERA_MAXIMA_MS,
    });
    await tokenManager.authenticate({
      username: credenciales.usuario,
      password: credenciales.contrasena,
    });
    return tokenManager;
  }

  /**
   * Un cliente con un token recién pedido. Así nunca se renueva uno vencido, que en el
   * SDK falla con un error que no dice si fueron las credenciales.
   */
  async function abrirCliente(alRecibirCausa: (causa: string) => void) {
    return new HttpClient({
      envConfig,
      tokenManager: await pedirToken(),
      requestTimeoutMs: ESPERA_MAXIMA_MS,
      // Los reintentos son de la cola, con sus esperas. El SDK repetiría las consultas.
      retryOptions: { maxRetries: 0 },
      // Hacienda explica un error 400 en este encabezado, y el SDK lo descarta.
      fetchFn: async (...argumentos) => {
        const respuesta = await fetch(...argumentos);
        const causa = respuesta.headers.get("x-error-cause");
        if (causa) {
          alRecibirCausa(causa);
        }
        return respuesta;
      },
    });
  }

  return {
    async enviar({ clave, fechaEmision, emisor, xml }) {
      let causa: string | undefined;
      try {
        const cliente = await abrirCliente((texto) => (causa = texto));
        // Va sin `receptor`: es opcional, y la API le admite 12 caracteres a un número
        // que en un cliente del exterior puede tener 20. El receptor está en el XML.
        const { status } = await submitDocument(cliente, {
          clave,
          fecha: fechaEmision,
          emisor: {
            tipoIdentificacion: emisor.tipo,
            numeroIdentificacion: emisor.numero,
          },
          comprobanteXml: Buffer.from(xml, "utf8").toString("base64"),
        });
        return CODIGOS_DE_RECIBIDO.includes(status)
          ? { ok: true }
          : { ok: false, motivo: "sin-respuesta", codigo: status };
      } catch (error) {
        const codigo = codigoDe(error);
        if (codigo === 400 || codigo === 409) {
          return {
            ok: false,
            motivo: "envio-rechazado",
            codigo,
            detalle: causa,
          };
        }
        return resultadoDeLaFalla(error);
      }
    },

    async consultar(clave) {
      let causa = "";
      try {
        const cliente = await abrirCliente((texto) => (causa = texto));
        const { raw, responseXml } = await getStatus(cliente, clave);
        // El SDK no comprueba la respuesta: puede ser de otra cosa que Hacienda.
        const respuesta = z
          .object({ clave: z.literal(clave), "ind-estado": z.enum(ESTADOS) })
          .safeParse(raw);
        if (!respuesta.success) {
          return { ok: false, motivo: "sin-respuesta" };
        }
        const estado = respuesta.data["ind-estado"];
        return {
          ok: true,
          estado,
          respuestaXml: responseXml,
          motivoDelRechazo:
            estado === "rechazado" && responseXml
              ? motivoDelRechazo(responseXml)
              : undefined,
        };
      } catch (error) {
        const codigo = codigoDe(error);
        if (
          codigo === 404 ||
          (codigo === 400 && CAUSA_NO_RECIBIDO.test(causa))
        ) {
          return { ok: false, motivo: "no-encontrado" };
        }
        return resultadoDeLaFalla(error);
      }
    },

    async probarConexion() {
      try {
        await pedirToken();
        return { ok: true };
      } catch (error) {
        return resultadoDeLaFalla(error);
      }
    },
  };
}
