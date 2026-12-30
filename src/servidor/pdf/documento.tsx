import path from "node:path";

import type { ReactNode } from "react";

import {
  Document,
  Font,
  G,
  Page,
  Path,
  Rect,
  renderToBuffer,
  StyleSheet,
  Svg,
  Text,
  View,
} from "@react-pdf/renderer";

import { LADO, roseta } from "@/componentes/roseta";
import { partirClave } from "@/dominio/clave";

// Todo llega como texto, ya calculado y con su formato. Así el PDF no puede redondear
// un monto ni mostrar uno distinto del que tiene el comprobante.
export type ComprobanteParaPdf = {
  /** Un comprobante del modo simulado lleva la marca en todas las páginas. */
  simulado: boolean;
  /** El título, como «Factura electrónica de exportación». */
  tipoDeDocumento: string;
  clave: string;
  consecutivo: string;
  fecha: string;
  emisor: Parte & { codigoPostal: string; actividad: string };
  cliente: Parte;
  condicionDeVenta: string;
  medioDePago: string;
  moneda: string;
  tipoDeCambio: string;
  tarifa: string;
  lineas: Linea[];
  serviciosExentos: string;
  venta: string;
  ventaNeta: string;
  impuesto: string;
  total: string;
};

type Parte = {
  nombre: string;
  tipoDeIdentificacion: string;
  identificacion: string;
  correo: string;
  /** Un cliente puede no tenerla. */
  direccion: string | null;
};
type Linea = {
  cabys: string;
  detalle: string;
  unidad: string;
  cantidad: string;
  precio: string;
  total: string;
};

const FUENTE = "Archivo";
const FUENTE_DE_TITULO = "Archivo ancha";
const MEDIA = 500;

// Con Helvetica, la fuente por defecto, «₡» sale como «¡» y sin ningún error. Por eso va
// la de la app. Las rutas se arman con process.cwd() y textos fijos para que el build vea
// los archivos y los incluya entre los de la función.
Font.register({
  family: FUENTE,
  fonts: [
    {
      src: path.join(
        process.cwd(),
        "src/servidor/pdf/fuentes/Archivo-Regular.ttf",
      ),
    },
    {
      src: path.join(
        process.cwd(),
        "src/servidor/pdf/fuentes/Archivo-Medium.ttf",
      ),
      fontWeight: MEDIA,
    },
  ],
});
Font.register({
  family: FUENTE_DE_TITULO,
  src: path.join(
    process.cwd(),
    "src/servidor/pdf/fuentes/Archivo-SemiBoldSemiExpandida.ttf",
  ),
});

// Entran en cualquier columna: un monto, como mucho, tiene 19 caracteres.
const LARGO_SIN_CORTAR = 20;

// La librería corta con guion las palabras que no caben, con reglas del inglés. Acá pasan
// enteras a la línea siguiente. Las muy largas, como un correo o una dirección web, se
// cortan donde haga falta y sin guion: enteras se salen de su columna y tapan los montos.
// Las enteras también van con `hyphen: null`: si no, con dos espacios detrás ganan un guion.
Font.registerHyphenationCallback((palabra) =>
  (palabra.length <= LARGO_SIN_CORTAR ? [palabra] : Array.from(palabra)).map(
    (parte) => ({ string: parte, hyphen: null }),
  ),
);

export type ResultadoDelPdf =
  | { ok: true; pdf: Buffer }
  /** La fuente no tiene esas letras o tildes. Repetirlo da lo mismo. */
  | { ok: false; motivo: "faltan-letras"; letras: string[] };

/**
 * Arma el PDF del comprobante en memoria. Si a la fuente le falta una letra no lo dibuja: la
 * librería no avisa y escribe otra. «Ромашка ООО» sale «><0H:0».
 */
export async function generarPdf(
  comprobante: ComprobanteParaPdf,
): Promise<ResultadoDelPdf> {
  const letras = await letrasQueFaltan(comprobante);
  if (letras.length > 0) {
    return { ok: false, motivo: "faltan-letras", letras };
  }
  const pdf = await renderToBuffer(<Comprobante {...comprobante} />);
  return { ok: true, pdf };
}

/**
 * Las letras del comprobante que le faltan a alguno de los archivos de la fuente, y las tildes
 * que la fuente no tiene unidas a su letra: la librería las corre sobre la letra siguiente.
 */
async function letrasQueFaltan(
  comprobante: ComprobanteParaPdf,
): Promise<string[]> {
  const archivos = [FUENTE, FUENTE_DE_TITULO].flatMap(
    (familia) => Font.getRegisteredFonts()[familia].sources,
  );
  await Promise.all(archivos.map((archivo) => archivo.load()));

  const texto = textoDe(comprobante);
  // NFC une la letra y su tilde en un solo código. La tilde que no puede unir queda suelta.
  const unido = texto.normalize("NFC");
  const tildesSueltas = new Set(unido.match(/\p{M}/gu));
  const letras = new Set(texto + unido);
  // La librería no lo dibuja: baja de renglón.
  letras.delete("\n");
  return [...letras].filter((letra) => {
    const codigo = letra.codePointAt(0) as number;
    return (
      tildesSueltas.has(letra) ||
      archivos.some(({ data }) => !data?.hasGlyphForCodePoint(codigo))
    );
  });
}

/**
 * Los textos de un dato y de todo lo que lleva adentro, uno por renglón: así no se une el final
 * de uno con el principio del que sigue.
 */
function textoDe(dato: unknown): string {
  return typeof dato === "string"
    ? dato
    : Object.values(dato ?? {})
        .map(textoDe)
        .join("\n");
}

function Comprobante(comprobante: ComprobanteParaPdf) {
  const { emisor, cliente, moneda } = comprobante;
  return (
    <Document title={`Comprobante ${comprobante.clave}`} language="es-CR">
      <Page size="LETTER" style={estilos.pagina}>
        {comprobante.simulado ? <MarcaDeSimulado /> : null}

        {/* La nota 1 del Anexo pide juntos el tipo de documento, la clave y el consecutivo. */}
        <View style={estilos.cabeza}>
          <View style={estilos.numeros}>
            <Text style={estilos.tipo}>{comprobante.tipoDeDocumento}</Text>
            <Text style={estilos.fuerte}>
              Consecutivo: {comprobante.consecutivo}
            </Text>
            <Clave clave={comprobante.clave} />
          </View>
          <Timbre semilla={emisor.identificacion} />
        </View>

        <View style={estilos.partes}>
          <Persona titulo="Emisor" parte={emisor}>
            <Text style={estilos.dato}>
              Código postal: {emisor.codigoPostal}
            </Text>
            <Text style={estilos.dato}>
              Actividad económica: {emisor.actividad}
            </Text>
          </Persona>
          <Persona titulo="Cliente" parte={cliente} />
        </View>

        <View style={estilos.condiciones}>
          <Condicion nombre="Fecha de emisión" valor={comprobante.fecha} />
          <Condicion
            nombre="Condición de venta"
            valor={comprobante.condicionDeVenta}
          />
          <Condicion nombre="Medio de pago" valor={comprobante.medioDePago} />
          <Condicion nombre="Moneda" valor={moneda} />
          <Condicion nombre="Tipo de cambio" valor={comprobante.tipoDeCambio} />
        </View>

        <View style={[estilos.fila, estilos.encabezado]}>
          <Text style={estilos.detalle}>Detalle</Text>
          <Text style={estilos.unidad}>Unidad</Text>
          <Text style={estilos.cantidad}>Cantidad</Text>
          <Text style={estilos.monto}>Precio ({moneda})</Text>
          <Text style={estilos.monto}>Total ({moneda})</Text>
        </View>
        {comprobante.lineas.map((linea, indice) => (
          <View key={indice} style={estilos.fila} wrap={false}>
            <View style={estilos.detalle}>
              <Text>{linea.detalle}</Text>
              <Text style={estilos.nota}>CAByS {linea.cabys}</Text>
            </View>
            <Text style={estilos.unidad}>{linea.unidad}</Text>
            <Text style={estilos.cantidad}>{linea.cantidad}</Text>
            <Text style={estilos.monto}>{linea.precio}</Text>
            <Text style={[estilos.monto, estilos.fuerte]}>{linea.total}</Text>
          </View>
        ))}

        <View style={estilos.totales} wrap={false}>
          <Renglon
            nombre="Servicios exentos"
            monto={comprobante.serviciosExentos}
          />
          <Renglon nombre="Total de la venta" monto={comprobante.venta} />
          <Renglon nombre="Venta neta" monto={comprobante.ventaNeta} />
          <Renglon
            nombre={`IVA (${comprobante.tarifa})`}
            monto={comprobante.impuesto}
          />
          <Text style={estilos.total}>Total: {comprobante.total}</Text>
        </View>
      </Page>
    </Document>
  );
}

function MarcaDeSimulado() {
  return (
    <View style={estilos.simulado} fixed>
      <Text style={estilos.simuladoTitulo}>Simulado</Text>
      <Text>No se envió a Hacienda y no tiene validez fiscal.</Text>
    </View>
  );
}

function Persona({
  titulo,
  parte,
  children,
}: {
  titulo: string;
  parte: Parte;
  children?: ReactNode;
}) {
  return (
    <View style={estilos.parte}>
      <Text style={estilos.dato}>{titulo}</Text>
      <Text style={estilos.nombre}>{parte.nombre}</Text>
      <Text style={estilos.dato}>
        {parte.tipoDeIdentificacion}: {parte.identificacion}
      </Text>
      <Text style={estilos.dato}>{parte.correo}</Text>
      {parte.direccion ? (
        <Text style={estilos.dato}>{parte.direccion}</Text>
      ) : null}
      {children}
    </View>
  );
}

function Condicion({ nombre, valor }: { nombre: string; valor: string }) {
  return (
    <View>
      <Text style={estilos.nota}>{nombre}</Text>
      <Text>{valor}</Text>
    </View>
  );
}

function Renglon({ nombre, monto }: { nombre: string; monto: string }) {
  return (
    <View style={estilos.renglon}>
      <Text style={estilos.dato}>{nombre}</Text>
      <Text>{monto}</Text>
    </View>
  );
}

/** El sello del emisor, el mismo de la app (src/componentes/roseta.ts), sobre verde. */
function Timbre({ semilla }: { semilla: string }) {
  const TINTAS = [COLOR.timbre, COLOR.timbre2, COLOR.timbre];
  return (
    <Svg viewBox={`0 0 ${LADO} ${LADO}`} style={estilos.timbre}>
      <Rect width={LADO} height={LADO} rx={40} fill={COLOR.fondoDelTimbre} />
      <G transform="translate(80 80) scale(0.84)">
        {roseta(semilla, "medio").map(({ trazo, giros }, banda) =>
          giros.map((giro) => (
            <Path
              key={`${banda}-${giro}`}
              d={trazo}
              fill="none"
              stroke={TINTAS[banda]}
              strokeWidth={7}
              transform={`rotate(${giro} ${LADO / 2} ${LADO / 2})`}
            />
          )),
        )}
      </G>
    </Svg>
  );
}

/** La clave entera, para copiarla, y debajo sus seis partes con el nombre de cada una. */
function Clave({ clave }: { clave: string }) {
  const resultado = partirClave(clave);
  return (
    <View style={estilos.clave}>
      <Text style={estilos.fuerte}>Clave: {clave}</Text>
      {resultado.ok ? (
        <View style={estilos.partesDeLaClave}>
          {NOMBRES_DE_LAS_PARTES.map(([parte, nombre]) => (
            <View key={parte}>
              <Text>{resultado.partes[parte]}</Text>
              <Text style={estilos.nota}>{nombre}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const NOMBRES_DE_LAS_PARTES = [
  ["pais", "país"],
  ["fecha", "fecha"],
  ["emisor", "emisor"],
  ["consecutivo", "consecutivo"],
  ["situacion", "situación"],
  ["codigoDeSeguridad", "código de seguridad"],
] as const;

// Los colores son los de src/app/globals.css: un PDF no lee las propiedades de CSS. La
// línea es --linea ya mezclada con el blanco.
const COLOR = {
  texto: "#13201a",
  textoSuave: "#5a6861",
  linea: "#dde0df",
  fondoDelTimbre: "#0b3a2b",
  timbre: "#4fa583",
  timbre2: "#f0875c",
};

// Medidas en puntos.
const estilos = StyleSheet.create({
  pagina: {
    padding: 48,
    fontFamily: FUENTE,
    fontSize: 10,
    lineHeight: 1.5,
    color: COLOR.texto,
  },
  simulado: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 24,
    paddingVertical: 8,
    paddingHorizontal: 12,
    border: `1 solid ${COLOR.texto}`,
  },
  simuladoTitulo: {
    fontFamily: FUENTE_DE_TITULO,
    fontSize: 16,
    lineHeight: 1.2,
  },
  cabeza: { flexDirection: "row", justifyContent: "space-between", gap: 24 },
  numeros: { flex: 1 },
  tipo: {
    fontFamily: FUENTE_DE_TITULO,
    fontSize: 18,
    lineHeight: 1.2,
    marginBottom: 8,
  },
  timbre: { width: 84, height: 84 },
  dato: { color: COLOR.textoSuave },
  nombre: { fontSize: 12, fontWeight: MEDIA },
  partes: { flexDirection: "row", gap: 24, marginTop: 24 },
  parte: { flex: 1 },
  condiciones: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    marginVertical: 24,
    paddingVertical: 8,
    borderTop: `1 solid ${COLOR.linea}`,
    borderBottom: `1 solid ${COLOR.linea}`,
  },
  fila: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 8,
    borderBottom: `1 solid ${COLOR.linea}`,
  },
  encabezado: {
    paddingVertical: 4,
    borderBottomColor: COLOR.texto,
    color: COLOR.textoSuave,
  },
  detalle: { flex: 1 },
  unidad: { width: 72 },
  cantidad: { width: 76, textAlign: "right" },
  monto: { width: 98, textAlign: "right" },
  fuerte: { fontWeight: MEDIA },
  totales: { marginTop: 20, alignItems: "flex-end" },
  renglon: {
    width: 240,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  total: {
    fontFamily: FUENTE_DE_TITULO,
    fontSize: 20,
    lineHeight: 1.3,
    marginTop: 8,
  },
  clave: { fontSize: 9 },
  partesDeLaClave: { flexDirection: "row", gap: 14, marginTop: 4 },
  nota: { fontSize: 8, color: COLOR.textoSuave },
});
