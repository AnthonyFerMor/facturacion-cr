import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Aviso } from "@/componentes/aviso";
import { EnlaceBoton } from "@/componentes/boton";
import { Estado } from "@/componentes/estado";
import { Membrete } from "@/componentes/membrete";
import { NumeroPartido } from "@/componentes/numero-partido";
import { Pagina } from "@/componentes/pagina";
import { Vacio } from "@/componentes/vacio";
import { tipoDeIdentificacion } from "@/dominio/identificacion";
import { codigoDeLectura, registrarError } from "@/servidor/registro";
import { crearClienteSupabase } from "@/servidor/supabase/cliente";

import estilos from "./inicio.module.css";

// En el número de 20 dígitos, el tipo de comprobante de la factura de exportación
// (docs/producto.md). El número cuenta desde 1 (decisión 0006).
const TIPO_EXPORTACION = "09";
const PRIMER_NUMERO = "0000000001";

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
        <Membrete
          comoTitulo
          nombre={emisor.nombre}
          datos={[
            `${tipoDeIdentificacion(emisor.tipo_identificacion)?.nombre ?? "Identificación"} ${emisor.numero_identificacion}`,
            `Actividad ${emisor.actividad_economica}`,
            emisor.correo,
          ]}
          aparte={
            <NumeroPartido
              titulo="Numeración de sus facturas de exportación"
              partes={[
                { digitos: emisor.sucursal, nombre: "sucursal" },
                { digitos: emisor.terminal, nombre: "terminal" },
                {
                  digitos: TIPO_EXPORTACION,
                  nombre: "exportación",
                  destacada: true,
                },
                { digitos: PRIMER_NUMERO, nombre: "número, desde 1" },
              ]}
            />
          }
        />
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

      <section className={estilos.indice}>
        <h2 className={estilos.seccion}>Su archivo</h2>
        <ul className={estilos.filas}>
          <Fila
            href="/clientes"
            nombre="Clientes del exterior"
            nota="Las personas y empresas a las que les factura"
            cifra={clientes.count}
            accion="Ver clientes"
          />
          <Fila
            href="/servicios"
            nombre="Servicios"
            nota="Lo que factura, con su código CAByS y su precio"
            cifra={servicios.count}
            accion="Ver servicios"
          />
          <li>
            <Link href="/emisor" className={estilos.fila}>
              <span className={estilos.texto}>
                <span className={estilos.nombre}>Datos del emisor</span>
                <span className={estilos.nota}>
                  Salen en el encabezado de cada factura
                </span>
              </span>
              <span className={estilos.estado}>
                {emisor ? (
                  <Estado tono="ok">Guardados</Estado>
                ) : (
                  <Estado tono="neutro">Sin guardar</Estado>
                )}
              </span>
              <span className={estilos.accion}>
                {emisor ? "Editar" : "Crear"}
              </span>
            </Link>
          </li>
          <li>
            <Link href="/credenciales" className={estilos.fila}>
              <span className={estilos.texto}>
                <span className={estilos.nombre}>Credenciales de Hacienda</span>
                <span className={estilos.nota}>
                  Con ellas se firman y se envían las facturas
                </span>
              </span>
              <span className={estilos.accion}>Cargar</span>
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}

function Fila({
  href,
  nombre,
  nota,
  cifra,
  accion,
}: {
  href: string;
  nombre: string;
  nota: string;
  cifra: number | null;
  accion: string;
}) {
  return (
    <li>
      <Link href={href} className={estilos.fila}>
        <span className={estilos.texto}>
          <span className={estilos.nombre}>{nombre}</span>
          <span className={estilos.nota}>{nota}</span>
        </span>
        <span className={estilos.cifra}>{cifra}</span>
        <span className={estilos.accion}>{accion}</span>
      </Link>
    </li>
  );
}
