import Link from "next/link";
import { type ReactNode, Suspense } from "react";

import { salir } from "@/servidor/sesion";
import { crearClienteSupabase } from "@/servidor/supabase/cliente";

import { Icono } from "./icono";
import { Marca } from "./marca";
import { ListaDeSecciones, Navegacion } from "./navegacion";
import estilos from "./pagina.module.css";

/**
 * El marco de una pantalla con sesión: la barra con la marca, las secciones, la cuenta y
 * Salir, y al lado el contenido. En un teléfono la barra va arriba y las secciones abajo,
 * al alcance del pulgar. Sin `titulo`, el contenido trae su propio encabezado (el inicio
 * lleva el nombre del emisor). `volver` es la pantalla de la que cuelga esta.
 */
export function Pagina({
  titulo,
  descripcion,
  volver,
  children,
}: {
  titulo?: string;
  descripcion?: string;
  volver?: { href: string; texto: string };
  children: ReactNode;
}) {
  return (
    <div className={estilos.marco}>
      <header className={estilos.barra}>
        <Link href="/" className={estilos.marca}>
          <Marca />
        </Link>
        <Suspense fallback={<ListaDeSecciones />}>
          <Navegacion />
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
        {titulo ? (
          <div className={estilos.cabeza}>
            {volver ? (
              <Link href={volver.href} className={estilos.volver}>
                <Icono nombre="volver" />
                {volver.texto}
              </Link>
            ) : null}
            <h1 className={estilos.titulo}>{titulo}</h1>
            {descripcion ? (
              <p className={estilos.descripcion}>{descripcion}</p>
            ) : null}
          </div>
        ) : null}
        {children}
      </main>
    </div>
  );
}

// El correo de la sesión se lee en cada solicitud; por eso va dentro de <Suspense>.
async function Cuenta() {
  const supabase = await crearClienteSupabase();
  const { data } = await supabase.auth.getClaims();
  const correo = data?.claims.email;
  return correo ? <p className={estilos.cuenta}>{correo}</p> : null;
}
