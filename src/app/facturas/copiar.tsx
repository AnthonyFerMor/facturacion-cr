"use client";

import { useState } from "react";

import { Boton } from "@/componentes/boton";
import { Icono } from "@/componentes/icono";

import estilos from "./facturas.module.css";

/** Copia la clave entera. En la pantalla va partida, y así no se puede seleccionar de una vez. */
export function CopiarClave({ clave }: { clave: string }) {
  const [resultado, ponerResultado] = useState("");

  async function copiar() {
    try {
      await navigator.clipboard.writeText(clave);
      ponerResultado("Clave copiada");
    } catch {
      // El navegador puede negar el permiso, y sin https no hay portapapeles.
      ponerResultado("El navegador no dejó copiarla");
    }
  }

  return (
    <div className={estilos.copiar}>
      <Boton onClick={copiar}>
        <Icono nombre="copiar" />
        Copiar la clave
      </Boton>
      <p role="status" className={estilos.texto}>
        {resultado}
      </p>
    </div>
  );
}
