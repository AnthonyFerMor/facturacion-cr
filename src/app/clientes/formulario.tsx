"use client";

import { useActionState } from "react";

import { Aviso } from "@/componentes/aviso";
import { Boton } from "@/componentes/boton";
import { AreaDeTexto, Campo } from "@/componentes/campo";
import { Factura } from "@/componentes/factura";
import forma from "@/componentes/formulario.module.css";
import { Plancha } from "@/componentes/plancha";
import { SELLO_DE_LA_APP } from "@/componentes/roseta";
import { Seleccion } from "@/componentes/seleccion";
import { useFormulario } from "@/componentes/use-formulario";
import {
  EXTRANJERO_NO_DOMICILIADO,
  TIPOS_DEL_CLIENTE,
} from "@/dominio/identificacion";
import {
  guardarCliente,
  type EstadoDelCliente,
} from "@/servidor/clientes/acciones";
import {
  revisarCliente,
  valoresDelFormulario,
  type ValoresDelCliente,
} from "@/servidor/clientes/esquema";

const SIN_ENVIAR: EstadoDelCliente = {};

const OPCIONES_DE_TIPO = TIPOS_DEL_CLIENTE.map((tipo) => ({
  valor: tipo.codigo,
  texto: tipo.nombre,
}));

// La misma revisión que hace el servidor, antes de enviar.
function erroresDelFormulario(datos: FormData) {
  const revision = revisarCliente(valoresDelFormulario(datos));
  return revision.ok ? null : revision.errores;
}

/** El formulario de un cliente. Con `id` cambia ese cliente; sin `id` crea uno. */
export function FormularioCliente({
  id = null,
  inicial,
}: {
  id?: string | null;
  inicial: ValoresDelCliente;
}) {
  const [estado, enviar, guardando] = useActionState(
    guardarCliente.bind(null, id),
    SIN_ENVIAR,
  );
  const { valores, cambiar, errorDe, respuestaVigente, alEnviar } =
    useFormulario({
      inicial,
      revisar: erroresDelFormulario,
      erroresDelServidor: estado.errores,
    });

  const nombre = valores.nombre.trim();
  const identificacion = valores.numero_identificacion.trim();
  const tipo = TIPOS_DEL_CLIENTE.find(
    (opcion) => opcion.codigo === valores.tipo_identificacion,
  );
  const delExterior = tipo?.codigo === EXTRANJERO_NO_DOMICILIADO.codigo;
  const datos = [
    identificacion,
    valores.correo.trim(),
    valores.otras_senas.trim(),
  ];

  return (
    <div className={forma.conVista}>
      <form
        action={enviar}
        onSubmit={alEnviar}
        noValidate
        className={forma.formulario}
      >
        {/* Son los datos de otra persona: el navegador no tiene que proponer los propios. */}
        <div className={forma.grupo}>
          <div className={forma.campos}>
            <Campo
              name="nombre"
              etiqueta="Nombre"
              autoComplete="off"
              ayuda="El nombre o la razón social, como va a salir en la factura"
              value={valores.nombre}
              onChange={(evento) => cambiar("nombre", evento.target.value)}
              error={errorDe("nombre")}
            />
            <Seleccion
              name="tipo_identificacion"
              etiqueta="Tipo de identificación"
              opciones={OPCIONES_DE_TIPO}
              value={valores.tipo_identificacion}
              onChange={(evento) =>
                cambiar("tipo_identificacion", evento.target.value)
              }
              error={errorDe("tipo_identificacion")}
            />
            <Campo
              name="numero_identificacion"
              etiqueta="Identificación"
              autoComplete="off"
              ayuda={
                delExterior
                  ? `El número con que se identifica en su país: ${tipo.formato}`
                  : tipo?.formato
              }
              value={valores.numero_identificacion}
              onChange={(evento) =>
                cambiar("numero_identificacion", evento.target.value)
              }
              error={errorDe("numero_identificacion")}
            />
            <Campo
              name="correo"
              etiqueta="Correo"
              type="email"
              autoComplete="off"
              ayuda="A este correo se le envía cada factura"
              value={valores.correo}
              onChange={(evento) => cambiar("correo", evento.target.value)}
              error={errorDe("correo")}
            />
            <AreaDeTexto
              name="otras_senas"
              etiqueta="Dirección"
              autoComplete="off"
              ayuda={
                delExterior
                  ? "Opcional. La dirección en su país, como va a salir en la factura"
                  : "Opcional. La dirección del cliente"
              }
              value={valores.otras_senas}
              onChange={(evento) => cambiar("otras_senas", evento.target.value)}
              error={errorDe("otras_senas")}
            />
          </div>
        </div>

        <div className={forma.pie}>
          <Boton type="submit" variante="principal" disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar cliente"}
          </Boton>
        </div>
        {estado.error && respuestaVigente ? (
          <Aviso>{estado.error}</Aviso>
        ) : null}
      </form>
      {/* El papel es el de una exportación, que a un cliente local no se le hace. */}
      {delExterior ? (
        <div className={forma.vista}>
          <Plancha
            semilla={identificacion || SELLO_DE_LA_APP}
            pie="Así sale el cliente en la factura. Abajo se asoma su sello, el mismo de la lista."
          >
            <Factura
              cliente={
                nombre || datos.some(Boolean)
                  ? {
                      nombre: nombre || "Nombre del cliente",
                      datos: datos.filter(Boolean),
                    }
                  : undefined
              }
            />
          </Plancha>
        </div>
      ) : null}
    </div>
  );
}
