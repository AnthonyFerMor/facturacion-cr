"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import estilos from "./pestanas.module.css";
import { SECCIONES, seccionDe } from "./secciones";

/** Las pestañas de la pantalla actual. La ruta se conoce en cada solicitud: va dentro de <Suspense>. */
export function Pestanas() {
  return <ListaDePestanas ruta={usePathname()} />;
}

/**
 * Las secciones como pestañas de carpeta, pegadas a la hoja. La de la pantalla
 * actual queda unida a la hoja y marcada para los lectores de pantalla: «page» en
 * la lista misma y «true» en sus pantallas de alta y edición. Sin ruta (mientras
 * llega), ninguna queda marcada.
 */
export function ListaDePestanas({ ruta }: { ruta?: string }) {
  const actual = ruta === undefined ? undefined : seccionDe(ruta);

  return (
    <nav aria-label="Secciones" className={estilos.pestanas}>
      {SECCIONES.map((seccion) => (
        <Link
          key={seccion.ruta}
          href={seccion.ruta}
          className={estilos.pestana}
          aria-current={
            seccion.ruta !== actual
              ? undefined
              : ruta === seccion.ruta
                ? "page"
                : "true"
          }
        >
          {seccion.nombre}
        </Link>
      ))}
    </nav>
  );
}
