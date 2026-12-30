"use client";

import { startTransition, useActionState, useId, useRef } from "react";

import { Aviso } from "@/componentes/aviso";
import { Boton } from "@/componentes/boton";
import {
  borrarBorrador,
  type EstadoDelBorrador,
} from "@/servidor/comprobantes/acciones";

import estilos from "./facturas.module.css";

const SIN_BORRAR: EstadoDelBorrador = {};

/** El botón que borra un borrador, después de preguntarlo: no se puede deshacer. */
export function BorrarBorrador({ id }: { id: string }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const [estado, borrar, borrando] = useActionState(
    borrarBorrador.bind(null, id),
    SIN_BORRAR,
  );

  return (
    <div>
      <Boton onClick={() => dialogo.current?.showModal()}>
        Borrar este borrador
      </Boton>
      <dialog
        ref={dialogo}
        aria-labelledby={idTitulo}
        className={estilos.dialogo}
      >
        <h2 id={idTitulo} className={estilos.tituloDeTarjeta}>
          ¿Borrar este borrador?
        </h2>
        <p>Se borra con todas sus líneas y no se puede recuperar.</p>
        {estado.error ? <Aviso>{estado.error}</Aviso> : null}
        {/* El navegador le da el foco al primer botón: el que no borra nada. */}
        <div className={estilos.botones}>
          <Boton onClick={() => dialogo.current?.close()}>Cancelar</Boton>
          {/* Va dentro del formulario de la factura: un <form> adentro de otro no vale. */}
          <Boton ocupado={borrando} onClick={() => startTransition(borrar)}>
            {borrando ? "Borrando…" : "Sí, borrarlo"}
          </Boton>
        </div>
      </dialog>
    </div>
  );
}
