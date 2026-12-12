import path from "node:path";

import {
  Document,
  Font,
  Page,
  renderToBuffer,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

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

const FUENTE = "Public Sans";

// Con Helvetica, la fuente por defecto, «₡» sale como «¡» y sin ningún error. Por eso va
// la de la app. La ruta se arma con process.cwd() y textos fijos para que el build vea el
// archivo y lo incluya entre los de la función.
Font.register({
  family: FUENTE,
  src: path.join(
    process.cwd(),
    "src/servidor/pdf/fuentes/PublicSans-Regular.ttf",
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
        <Text style={estilos.titulo}>Factura electrónica de exportación</Text>
        <Text>Clave: {comprobante.clave}</Text>
        <Text>Fecha de emisión: {comprobante.fecha}</Text>

        <View style={estilos.partes}>
          <DatosDe titulo="Emisor" parte={comprobante.emisor} />
          <DatosDe titulo="Cliente" parte={comprobante.cliente} />
        </View>

        <View style={[estilos.fila, estilos.encabezado]}>
          <Text style={estilos.detalle}>Detalle</Text>
          <Text style={estilos.cifra}>Cantidad</Text>
          <Text style={estilos.cifra}>Precio (USD)</Text>
          <Text style={estilos.cifra}>Total (USD)</Text>
        </View>
        {comprobante.lineas.map((linea, indice) => (
          <View key={indice} style={estilos.fila}>
            <Text style={estilos.detalle}>{linea.detalle}</Text>
            <Text style={estilos.cifra}>{linea.cantidad}</Text>
            <Text style={estilos.cifra}>{linea.precio}</Text>
            <Text style={estilos.cifra}>{linea.total}</Text>
          </View>
        ))}

        <View style={estilos.totales}>
          <Text>Total: {comprobante.total}</Text>
          <Text>Tipo de cambio: {comprobante.tipoDeCambio}</Text>
          <Text>Total en colones: {comprobante.totalEnColones}</Text>
        </View>
      </Page>
    </Document>
  );
}

function DatosDe({ titulo, parte }: { titulo: string; parte: Parte }) {
  return (
    <View style={estilos.parte}>
      <Text>{titulo}</Text>
      <Text>{parte.nombre}</Text>
      <Text>Identificación: {parte.identificacion}</Text>
    </View>
  );
}

// Medidas en puntos. Los colores son los de src/app/globals.css: un PDF no lee las
// propiedades de CSS.
const COLOR_DEL_TEXTO = "#16181d";
const COLOR_DE_LA_LINEA = "#d0d1d2";

const estilos = StyleSheet.create({
  pagina: {
    padding: 48,
    fontFamily: FUENTE,
    fontSize: 10,
    lineHeight: 1.5,
    color: COLOR_DEL_TEXTO,
  },
  titulo: { fontSize: 18, marginBottom: 12 },
  partes: { flexDirection: "row", marginVertical: 24 },
  parte: { flex: 1 },
  fila: {
    flexDirection: "row",
    paddingVertical: 6,
    borderBottom: `1 solid ${COLOR_DE_LA_LINEA}`,
  },
  encabezado: { borderBottomColor: COLOR_DEL_TEXTO },
  detalle: { flex: 3 },
  cifra: { flex: 1, textAlign: "right" },
  totales: { marginTop: 16, alignItems: "flex-end" },
});
