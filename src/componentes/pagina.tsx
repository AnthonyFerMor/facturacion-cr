import Link from "next/link";
import { type ReactNode, Suspense } from "react";

import { codigoDeLectura, registrarError } from "@/servidor/registro";
import { salir } from "@/servidor/sesion";
import { crearClienteSupabase } from "@/servidor/supabase/cliente";

import { Estado } from "./estado";
import { Icono } from "./icono";
import { Marca } from "./marca";
import { ListaDeSecciones, Navegacion } from "./navegacion";
import estilos from "./pagina.module.css";

type PropsDeCabeza = {
  titulo: string;
  descripcion?: ReactNode;
  /** La pantalla de la que cuelga esta. */
  volver?: { href: string; texto: string };
};

/**
 * El marco de una pantalla con sesión: la barra con la marca, las secciones, el modo
 * simulado, la cuenta y Salir, y al lado el contenido. En un teléfono la barra va arriba y
 * las secciones abajo, al alcance del pulgar. Sin `titulo`, el contenido trae su propio
 * encabezado: el inicio lleva el nombre del emisor y una factura, según su estado.
 */
export function Pagina({
  titulo,
  children,
  ...cabeza
}: Partial<PropsDeCabeza> & { children: ReactNode }) {
  return (
    <div className={estilos.marco}>
      <header className={estilos.barra}>
        <Link href="/" className={estilos.marca}>
          <Marca />
        </Link>
        <Suspense fallback={<ListaDeSecciones />}>
          <Navegacion />
        </Suspense>
        {/* El lugar se guarda mientras llega: en un teléfono empujaría el contenido. */}
        <Suspense fallback={<div className={estilos.modo} />}>
          <Modo />
        </Suspense>
        <div className={estilos.sesion}>
          <Suspense fallback={null}>
            <Cuenta />
          </Suspense>
          <form action={salir}>
            <button type="submit" className={estilos.salir}>
              Salir
            </button>
          </form>
        </div>
      </header>
      <main className={estilos.contenido}>
        {titulo ? <Cabeza titulo={titulo} {...cabeza} /> : null}
        {children}
      </main>
    </div>
  );
}

/** El encabezado de una pantalla: de dónde cuelga, su título y una línea que la explica. */
export function Cabeza({ titulo, descripcion, volver }: PropsDeCabeza) {
  return (
    <div className={estilos.cabeza}>
      {volver ? (
        <Link href={volver.href} className={estilos.volver}>
          <Icono nombre="volver" />
          {volver.texto}
        </Link>
      ) : null}
      {/* Recibe el foco cuando la pantalla cambia sin que la persona salga de ella. */}
      <h1 className={estilos.titulo} tabIndex={-1}>
        {titulo}
      </h1>
      {descripcion ? (
        <p className={estilos.descripcion}>{descripcion}</p>
      ) : null}
    </div>
  );
}

// Lee el ambiente del emisor en cada solicitud; por eso va dentro de <Suspense>.
async function Modo() {
  const supabase = await crearClienteSupabase();
  // Las políticas RLS dejan ver solo el emisor propio: no hace falta filtrar.
  const {
    data: emisor,
    error,
    status,
  } = await supabase.from("emisores").select("ambiente").maybeSingle();
  if (error) {
    registrarError("No se pudo leer el ambiente del emisor", {
      codigo: codigoDeLectura(error, status),
    });
  }
  return emisor?.ambiente === "simulado" ? (
    <p className={estilos.modo}>
      <Estado tono="neutro">Modo simulado: nada se envía a Hacienda</Estado>
    </p>
  ) : null;
}

// El correo de la sesión se lee en cada solicitud; por eso va dentro de <Suspense>.
async function Cuenta() {
  const supabase = await crearClienteSupabase();
  const { data } = await supabase.auth.getClaims();
  const correo = data?.claims.email;
  return correo ? <p className={estilos.cuenta}>{correo}</p> : null;
}
