"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Icono } from "./icono";
import estilos from "./navegacion.module.css";
import { SECCIONES, seccionDe } from "./secciones";

/** Las secciones con la actual marcada. La ruta se conoce en cada solicitud: va dentro de <Suspense>. */
export function Navegacion() {
  return <ListaDeSecciones ruta={usePathname()} />;
}

/**
 * Las secciones de la app: una columna en la barra y, en un teléfono, una fila fija
 * abajo. La de la pantalla actual queda marcada para los lectores de pantalla: «page» en
 * la lista misma y «true» en sus pantallas de alta y edición. Sin ruta (mientras llega),
 * ninguna queda marcada.
 */
export function ListaDeSecciones({ ruta }: { ruta?: string }) {
  const actual = ruta === undefined ? undefined : seccionDe(ruta);

  return (
    <nav aria-label="Secciones" className={estilos.secciones}>
      {SECCIONES.map((seccion) => (
        <Link
          key={seccion.ruta}
          href={seccion.ruta}
          className={estilos.seccion}
          aria-current={
            seccion.ruta !== actual
              ? undefined
              : ruta === seccion.ruta
                ? "page"
                : "true"
          }
        >
          <Icono nombre={seccion.icono} />
          {seccion.nombre}
        </Link>
      ))}
    </nav>
  );
}
