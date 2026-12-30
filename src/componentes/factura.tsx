import type { ReactNode } from "react";

import estilos from "./factura.module.css";
import { type Parte, NumeroPartido } from "./numero-partido";
import { Sello } from "./sello";

export type LineaDeFactura = {
  detalle: string;
  cantidad?: string;
  total?: string;
};

/**
 * El papel de una factura de exportación, con lo que ya se sabe de ella. Lo que falta
 * queda como un renglón en blanco. No calcula ni da formato: muestra el texto que recibe.
 */
export function Factura({
  emisor,
  numero,
  cliente,
  lineas,
  totales,
}: {
  emisor?: { nombre: string; datos: string[]; identificacion: string };
  numero?: Parte[];
  cliente?: { nombre: string; datos: string[] };
  lineas?: LineaDeFactura[];
  totales?: { total: string; detalle?: ReactNode };
}) {
  return (
    <div className={estilos.papel}>
      <div className={estilos.cabeza}>
        <div className={estilos.emisor}>
          <p className={estilos.tipo}>Factura electrónica de exportación</p>
          {emisor ? (
            <Persona nombre={emisor.nombre} datos={emisor.datos} principal />
          ) : (
            <EnBlanco renglones={["largo", "medio"]} />
          )}
        </div>
        <div className={estilos.timbre}>
          <Sello semilla={emisor?.identificacion ?? ""} detalle="medio" />
        </div>
      </div>

      {numero ? (
        <NumeroPartido titulo="Número de la factura" partes={numero} />
      ) : null}

      <Bloque titulo="Cliente">
        {cliente ? (
          <Persona nombre={cliente.nombre} datos={cliente.datos} />
        ) : (
          <EnBlanco renglones={["medio", "corto"]} />
        )}
      </Bloque>

      <div className={estilos.lineas}>
        <div className={estilos.encabezado}>
          <span>Detalle</span>
          <span>Total</span>
        </div>
        {lineas ? (
          lineas.map((linea, indice) => (
            <div key={indice} className={estilos.linea}>
              <span className={estilos.detalle}>
                {linea.detalle}
                {linea.cantidad ? (
                  <span className={estilos.cantidad}>{linea.cantidad}</span>
                ) : null}
              </span>
              <span className={estilos.cifra}>{linea.total}</span>
            </div>
          ))
        ) : (
          <div className={estilos.linea}>
            <EnBlanco renglones={["largo"]} />
            <EnBlanco renglones={["cifra"]} />
          </div>
        )}
      </div>

      {totales ? (
        <div className={estilos.totales}>
          <p className={estilos.total}>{totales.total}</p>
          {totales.detalle ? (
            <p className={estilos.dato}>{totales.detalle}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className={estilos.bloque}>
      <p className={estilos.dato}>{titulo}</p>
      {children}
    </div>
  );
}

function Persona({
  nombre,
  datos,
  principal = false,
}: {
  nombre: string;
  datos: string[];
  /** El nombre de quien emite va más grande. */
  principal?: boolean;
}) {
  return (
    <div className={estilos.persona}>
      <p className={principal ? estilos.nombreGrande : estilos.nombre}>
        {nombre}
      </p>
      {datos.map((dato) => (
        <p key={dato} className={estilos.dato}>
          {dato}
        </p>
      ))}
    </div>
  );
}

/** Los renglones que faltan llenar. */
function EnBlanco({
  renglones,
}: {
  renglones: ("largo" | "medio" | "corto" | "cifra")[];
}) {
  return (
    <div className={estilos.enBlanco} aria-hidden="true">
      {renglones.map((largo) => (
        <span key={largo} className={`${estilos.renglon} ${estilos[largo]}`} />
      ))}
    </div>
  );
}
