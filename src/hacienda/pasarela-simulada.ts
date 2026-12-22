// La pasarela del modo simulado (decisión 0002): imita a Hacienda sin salir de la app.
// Revisa el XML y la firma, recuerda lo que recibió y responde según el reloj. Que acepte
// un comprobante no prueba que Hacienda lo acepte.

import {
  validateDocumentXml,
  verifySignedDocumentXml,
} from "@dojocoding/hacienda-sdk";

import { motivoDelRechazo } from "./motivo-del-rechazo";
import type {
  ComprobanteFirmado,
  EstadoEnHacienda,
  PasarelaHacienda,
  ResultadoDeEnvio,
} from "./pasarela";

/** Un comprobante que el simulador recibió. */
export type Recepcion = { clave: string; xml: string; recibidoEn: Date };

/**
 * Dónde queda lo recibido. Enviar y consultar son trabajos distintos, que pueden correr
 * en procesos distintos: la memoria de uno no le sirve al otro.
 */
export interface RecepcionesSimuladas {
  /** Devuelve `false`, sin cambiar nada, si esa clave ya estaba. */
  guardar(recepcion: Recepcion): Promise<boolean>;
  buscar(clave: string): Promise<Recepcion | null>;
}

/**
 * Los casos fijos. Se eligen con la identificación del cliente de la factura, en
 * mayúsculas o en minúsculas; con cualquier otro cliente, el comprobante se acepta.
 */
export const CLIENTES_DEL_SIMULADOR = {
  /** Hacienda lo recibe y lo rechaza, con un motivo. */
  rechazo: "SIMULARRECHAZO",
  /** Queda en proceso varios minutos y después se acepta. */
  demora: "SIMULARDEMORA",
  /** El envío no responde y el comprobante no llega. */
  sinRespuesta: "SIMULARSINRESPUESTA",
  /** El envío no responde, pero el comprobante sí llega. */
  corte: "SIMULARCORTE",
  /** Hacienda contesta un error 500 y el comprobante no llega. */
  errorDelServidor: "SIMULARERRORSERVIDOR",
  /** Hacienda no acepta el usuario y la contraseña. */
  credenciales: "SIMULARCREDENCIALES",
} as const;

// Cuánto pasa desde que se recibe hasta cada estado. La primera consulta sale a los
// cinco segundos (decisión 0007) y encuentra el comprobante en proceso.
const PROCESANDO_DESDE_MS = 3_000;
const RESPUESTA_DESDE_MS = 8_000;
const RESPUESTA_CON_DEMORA_DESDE_MS = 5 * 60_000;

// El SDK valida cuatro XML a la vez por proceso. El quinto vuelve inválido con este
// texto aunque esté bien (decisión 0015).
const VALIDADOR_OCUPADO = /XML validation is busy/;

const ESPACIO_DE_LA_RESPUESTA =
  "https://cdn.comprobanteselectronicos.go.cr/xml-schemas/v4.4/mensajeHacienda";

/**
 * El contenido de una etiqueta, con los escapes del XML como vienen. Alcanza para lo que
 * escribe el SDK, que no usa prefijos ni CDATA.
 */
function leer(xml: string, etiqueta: string): string {
  const partes = new RegExp(`<${etiqueta}>([^]*?)</${etiqueta}>`).exec(xml);
  return partes?.[1] ?? "";
}

const clienteDe = (xml: string) =>
  leer(leer(xml, "Receptor"), "Numero").toUpperCase();

const rechazado = (detalle: string): ResultadoDeEnvio => ({
  ok: false,
  motivo: "envio-rechazado",
  codigo: 400,
  detalle,
});

const sinRespuesta = (codigo?: number): ResultadoDeEnvio => ({
  ok: false,
  motivo: "sin-respuesta",
  codigo,
});

/**
 * Comprueba la firma con el certificado que viene en el XML. Dice que nadie cambió el
 * comprobante después de firmarlo, no de quién es la llave: las del modo simulado son de
 * prueba y no las emite ninguna autoridad.
 */
async function firmaCorrecta(xml: string, instante: Date): Promise<boolean> {
  const certificado = /<(?:\w+:)?X509Certificate>([^<]+)</.exec(xml)?.[1];
  if (!certificado) {
    return false;
  }
  const { valid } = await verifySignedDocumentXml(xml, {
    trustedSignerCertificates: [
      `-----BEGIN CERTIFICATE-----\n${certificado.trim()}\n-----END CERTIFICATE-----`,
    ],
    now: instante,
  });
  return valid;
}

/** Por qué no se recibe un comprobante, o `null` si está bien armado y firmado. */
async function revisar(
  { clave, xml }: ComprobanteFirmado,
  instante: Date,
): Promise<ResultadoDeEnvio | null> {
  const { valid, issues } = await validateDocumentXml(xml, {
    requireSignature: true,
  });
  if (!valid) {
    const detalle = issues.join(" ");
    return VALIDADOR_OCUPADO.test(detalle)
      ? sinRespuesta(503)
      : rechazado(`El XML no cumple el XSD. ${detalle}`);
  }
  if (leer(xml, "Clave") !== clave) {
    return rechazado("La clave del envío no es la del XML.");
  }
  if (!(await firmaCorrecta(xml, instante))) {
    return rechazado("La firma del XML no es válida.");
  }
  return null;
}

function estadoDe({ xml, recibidoEn }: Recepcion): EstadoEnHacienda {
  const cliente = clienteDe(xml);
  const transcurrido = Date.now() - recibidoEn.getTime();
  const respuestaDesde =
    cliente === CLIENTES_DEL_SIMULADOR.demora
      ? RESPUESTA_CON_DEMORA_DESDE_MS
      : RESPUESTA_DESDE_MS;
  if (transcurrido < PROCESANDO_DESDE_MS) {
    return "recibido";
  }
  if (transcurrido < respuestaDesde) {
    return "procesando";
  }
  return cliente === CLIENTES_DEL_SIMULADOR.rechazo ? "rechazado" : "aceptado";
}

const MENSAJES = {
  aceptado: {
    codigo: "1",
    estado: "Aceptado",
    detalle: "Aceptado por el simulador. Sin validez tributaria.",
  },
  rechazado: {
    codigo: "3",
    estado: "Rechazado",
    detalle: `Rechazo de prueba: el simulador rechaza toda factura al cliente ${CLIENTES_DEL_SIMULADOR.rechazo}.`,
  },
};

/**
 * La respuesta, con la estructura del XSD de Hacienda y los datos del comprobante. Va sin
 * firma: la verdadera la firma Hacienda.
 */
function armarRespuesta(
  { clave, xml }: Recepcion,
  estado: keyof typeof MENSAJES,
): string {
  const emisor = leer(xml, "Emisor");
  const receptor = leer(xml, "Receptor");
  const mensaje = MENSAJES[estado];
  return `<?xml version="1.0" encoding="UTF-8"?>
<MensajeHacienda xmlns="${ESPACIO_DE_LA_RESPUESTA}">
  <Clave>${clave}</Clave>
  <NombreEmisor>${leer(emisor, "Nombre")}</NombreEmisor>
  <TipoIdentificacionEmisor>${leer(emisor, "Tipo")}</TipoIdentificacionEmisor>
  <NumeroCedulaEmisor>${leer(emisor, "Numero")}</NumeroCedulaEmisor>
  <NombreReceptor>${leer(receptor, "Nombre")}</NombreReceptor>
  <TipoIdentificacionReceptor>${leer(receptor, "Tipo")}</TipoIdentificacionReceptor>
  <NumeroCedulaReceptor>${leer(receptor, "Numero")}</NumeroCedulaReceptor>
  <Mensaje>${mensaje.codigo}</Mensaje>
  <EstadoMensaje>${mensaje.estado}</EstadoMensaje>
  <DetalleMensaje>${mensaje.detalle}</DetalleMensaje>
  <MontoTotalImpuesto>${leer(xml, "TotalImpuesto")}</MontoTotalImpuesto>
  <TotalFactura>${leer(xml, "TotalComprobante")}</TotalFactura>
</MensajeHacienda>
`;
}

/**
 * Crea la pasarela del modo simulado. Si `recepciones` falla, el error se lanza: es una
 * falla de la app, no de Hacienda, y la cola repite el trabajo.
 */
export function crearPasarelaSimulada(
  recepciones: RecepcionesSimuladas,
): PasarelaHacienda {
  return {
    async enviar(comprobante) {
      const { clave, xml } = comprobante;
      const recibidoEn = new Date();
      const error = await revisar(comprobante, recibidoEn);
      if (error) {
        return error;
      }

      const cliente = clienteDe(xml);
      if (cliente === CLIENTES_DEL_SIMULADOR.credenciales) {
        return { ok: false, motivo: "credenciales-rechazadas" };
      }
      if (cliente === CLIENTES_DEL_SIMULADOR.errorDelServidor) {
        return sinRespuesta(500);
      }
      if (cliente === CLIENTES_DEL_SIMULADOR.sinRespuesta) {
        return sinRespuesta();
      }

      const esNuevo = await recepciones.guardar({ clave, xml, recibidoEn });
      if (!esNuevo) {
        return rechazado(
          `El comprobante con la Clave [${clave}] ya fue recibido.`,
        );
      }
      return cliente === CLIENTES_DEL_SIMULADOR.corte
        ? sinRespuesta()
        : { ok: true };
    },

    async consultar(clave) {
      const recepcion = await recepciones.buscar(clave);
      if (!recepcion) {
        return { ok: false, motivo: "no-encontrado" };
      }
      const estado = estadoDe(recepcion);
      if (estado !== "aceptado" && estado !== "rechazado") {
        return { ok: true, estado };
      }
      const respuestaXml = armarRespuesta(recepcion, estado);
      return {
        ok: true,
        estado,
        respuestaXml,
        motivoDelRechazo:
          estado === "rechazado" ? motivoDelRechazo(respuestaXml) : undefined,
      };
    },

    async probarConexion() {
      return { ok: true };
    },
  };
}
