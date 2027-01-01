"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useActionState,
  useEffect,
  useRef,
  useState,
} from "react";

import { Aviso } from "@/componentes/aviso";
import { Boton } from "@/componentes/boton";
import { Pendiente } from "@/componentes/pendiente";
import {
  emitirFactura,
  type EstadoDeLaFactura,
  firmarFactura,
  reintentarFactura,
} from "@/servidor/comprobantes/acciones";

import estilos from "./facturas.module.css";

const SIN_ENVIAR: EstadoDeLaFactura = {};

/**
 * Lo que contestó el servidor, hasta que la persona sale de la pantalla. Next.js la deja
 * oculta con su estado: al volver de cargar la llave no puede seguir diciendo que falta.
 */
function useRespuesta(estado: EstadoDeLaFactura): EstadoDeLaFactura {
  const [vieja, olvidar] = useState<EstadoDeLaFactura>();
  useEffect(() => () => olvidar(estado), [estado]);
  return estado === vieja ? SIN_ENVIAR : estado;
}

/**
 * Emite el borrador que muestra la vista previa. `huella` resume lo que se ve: si lo
 * guardado cambió, el servidor no emite. Mientras corre no responde, para que se vea que
 * está trabajando; que salga una sola factura lo asegura la base.
 */
export function BotonDeEmitir({ id, huella }: { id: string; huella: string }) {
  const [estado, emitir, emitiendo] = useActionState(
    emitirFactura.bind(null, id, huella),
    SIN_ENVIAR,
  );
  const respuesta = useRespuesta(estado);
  return (
    <form action={emitir} className={estilos.acciones}>
      <Boton type="submit" variante="principal" ancho ocupado={emitiendo}>
        {emitiendo ? "Emitiendo…" : "Emitir factura"}
      </Boton>
      {emitiendo ? null : <PorQueNo {...respuesta} />}
    </form>
  );
}

/** Lo que contestó el servidor, con el enlace a donde se arregla. */
function PorQueNo({ error, enlace }: EstadoDeLaFactura) {
  return error ? (
    <Aviso>
      {error} {enlace ? <Link href={enlace.href}>{enlace.texto}</Link> : null}
    </Aviso>
  ) : null;
}

const ESPERA_ENTRE_CONSULTAS = 2000;
const CONSULTAS = 10;

/**
 * Una factura emitida que todavía no tiene su XML. La firma puede venir en camino: la
 * pantalla se actualiza sola unos segundos. Si no llegó, la persona la puede pedir.
 */
export function FirmaPendiente({ id }: { id: string }) {
  const { refresh } = useRouter();
  const [estado, firmar, firmando] = useActionState(
    firmarFactura.bind(null, id),
    SIN_ENVIAR,
  );
  const respuesta = useRespuesta(estado);

  useEffect(() => {
    let quedan = CONSULTAS;
    const reloj = setInterval(() => {
      quedan -= 1;
      if (quedan === 0) {
        clearInterval(reloj);
      }
      refresh();
    }, ESPERA_ENTRE_CONSULTAS);
    return () => clearInterval(reloj);
  }, [refresh]);

  return (
    <Pendiente titulo="Falta firmar el XML">
      <p>
        La factura ya está emitida y tiene su número. La clave y el archivo
        aparecen acá cuando se firme, en unos segundos.
      </p>
      <form action={firmar} className={estilos.acciones}>
        <div>
          <Boton type="submit" ocupado={firmando}>
            {firmando ? "Firmando…" : "Firmar ahora"}
          </Boton>
        </div>
        {firmando ? null : <PorQueNo {...respuesta} />}
      </form>
    </Pendiente>
  );
}

/** Vuelve a mandar una factura que quedó en `error`. */
export function BotonDeReintentar({ id }: { id: string }) {
  const [estado, reintentar, reintentando] = useActionState(
    reintentarFactura.bind(null, id),
    SIN_ENVIAR,
  );
  const respuesta = useRespuesta(estado);
  return (
    <form action={reintentar} className={estilos.acciones}>
      <div>
        <Boton type="submit" variante="principal" ocupado={reintentando}>
          {reintentando ? "Reintentando…" : "Reintentar"}
        </Boton>
      </div>
      {reintentando ? null : <PorQueNo {...respuesta} />}
    </form>
  );
}

/**
 * Rodea la vista previa y la factura emitida. Al emitir, la pantalla cambia sin que la
 * persona salga de ella: el foco va al título nuevo, y con eso un lector de pantalla
 * anuncia que ya se emitió.
 */
export function FocoAlEmitir({
  emitida,
  children,
}: {
  emitida: boolean;
  children: ReactNode;
}) {
  const pantalla = useRef<HTMLDivElement>(null);
  const antes = useRef(emitida);

  useEffect(() => {
    if (emitida && !antes.current) {
      pantalla.current?.querySelector("h1")?.focus();
    }
    antes.current = emitida;
  }, [emitida]);

  return (
    <div ref={pantalla} className={estilos.pantalla}>
      {children}
    </div>
  );
}
