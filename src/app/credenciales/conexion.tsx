"use client";

import { useActionState } from "react";

import { Boton } from "@/componentes/boton";
import { Estado } from "@/componentes/estado";
import {
  type EstadoDeLaConexion,
  probarConexion,
} from "@/servidor/credenciales/acciones";

import estilos from "./credenciales.module.css";

const SIN_PROBAR: EstadoDeLaConexion = {};

export function ProbarConexion() {
  const [{ respuesta }, probar, probando] = useActionState(
    probarConexion,
    SIN_PROBAR,
  );
  return (
    <form action={probar} className={estilos.conexion}>
      <p className={estilos.texto}>
        Pregunta si el usuario y la contraseña guardados sirven. No envía
        ninguna factura.
      </p>
      <div>
        <Boton type="submit" ocupado={probando}>
          {probando ? "Probando…" : "Probar conexión"}
        </Boton>
      </div>
      <div role="status">
        {respuesta && !probando ? (
          <Estado tono={respuesta.tono}>{respuesta.texto}</Estado>
        ) : null}
      </div>
    </form>
  );
}
