"use client";

import { useActionState, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Aviso } from "@/componentes/aviso";
import { Boton } from "@/componentes/boton";
import { Factura } from "@/componentes/factura";
import forma from "@/componentes/formulario.module.css";
import { Icono } from "@/componentes/icono";
import { Pendiente } from "@/componentes/pendiente";
import { Plancha } from "@/componentes/plancha";
import { Seleccion } from "@/componentes/seleccion";
import { Sello } from "@/componentes/sello";
import { useFormulario } from "@/componentes/use-formulario";
import {
  calcularLineaEnTexto,
  calcularResumen,
  type LineaCalculada,
  MAXIMO_DE_LINEAS,
  TARIFA_PROPUESTA,
  TARIFAS,
} from "@/dominio/factura-de-exportacion";
import {
  type EstadoDelBorrador,
  guardarBorrador,
} from "@/servidor/comprobantes/acciones";
import {
  CAMPOS_DE_LA_LINEA,
  controlDe,
  revisarBorrador,
  valoresDeLaLinea,
  valoresDelFormulario,
  type ValoresDelBorrador,
} from "@/servidor/comprobantes/esquema";
import type {
  ClienteDeLaFactura,
  EmisorDeLaFactura,
} from "@/servidor/comprobantes/factura";
import { sinDireccion } from "@/servidor/emisor/esquema";
import { conPunto } from "@/servidor/formulario";

import { BorrarBorrador } from "./borrar";
import { enDolares, horaDelInstante } from "./cifras";
import {
  type CambioPorLlegar,
  Equivalente,
  EquivalenteDelPapel,
} from "./equivalente";
import estilos from "./facturas.module.css";
import { Linea, servicioDeLaLinea, type ServicioParaElegir } from "./linea";
import {
  clienteDelPapel,
  emisorDelPapel,
  lineaDelPapel,
  numeroSinEmitir,
} from "./papel";

const SIN_ENVIAR: EstadoDelBorrador = {};

// Los errores de todas las líneas juntas dependen de lo que haya en cualquiera de ellas.
const TODAS_LAS_LINEAS = "lineas";

/** El artículo 8 de la Ley del IVA, en el sistema de leyes de la Procuraduría. */
const NORMA =
  "https://sinalevi.go.cr/ResultadosNormativa/Informacion?param1=32526&param2=&param3=1&param4=";

const OPCIONES_DE_TARIFA = TARIFAS.map(({ codigo, nombre }) => ({
  valor: codigo,
  texto: `${nombre} (código ${codigo})`,
}));

// La misma revisión que hace el servidor, antes de enviar.
function erroresDelFormulario(datos: FormData) {
  const revision = revisarBorrador(valoresDelFormulario(datos));
  return revision.ok ? null : revision.errores;
}

/** Lo que hay en cada control al abrir. */
function controlesIniciales(
  { cliente_id, lineas }: ValoresDelBorrador,
  servicios: readonly ServicioParaElegir[],
): Record<string, string> {
  return {
    cliente_id,
    codigo_tarifa: lineas[0]?.codigo_tarifa ?? TARIFA_PROPUESTA,
    ...Object.fromEntries(
      lineas.flatMap((linea) => [
        [
          controlDe("servicio", linea.clave),
          servicioDeLaLinea(linea, servicios)?.id ?? "",
        ],
        ...CAMPOS_DE_LA_LINEA.map((campo) => [
          controlDe(campo, linea.clave),
          linea[campo],
        ]),
      ]),
    ),
  };
}

/** El formulario de una factura. Con `id` cambia ese borrador; sin `id` crea uno. */
export function FormularioFactura({
  id = null,
  inicial,
  emisor,
  clientes,
  servicios,
  cambio,
}: {
  id?: string | null;
  inicial: ValoresDelBorrador;
  emisor: EmisorDeLaFactura;
  clientes: ClienteDeLaFactura[];
  servicios: ServicioParaElegir[];
  cambio: CambioPorLlegar;
}) {
  const formulario = useRef<HTMLFormElement>(null);
  const [estado, enviar, guardando] = useActionState(
    guardarBorrador.bind(null, id),
    SIN_ENVIAR,
  );
  const { valores, cambiar, errorDe, respuestaVigente, alEnviar } =
    useFormulario<string>({
      inicial: controlesIniciales(inicial, servicios),
      revisar: erroresDelFormulario,
      erroresDelServidor: estado.errores,
    });
  // Las líneas con que se abrió. Después de guardar, `inicial` trae las de la base con otras
  // claves, y ya no se corresponden con las del formulario.
  const [abiertas] = useState(inicial.lineas);
  // Una factura nueva es un borrador desde que se guarda la primera vez.
  const borrador = estado.guardado?.id ?? id;
  // Las claves de las líneas, en el orden de la factura. Una clave no se vuelve a usar: con
  // la misma, una línea nueva heredaría los errores de la que se quitó.
  const [claves, ponerClaves] = useState(() =>
    inicial.lineas.map(({ clave }) => clave),
  );
  const [siguiente, ponerSiguiente] = useState(
    () => 1 + Math.max(0, ...claves.map(Number)),
  );

  const lineas = claves.map((clave) => {
    const linea = valoresDeLaLinea(
      clave,
      valores.codigo_tarifa,
      (control) => valores[control] ?? "",
    );
    const escrita = {
      ...linea,
      cantidad: conPunto(linea.cantidad),
      precio_unitario: conPunto(linea.precio_unitario),
    };
    const calculo = calcularLineaEnTexto(escrita);
    return { linea, escrita, calculada: calculo.ok ? calculo.linea : null };
  });
  // El total suma lo que ya se puede calcular: una línea a medio escribir no lo borra.
  const resumen = calcularResumen(
    lineas
      .map(({ calculada }) => calculada)
      .filter((linea): linea is LineaCalculada => linea !== null),
  );
  const totales = resumen.ok ? resumen.resumen : null;
  const total = totales?.totalComprobante ?? null;
  const cliente = clientes.find((opcion) => opcion.id === valores.cliente_id);
  const enElPapel = lineas.filter(({ linea }) => linea.detalle);

  function enfocarServicio(clave: string) {
    const control = formulario.current?.elements.namedItem(
      controlDe("servicio", clave),
    );
    if (control instanceof HTMLElement) {
      control.focus();
    }
  }

  // El foco se mueve después de pintar: el control al que va puede ser nuevo.
  function agregarLinea() {
    const clave = String(siguiente);
    flushSync(() => {
      ponerClaves([...claves, clave]);
      ponerSiguiente(siguiente + 1);
      cambiar(TODAS_LAS_LINEAS, "");
    });
    enfocarServicio(clave);
  }

  function quitarLinea(clave: string) {
    const lugar = claves.indexOf(clave);
    const quedan = claves.filter((otra) => otra !== clave);
    flushSync(() => {
      ponerClaves(quedan);
      cambiar(TODAS_LAS_LINEAS, "");
    });
    enfocarServicio(quedan[Math.min(lugar, quedan.length - 1)]);
  }

  function cambiarLinea(clave: string, cambios: Record<string, string>) {
    for (const [control, valor] of Object.entries(cambios)) {
      // El total de la línea se revisa en el precio, y también depende de la cantidad.
      cambiar(
        control,
        valor,
        controlDe("precio_unitario", clave),
        TODAS_LAS_LINEAS,
      );
    }
  }

  const errorDeLasLineas = errorDe(TODAS_LAS_LINEAS);

  return (
    <div className={forma.conVista}>
      <form
        ref={formulario}
        action={enviar}
        onSubmit={alEnviar}
        // Al mostrar la respuesta, React reinicia el formulario y eso devuelve las listas a
        // la opción con que abrieron, aunque `value` diga otra.
        onReset={(evento) => evento.preventDefault()}
        noValidate
        className={forma.formulario}
      >
        {sinDireccion(emisor) ? (
          <Pendiente
            titulo="Al emisor le falta la dirección"
            enlace={{ href: "/emisor", texto: "Completar la dirección" }}
          >
            <p>
              Puede llenar y guardar el borrador. Para emitirlo, complete antes
              la dirección del emisor.
            </p>
          </Pendiente>
        ) : null}

        <fieldset className={forma.grupo}>
          <legend className={forma.leyenda}>Cliente</legend>
          <div className={forma.campos}>
            <Seleccion
              name="cliente_id"
              etiqueta="A quién le factura"
              opciones={[
                { valor: "", texto: "Elija un cliente" },
                ...clientes.map((opcion) => ({
                  valor: opcion.id,
                  texto: opcion.nombre,
                })),
              ]}
              value={valores.cliente_id}
              onChange={(evento) => cambiar("cliente_id", evento.target.value)}
              error={errorDe("cliente_id")}
            />
            {cliente ? (
              <div className={estilos.elegido}>
                <span className={estilos.sello}>
                  <Sello
                    semilla={cliente.numero_identificacion}
                    detalle="simple"
                  />
                </span>
                <div>
                  <p className={estilos.nombre}>{cliente.nombre}</p>
                  <p className={estilos.dato}>
                    {cliente.numero_identificacion} · {cliente.correo}
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        </fieldset>

        <fieldset className={forma.grupo}>
          <legend className={forma.leyenda}>Qué le factura</legend>
          <div className={forma.campos}>
            {lineas.map(({ linea, calculada }, indice) => (
              <Linea
                key={linea.clave}
                numero={indice + 1}
                linea={linea}
                elegido={valores[controlDe("servicio", linea.clave)] ?? ""}
                guardada={abiertas.find(({ clave }) => clave === linea.clave)}
                servicios={servicios}
                total={calculada?.montoTotalLinea ?? null}
                errorDe={errorDe}
                alCambiar={(cambios) => cambiarLinea(linea.clave, cambios)}
                alQuitar={
                  claves.length > 1 ? () => quitarLinea(linea.clave) : undefined
                }
              />
            ))}
            {errorDeLasLineas ? <Aviso>{errorDeLasLineas}</Aviso> : null}
            {claves.length < MAXIMO_DE_LINEAS ? (
              <div>
                <Boton onClick={agregarLinea}>
                  <Icono nombre="mas" />
                  Agregar otra línea
                </Boton>
              </div>
            ) : null}
          </div>
        </fieldset>

        <fieldset className={forma.grupo}>
          <legend className={forma.leyenda}>Impuesto y total</legend>
          <div className={forma.campos}>
            <Seleccion
              name="codigo_tarifa"
              etiqueta="Tarifa del IVA"
              opciones={OPCIONES_DE_TARIFA}
              value={valores.codigo_tarifa}
              onChange={(evento) =>
                cambiar("codigo_tarifa", evento.target.value)
              }
              error={errorDe("codigo_tarifa")}
              ayuda={
                <>
                  Es para los servicios que se usan fuera de Costa Rica, según
                  el artículo 8 de la Ley del IVA. Si el suyo entra ahí lo
                  decide usted.{" "}
                  <a
                    href={NORMA}
                    target="_blank"
                    rel="noreferrer"
                    className={estilos.norma}
                  >
                    Leer la norma en otra pestaña
                    <Icono nombre="afuera" />
                  </a>
                </>
              }
            />
            <div>
              <dl className={estilos.cuentas}>
                <div className={estilos.cuenta}>
                  <dt>Subtotal</dt>
                  <dd>{totales ? enDolares(totales.totalVentaNeta) : null}</dd>
                </div>
                <div className={estilos.cuenta}>
                  <dt>IVA, tarifa exenta</dt>
                  <dd>{totales ? enDolares(totales.totalImpuesto) : null}</dd>
                </div>
                <div className={`${estilos.cuenta} ${estilos.total}`}>
                  <dt>Total</dt>
                  <dd>{total === null ? null : enDolares(total)}</dd>
                </div>
              </dl>
              <Equivalente cambio={cambio} total={total} />
            </div>
          </div>
        </fieldset>

        <div className={forma.pie}>
          <Boton
            type="submit"
            name="siguiente"
            value="revisar"
            variante="principal"
            ocupado={guardando}
          >
            Revisar y emitir
          </Boton>
          <Boton
            type="submit"
            name="siguiente"
            value="quedarse"
            ocupado={guardando}
          >
            Guardar borrador
          </Boton>
          <p role="status" className={estilos.guardado}>
            {guardando
              ? "Guardando…"
              : estado.guardado
                ? `Guardado a las ${horaDelInstante(estado.guardado.instante)}`
                : null}
          </p>
        </div>
        {estado.error && respuestaVigente ? (
          <Aviso>{estado.error}</Aviso>
        ) : null}
        {borrador ? <BorrarBorrador id={borrador} /> : null}
      </form>
      <div className={forma.vista}>
        <Plancha
          semilla={emisor.numero_identificacion}
          pie="Así va a salir. Es un borrador: todavía no se emitió nada."
        >
          <Factura
            emisor={emisorDelPapel(emisor)}
            numero={numeroSinEmitir(emisor)}
            cliente={cliente ? clienteDelPapel(cliente) : undefined}
            lineas={
              enElPapel.length > 0
                ? enElPapel.map(({ escrita, calculada }) =>
                    lineaDelPapel(escrita, calculada?.montoTotalLinea),
                  )
                : undefined
            }
            totales={
              total === null
                ? undefined
                : {
                    total: enDolares(total),
                    detalle: (
                      <EquivalenteDelPapel cambio={cambio} total={total} />
                    ),
                  }
            }
          />
        </Plancha>
      </div>
    </div>
  );
}
