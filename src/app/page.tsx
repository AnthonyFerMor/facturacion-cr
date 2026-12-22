import Link from "next/link";
import { redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";

import { Aviso } from "@/componentes/aviso";
import { EnlaceBoton } from "@/componentes/boton";
import { Estado } from "@/componentes/estado";
import { Factura } from "@/componentes/factura";
import { Icono, type NombreDeIcono } from "@/componentes/icono";
import { Pagina } from "@/componentes/pagina";
import { Plancha } from "@/componentes/plancha";
import { SELLO_DE_LA_APP } from "@/componentes/roseta";
import { Vacio } from "@/componentes/vacio";
import { PRIMER_NUMERO, TIPO_EXPORTACION } from "@/dominio/clave";
import { tipoDeIdentificacion } from "@/dominio/identificacion";
import { codigoDeLectura, registrarError } from "@/servidor/registro";
import { crearClienteSupabase } from "@/servidor/supabase/cliente";

import estilos from "./inicio.module.css";

export default function Inicio() {
  return (
    <Pagina>
      <Suspense
        fallback={<p className={estilos.apagado}>Cargando su archivo…</p>}
      >
        <Archivo />
      </Suspense>
    </Pagina>
  );
}

// Lee la sesión en cada solicitud; por eso va dentro de <Suspense>.
async function Archivo() {
  const supabase = await crearClienteSupabase();
  const { data } = await supabase.auth.getClaims();
  if (!data) {
    redirect("/entrar");
  }

  // Las políticas RLS dejan ver solo lo propio: no hace falta filtrar.
  const [consultaDelEmisor, clientes, servicios] = await Promise.all([
    supabase
      .from("emisores")
      .select(
        "nombre, tipo_identificacion, numero_identificacion, correo, actividad_economica, sucursal, terminal",
      )
      .maybeSingle(),
    supabase.from("clientes").select("id", { count: "exact", head: true }),
    supabase.from("servicios").select("id", { count: "exact", head: true }),
  ]);
  // Sin esto, un error se vería como un archivo vacío: sin emisor y sin cifras.
  if (consultaDelEmisor.error || clientes.error || servicios.error) {
    const lecturas = [
      ["No se pudo leer el emisor", consultaDelEmisor],
      ["No se pudieron contar los clientes", clientes],
      ["No se pudieron contar los servicios", servicios],
    ] as const;
    for (const [mensaje, { error, status }] of lecturas) {
      if (error) {
        registrarError(mensaje, { codigo: codigoDeLectura(error, status) });
      }
    }
    return (
      <div className={estilos.archivo}>
        <h1 className={estilos.titulo}>Inicio</h1>
        <Aviso>
          No se pudo cargar su archivo. Recargue la página en un momento.
        </Aviso>
      </div>
    );
  }
  const emisor = consultaDelEmisor.data;

  return (
    <div className={estilos.archivo}>
      {emisor ? (
        <div className={estilos.cabeza}>
          <h1 className={estilos.titulo}>{emisor.nombre}</h1>
          <ul className={estilos.datos}>
            {datosDelEmisor(emisor).map((dato) => (
              <li key={dato}>{dato}</li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          <h1 className={estilos.titulo}>Inicio</h1>
          <Vacio titulo="Todavía no hay un emisor">
            <p>
              Los datos del emisor salen en el encabezado de cada factura. Hay
              que guardarlos antes de emitir.
            </p>
            <EnlaceBoton href="/emisor" variante="principal">
              Crear el emisor
            </EnlaceBoton>
          </Vacio>
        </>
      )}

      <div className={estilos.columnas}>
        <section className={estilos.indice}>
          <h2 className={estilos.seccion}>Lo que lleva cada factura</h2>
          <ul className={estilos.filas}>
            <Fila
              href="/emisor"
              icono="emisor"
              nombre="Datos del emisor"
              nota="Salen en el encabezado"
            >
              {emisor ? (
                <Estado tono="ok">Guardados</Estado>
              ) : (
                <Estado tono="neutro">Sin guardar</Estado>
              )}
            </Fila>
            <Fila
              href="/clientes"
              icono="clientes"
              nombre="Clientes del exterior"
              nota="Las personas y empresas a las que les factura"
            >
              <span className={estilos.cifra}>{clientes.count}</span>
            </Fila>
            <Fila
              href="/servicios"
              icono="servicios"
              nombre="Servicios"
              nota="Lo que factura, con su código CAByS y su precio"
            >
              <span className={estilos.cifra}>{servicios.count}</span>
            </Fila>
            <Fila
              href="/credenciales"
              icono="credenciales"
              nombre="Credenciales de Hacienda"
              nota="Con ellas se firman y se envían las facturas"
            >
              <span className={estilos.accion}>Cargar</span>
            </Fila>
          </ul>
        </section>

        <Plancha
          semilla={emisor?.numero_identificacion ?? SELLO_DE_LA_APP}
          pie={
            emisor
              ? "Así empieza cada factura suya. El sello sale de los dígitos de su identificación. La pantalla para emitir todavía está en desarrollo."
              : "El papel de la factura. Se llena con los datos del emisor."
          }
        >
          <Factura
            emisor={
              emisor
                ? {
                    nombre: emisor.nombre,
                    datos: datosDelEmisor(emisor),
                    identificacion: emisor.numero_identificacion,
                  }
                : undefined
            }
            numero={
              emisor
                ? [
                    { digitos: emisor.sucursal, nombre: "sucursal" },
                    { digitos: emisor.terminal, nombre: "terminal" },
                    {
                      digitos: TIPO_EXPORTACION,
                      nombre: "exportación",
                      destacada: true,
                    },
                    { digitos: PRIMER_NUMERO, nombre: "número, desde 1" },
                  ]
                : undefined
            }
          />
        </Plancha>
      </div>
    </div>
  );
}

/** Lo que va debajo del nombre, en el título y en la factura. */
function datosDelEmisor(emisor: {
  tipo_identificacion: string;
  numero_identificacion: string;
  actividad_economica: string;
  correo: string;
}) {
  const tipo = tipoDeIdentificacion(emisor.tipo_identificacion);
  return [
    `${tipo?.nombre ?? "Identificación"} ${emisor.numero_identificacion}`,
    `Actividad ${emisor.actividad_economica}`,
    emisor.correo,
  ];
}

/** Un renglón del índice: lleva a su pantalla y a la derecha dice en qué está. */
function Fila({
  href,
  icono,
  nombre,
  nota,
  children,
}: {
  href: string;
  icono: NombreDeIcono;
  nombre: string;
  nota: string;
  children: ReactNode;
}) {
  return (
    <li>
      <Link href={href} className={estilos.fila}>
        <span className={estilos.icono}>
          <Icono nombre={icono} />
        </span>
        <span className={estilos.texto}>
          <span className={estilos.nombre}>{nombre}</span>
          <span className={estilos.nota}>{nota}</span>
        </span>
        <span className={estilos.estado}>{children}</span>
        <span className={estilos.seguir}>
          <Icono nombre="seguir" />
        </span>
      </Link>
    </li>
  );
}
