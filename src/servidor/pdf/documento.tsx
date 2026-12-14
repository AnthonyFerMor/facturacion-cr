import path from "node:path";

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
  clave: string;
  fecha: string;
  emisor: Parte;
  cliente: Parte;
  lineas: Linea[];
  total: string;
  tipoDeCambio: string;
  totalEnColones: string;
};

type Parte = { nombre: string; identificacion: string };
type Linea = {
  detalle: string;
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

// La librería corta con guion las palabras que no caben, con reglas del inglés. Acá pasan
// enteras a la línea siguiente.
Font.registerHyphenationCallback((palabra) => [palabra]);

/** Arma el PDF del comprobante en memoria. */
export function generarPdf(comprobante: ComprobanteParaPdf): Promise<Buffer> {
  return renderToBuffer(<Comprobante {...comprobante} />);
}

function Comprobante(comprobante: ComprobanteParaPdf) {
  return (
    <Document title={`Comprobante ${comprobante.clave}`} language="es-CR">
      <Page size="LETTER" style={estilos.pagina}>
        <View style={estilos.cabeza}>
          <View style={estilos.emisor}>
            <Text style={estilos.tipo}>Factura electrónica de exportación</Text>
            <Text style={estilos.nombreDelEmisor}>
              {comprobante.emisor.nombre}
            </Text>
            <Text style={estilos.dato}>
              Identificación: {comprobante.emisor.identificacion}
            </Text>
          </View>
          <Timbre semilla={comprobante.emisor.identificacion} />
        </View>

        <View style={estilos.partes}>
          <View style={estilos.cliente}>
            <Text style={estilos.dato}>Cliente</Text>
            <Text style={estilos.nombre}>{comprobante.cliente.nombre}</Text>
            <Text style={estilos.dato}>
              Identificación: {comprobante.cliente.identificacion}
            </Text>
          </View>
          <View style={estilos.fecha}>
            <Text style={estilos.dato}>Fecha de emisión</Text>
            <Text style={estilos.nombre}>{comprobante.fecha}</Text>
          </View>
        </View>

        <View style={[estilos.fila, estilos.encabezado]}>
          <Text style={estilos.detalle}>Detalle</Text>
          <Text style={estilos.cifra}>Cantidad</Text>
          <Text style={estilos.cifra}>Precio (USD)</Text>
          <Text style={estilos.cifra}>Total (USD)</Text>
        </View>
        {comprobante.lineas.map((linea, indice) => (
          <View key={indice} style={estilos.fila} wrap={false}>
            <Text style={estilos.detalle}>{linea.detalle}</Text>
            <Text style={estilos.cifra}>{linea.cantidad}</Text>
            <Text style={estilos.cifra}>{linea.precio}</Text>
            <Text style={[estilos.cifra, estilos.fuerte]}>{linea.total}</Text>
          </View>
        ))}

        <View style={estilos.totales} wrap={false}>
          <Text style={estilos.total}>Total: {comprobante.total}</Text>
          <Text style={estilos.dato}>
            Tipo de cambio: {comprobante.tipoDeCambio}
          </Text>
          <Text style={estilos.dato}>
            Total en colones: {comprobante.totalEnColones}
          </Text>
        </View>

        <Clave clave={comprobante.clave} />
      </Page>
    </Document>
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
    <View style={estilos.clave} wrap={false}>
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
  cabeza: { flexDirection: "row", justifyContent: "space-between", gap: 24 },
  emisor: { flex: 1 },
  tipo: { fontSize: 11, color: COLOR.textoSuave, marginBottom: 8 },
  nombreDelEmisor: {
    fontFamily: FUENTE_DE_TITULO,
    fontSize: 24,
    lineHeight: 1.2,
    marginBottom: 4,
  },
  timbre: { width: 84, height: 84 },
  dato: { color: COLOR.textoSuave },
  nombre: { fontSize: 12, fontWeight: MEDIA },
  partes: { flexDirection: "row", marginTop: 32, marginBottom: 32 },
  cliente: { flex: 2 },
  fecha: { flex: 1, alignItems: "flex-end" },
  fila: {
    flexDirection: "row",
    paddingVertical: 8,
    borderBottom: `1 solid ${COLOR.linea}`,
  },
  encabezado: {
    paddingVertical: 4,
    borderBottomColor: COLOR.texto,
    color: COLOR.textoSuave,
  },
  detalle: { flex: 3, paddingRight: 12 },
  cifra: { flex: 1, textAlign: "right" },
  fuerte: { fontWeight: MEDIA },
  totales: { marginTop: 20, alignItems: "flex-end" },
  total: {
    fontFamily: FUENTE_DE_TITULO,
    fontSize: 20,
    lineHeight: 1.3,
    marginBottom: 4,
  },
  clave: {
    marginTop: "auto",
    paddingTop: 12,
    borderTop: `1 solid ${COLOR.linea}`,
    fontSize: 9,
  },
  partesDeLaClave: { flexDirection: "row", gap: 14, marginTop: 8 },
  nota: { fontSize: 8, color: COLOR.textoSuave },
});
