"use client";

import { useActionState, useRef, useState, useTransition } from "react";

import { Aviso } from "@/componentes/aviso";
import { Boton } from "@/componentes/boton";
import { Campo } from "@/componentes/campo";
import { Factura } from "@/componentes/factura";
import forma from "@/componentes/formulario.module.css";
import { Opciones } from "@/componentes/opciones";
import { Pendiente } from "@/componentes/pendiente";
import { Plancha } from "@/componentes/plancha";
import { SELLO_DE_LA_APP } from "@/componentes/roseta";
import { Seleccion } from "@/componentes/seleccion";
import { sinRespuesta } from "@/componentes/sin-respuesta";
import { useFormulario } from "@/componentes/use-formulario";
import { AMBIENTES } from "@/dominio/ambientes";
import { PRIMER_NUMERO, TIPO_EXPORTACION } from "@/dominio/clave";
import {
  TIPOS_DE_IDENTIFICACION,
  tipoDeIdentificacion,
} from "@/dominio/identificacion";
import type { ConsultaDeActividades } from "@/hacienda/api-publica";
import {
  buscarActividades,
  guardarEmisor,
  type EstadoDelEmisor,
} from "@/servidor/emisor/acciones";
import {
  errorDelNumero,
  revisarEmisor,
  sinDireccion,
  valoresDelFormulario,
  type CampoDelEmisor,
  type ValoresDelEmisor,
} from "@/servidor/emisor/esquema";

import estilos from "./emisor.module.css";

const SIN_ENVIAR: EstadoDelEmisor = {};

const OPCIONES_DE_TIPO = TIPOS_DE_IDENTIFICACION.map((tipo) => ({
  valor: tipo.codigo,
  texto: tipo.nombre,
}));

const OPCIONES_DE_AMBIENTE = AMBIENTES.map((ambiente) => ({
  valor: ambiente.codigo,
  texto: ambiente.nombre,
}));

// La misma revisión que hace el servidor, antes de enviar.
function erroresDelFormulario(datos: FormData) {
  const revision = revisarEmisor(valoresDelFormulario(datos));
  return revision.ok ? null : revision.errores;
}

/** Una respuesta de Hacienda junto con la identificación que la pidió. */
export type Respuesta = {
  tipo: string;
  numero: string;
  consulta: ConsultaDeActividades;
};

/**
 * La consulta de la respuesta, si es de la identificación escrita. Hacienda puede
 * tardar segundos: si en ese rato cambió el tipo o el número, la respuesta es de
 * otra identificación y sus actividades no valen para esta.
 */
function consultaVigente(
  respuesta: Respuesta | null,
  valores: ValoresDelEmisor,
): ConsultaDeActividades | null {
  return respuesta?.tipo === valores.tipo_identificacion &&
    respuesta.numero === valores.numero_identificacion.trim()
    ? respuesta.consulta
    : null;
}

/**
 * Los valores con el nombre que devolvió Hacienda como punto de partida, si
 * «Nombre» está vacío y la respuesta es de la identificación escrita.
 */
export function conElNombreDeHacienda(
  valores: ValoresDelEmisor,
  respuesta: Respuesta,
): ValoresDelEmisor {
  const consulta = consultaVigente(respuesta, valores);
  if (!consulta?.ok || valores.nombre) {
    return valores;
  }
  return { ...valores, nombre: consulta.nombre };
}

export function FormularioEmisor({ inicial }: { inicial: ValoresDelEmisor }) {
  const [estado, enviar, guardando] = useActionState(guardarEmisor, SIN_ENVIAR);
  const controles = useRef<HTMLFormElement>(null);
  const formulario = useFormulario({
    inicial,
    revisar: erroresDelFormulario,
    erroresDelServidor: estado.errores,
  });
  const [respuesta, setRespuesta] = useState<Respuesta | null>(null);
  const [consultando, iniciarConsulta] = useTransition();
  const [cambioElAmbiente, setCambioElAmbiente] = useState(false);

  const { valores, errorDe, respuestaVigente } = formulario;
  const tipo = tipoDeIdentificacion(valores.tipo_identificacion);
  // Lo que hay en la base: un emisor guardado siempre tiene número, y uno nuevo no.
  const incompleto = !!inicial.numero_identificacion && sinDireccion(inicial);

  function irALaDireccion() {
    const campo = controles.current?.elements.namedItem("codigo_postal");
    if (campo instanceof HTMLElement) {
      campo.focus();
    }
  }

  function cambiar(campo: CampoDelEmisor, valor: string) {
    if (campo === "tipo_identificacion") {
      // La regla del número depende del tipo.
      formulario.cambiar(campo, valor, "numero_identificacion");
    } else {
      formulario.cambiar(campo, valor);
    }
  }

  function consultar() {
    const numero = valores.numero_identificacion.trim();
    const error = errorDelNumero(valores.tipo_identificacion, numero);
    if (error) {
      formulario.marcarError("numero_identificacion", error);
      return;
    }
    const pedida = { tipo: valores.tipo_identificacion, numero };
    iniciarConsulta(async () => {
      const consulta = await buscarActividades(
        pedida.tipo,
        pedida.numero,
      ).catch(sinRespuesta);
      const nueva = { ...pedida, consulta };
      setRespuesta(nueva);
      // Se compara con lo escrito cuando llega la respuesta, no al pedirla.
      formulario.ponerValores((actuales) =>
        conElNombreDeHacienda(actuales, nueva),
      );
    });
  }

  return (
    <div className={forma.conVista}>
      <form
        ref={controles}
        action={enviar}
        onSubmit={formulario.alEnviar}
        // Al mostrar la respuesta, React reinicia el formulario, y eso devuelve las
        // listas a la opción con que abrieron aunque `value` diga otra. El siguiente
        // guardado mandaría ese ambiente y ese tipo de identificación.
        onReset={(evento) => evento.preventDefault()}
        noValidate
        className={forma.formulario}
      >
        {incompleto ? (
          <Pendiente titulo="Falta la dirección">
            <p>Va en cada factura: sin ella no se puede emitir.</p>
            <Boton onClick={irALaDireccion}>Completar la dirección</Boton>
          </Pendiente>
        ) : null}

        <fieldset className={forma.grupo}>
          <legend className={forma.leyenda}>Identificación</legend>
          <div className={forma.campos}>
            <div className={forma.par}>
              <Seleccion
                name="tipo_identificacion"
                etiqueta="Tipo de identificación"
                opciones={OPCIONES_DE_TIPO}
                value={valores.tipo_identificacion}
                onChange={(evento) =>
                  cambiar("tipo_identificacion", evento.target.value)
                }
              />
              <Campo
                name="numero_identificacion"
                etiqueta="Número"
                inputMode="numeric"
                autoComplete="off"
                ayuda={tipo?.formato}
                value={valores.numero_identificacion}
                onChange={(evento) =>
                  cambiar("numero_identificacion", evento.target.value)
                }
                error={errorDe("numero_identificacion")}
              />
            </div>
            <div className={estilos.consulta}>
              <Boton onClick={consultar} disabled={consultando}>
                {consultando ? "Consultando…" : "Consultar en Hacienda"}
              </Boton>
              <div aria-live="polite">
                <ResultadoDeLaConsulta
                  respuesta={respuesta}
                  valores={valores}
                />
              </div>
            </div>
          </div>
        </fieldset>

        <fieldset className={forma.grupo}>
          <legend className={forma.leyenda}>Nombre y correo</legend>
          <div className={forma.par}>
            <Campo
              name="nombre"
              etiqueta="Nombre"
              autoComplete="name"
              ayuda="Como está inscrito en Hacienda"
              value={valores.nombre}
              onChange={(evento) => cambiar("nombre", evento.target.value)}
              error={errorDe("nombre")}
            />
            <Campo
              name="correo"
              etiqueta="Correo"
              type="email"
              autoComplete="email"
              ayuda="Va en la factura como el correo de quien emite"
              value={valores.correo}
              onChange={(evento) => cambiar("correo", evento.target.value)}
              error={errorDe("correo")}
            />
          </div>
        </fieldset>

        <fieldset className={forma.grupo}>
          <legend className={forma.leyenda}>Dirección</legend>
          <div className={forma.campos}>
            <Campo
              name="codigo_postal"
              etiqueta="Código postal"
              inputMode="numeric"
              autoComplete="postal-code"
              ayuda="5 dígitos: provincia, cantón y distrito"
              value={valores.codigo_postal}
              onChange={(evento) =>
                cambiar("codigo_postal", evento.target.value)
              }
              error={errorDe("codigo_postal")}
            />
            <Campo
              name="otras_senas"
              etiqueta="Otras señas"
              autoComplete="street-address"
              ayuda="Hacienda la pide en cada factura, lo más exacta posible"
              value={valores.otras_senas}
              onChange={(evento) => cambiar("otras_senas", evento.target.value)}
              error={errorDe("otras_senas")}
            />
          </div>
        </fieldset>

        <fieldset className={forma.grupo}>
          <legend className={forma.leyenda}>Actividad económica</legend>
          <div className={forma.campos}>
            <ActividadesDeHacienda
              respuesta={respuesta}
              valores={valores}
              alElegir={(codigo) => cambiar("actividad_economica", codigo)}
            />
            <Campo
              name="actividad_economica"
              etiqueta="Código de actividad"
              autoComplete="off"
              ayuda="6 caracteres, como 6201.0"
              value={valores.actividad_economica}
              onChange={(evento) =>
                cambiar("actividad_economica", evento.target.value)
              }
              error={errorDe("actividad_economica")}
            />
          </div>
        </fieldset>

        <fieldset className={forma.grupo}>
          <legend className={forma.leyenda}>Numeración</legend>
          <div className={forma.campos}>
            <div className={forma.dos}>
              <Campo
                name="sucursal"
                etiqueta="Sucursal"
                inputMode="numeric"
                autoComplete="off"
                value={valores.sucursal}
                onChange={(evento) => cambiar("sucursal", evento.target.value)}
                error={errorDe("sucursal")}
              />
              <Campo
                name="terminal"
                etiqueta="Terminal"
                inputMode="numeric"
                autoComplete="off"
                value={valores.terminal}
                onChange={(evento) => cambiar("terminal", evento.target.value)}
                error={errorDe("terminal")}
              />
            </div>
            <p className={estilos.ayuda}>
              Con estos dígitos empieza el número de cada factura. Con una sola
              oficina van 001 y 00001.
            </p>
          </div>
        </fieldset>

        <fieldset className={forma.grupo}>
          <legend className={forma.leyenda}>Conexión con Hacienda</legend>
          <div className={forma.campos}>
            <Seleccion
              name="ambiente"
              etiqueta="Ambiente"
              opciones={OPCIONES_DE_AMBIENTE}
              ayuda="En el modo simulado, nada se envía a Hacienda"
              value={valores.ambiente}
              onChange={(evento) => {
                cambiar("ambiente", evento.target.value);
                setCambioElAmbiente(true);
              }}
              error={errorDe("ambiente")}
            />
            <div aria-live="polite">
              {cambioElAmbiente ? (
                <p className={estilos.texto}>
                  Cada ambiente lleva sus propias credenciales: las de uno no
                  sirven en el otro. Después de guardar el emisor, las de este
                  ambiente se cargan en la pantalla «Credenciales de Hacienda».
                </p>
              ) : null}
            </div>
          </div>
        </fieldset>

        <div className={forma.pie}>
          <Boton type="submit" variante="principal" disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar emisor"}
          </Boton>
          <div role="status">
            {estado.guardado && respuestaVigente ? (
              <p className={estilos.guardado}>Emisor guardado</p>
            ) : null}
          </div>
        </div>
        {estado.error && respuestaVigente ? (
          <Aviso>{estado.error}</Aviso>
        ) : null}
      </form>
      <div className={forma.vista}>
        <Plancha
          semilla={valores.numero_identificacion.trim() || SELLO_DE_LA_APP}
          pie="Así sale en sus facturas. El sello sale de los dígitos de su identificación."
        >
          <Factura
            emisor={{
              nombre: valores.nombre.trim() || "Nombre del emisor",
              datos: datosDelEmisor(valores),
              identificacion: valores.numero_identificacion.trim(),
            }}
            numero={[
              { digitos: valores.sucursal || "···", nombre: "sucursal" },
              { digitos: valores.terminal || "···", nombre: "terminal" },
              {
                digitos: TIPO_EXPORTACION,
                nombre: "exportación",
                destacada: true,
              },
              { digitos: PRIMER_NUMERO, nombre: "número, desde 1" },
            ]}
          />
        </Plancha>
      </div>
    </div>
  );
}

/** Lo que va debajo del nombre en la factura, con lo que ya está escrito. */
function datosDelEmisor(valores: ValoresDelEmisor) {
  const tipo = tipoDeIdentificacion(valores.tipo_identificacion);
  const numero = valores.numero_identificacion.trim();
  const actividad = valores.actividad_economica.trim();
  const correo = valores.correo.trim();
  return [
    `${tipo?.nombre ?? "Identificación"} ${numero || "sin número"}`,
    `Actividad ${actividad || "sin elegir"}`,
    ...(correo ? [correo] : []),
  ];
}

/**
 * Las actividades que devolvió Hacienda para la identificación escrita. Elegir
 * una llena el código.
 */
export function ActividadesDeHacienda({
  respuesta,
  valores,
  alElegir,
}: {
  /** La última respuesta que llegó, de esta identificación o de otra. */
  respuesta: Respuesta | null;
  valores: ValoresDelEmisor;
  alElegir: (codigo: string) => void;
}) {
  const consulta = consultaVigente(respuesta, valores);
  const actividades = consulta?.ok ? consulta.actividades : [];
  return (
    <Opciones
      etiqueta="Actividades inscritas en Hacienda"
      opciones={actividades.map((actividad) => ({
        valor: actividad.codigo,
        codigo: actividad.codigo,
        descripcion: actividad.descripcion,
        nota:
          actividad.codigo === valores.actividad_economica
            ? "Elegida"
            : actividad.principal
              ? "Principal"
              : "Secundaria",
      }))}
      elegida={valores.actividad_economica}
      alElegir={alElegir}
    />
  );
}

/** El mensaje de la consulta, si la respuesta es de la identificación escrita. */
export function ResultadoDeLaConsulta({
  respuesta,
  valores,
}: {
  /** La última respuesta que llegó, de esta identificación o de otra. */
  respuesta: Respuesta | null;
  valores: ValoresDelEmisor;
}) {
  const consulta = consultaVigente(respuesta, valores);
  if (!consulta) {
    return null;
  }
  if (!consulta.ok) {
    return (
      <p className={estilos.texto}>
        {consulta.motivo === "no-inscrita"
          ? "Hacienda no tiene inscrita esa identificación. Revise el número, o escriba el código de la actividad a mano."
          : "Hacienda no respondió. Puede escribir el código de la actividad a mano y consultar más tarde."}
      </p>
    );
  }
  return (
    <p className={estilos.texto}>
      Inscrita en Hacienda como {consulta.nombre}.{" "}
      {consulta.actividades.length > 0
        ? "Elija la actividad más abajo."
        : "No tiene actividades activas: escriba el código a mano."}
    </p>
  );
}
