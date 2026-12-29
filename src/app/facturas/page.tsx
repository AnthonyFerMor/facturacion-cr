import type { SupabaseClient } from "@supabase/supabase-js";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Aviso } from "@/componentes/aviso";
import { EnlaceBoton } from "@/componentes/boton";
import { Estado } from "@/componentes/estado";
import { Listado } from "@/componentes/listado";
import { Pagina } from "@/componentes/pagina";
import { Celda, Fila, Tabla } from "@/componentes/tabla";
import { Vacio } from "@/componentes/vacio";
import { partirConsecutivo } from "@/dominio/clave";
import type { EstadoDelComprobante } from "@/dominio/estados";
import { calcularFactura } from "@/dominio/factura-de-exportacion";
import { codigoDeLectura, registrarError } from "@/servidor/registro";
import { clienteConSesion } from "@/servidor/supabase/cliente";
import type { Database } from "@/servidor/supabase/tipos";

import { enDolares, fechaDelInstante, montoGuardado } from "./cifras";
import { COMO_SE_DICE } from "./estados";
import estilos from "./facturas.module.css";

export const metadata: Metadata = { title: "Facturas · Facturación CR" };

export default function PaginaFacturas() {
  return (
    <Pagina
      titulo="Facturas"
      descripcion="Sus borradores y las facturas que ya emitió"
    >
      <Suspense
        fallback={<p className={estilos.texto}>Cargando las facturas…</p>}
      >
        <ListaDeFacturas />
      </Suspense>
    </Pagina>
  );
}

// Los borradores van arriba, que son los que esperan algo; después, la última emitida. Un
// borrador no guarda montos (decisión 0019): su total sale de sus líneas.
function consultar(supabase: SupabaseClient<Database>) {
  return supabase
    .from("comprobantes")
    .select(
      `id, estado, consecutivo, fecha_emision, receptor_nombre, total_comprobante::text,
       cliente:clientes(nombre),
       lineas:lineas_comprobante(cantidad::text, precio_unitario::text, codigo_tarifa)`,
    )
    .order("fecha_emision", { ascending: false, nullsFirst: true })
    .order("creado_en", { ascending: false });
}

type FacturaDeLaLista = NonNullable<
  Awaited<ReturnType<typeof consultar>>["data"]
>[number];

// Lee las facturas en cada solicitud; por eso va dentro de <Suspense>.
async function ListaDeFacturas() {
  const { supabase } = await clienteConSesion();

  // Las políticas RLS dejan ver solo las facturas del emisor propio: no hace falta filtrar.
  const { data: facturas, error, status } = await consultar(supabase);
  if (error) {
    registrarError("No se pudieron leer las facturas", {
      codigo: codigoDeLectura(error, status),
    });
    return (
      <Aviso>
        No se pudieron cargar las facturas. Recargue la página en un momento.
      </Aviso>
    );
  }

  if (facturas.length === 0) {
    return (
      <Vacio titulo="Todavía no hay facturas">
        <p>
          Elija un cliente y lo que le factura. Puede guardar la factura como
          borrador y emitirla después.
        </p>
        <EnlaceBoton href="/facturas/nueva" variante="principal">
          Nueva factura
        </EnlaceBoton>
      </Vacio>
    );
  }

  return (
    <Listado
      resumen={
        facturas.length === 1 ? "1 factura" : `${facturas.length} facturas`
      }
      accion={
        <EnlaceBoton href="/facturas/nueva" variante="principal">
          Nueva factura
        </EnlaceBoton>
      }
    >
      <Tabla titulo="Facturas">
        <thead>
          <tr>
            <th>Cliente</th>
            <th>Número</th>
            <th>Fecha</th>
            <th>Estado</th>
            <th data-alinear="derecha">Total</th>
          </tr>
        </thead>
        <tbody>
          {facturas.map((factura) => (
            <FilaDeFactura key={factura.id} factura={factura} />
          ))}
        </tbody>
      </Tabla>
    </Listado>
  );
}

function FilaDeFactura({ factura }: { factura: FacturaDeLaLista }) {
  const { id, consecutivo, fecha_emision, receptor_nombre, cliente } = factura;
  const { tono, texto } = COMO_SE_DICE[factura.estado as EstadoDelComprobante];
  return (
    <Fila>
      <Celda>
        <Link href={`/facturas/${id}`}>
          {/* El nombre con que se emitió, aunque el cliente cambie después. */}
          {receptor_nombre ?? cliente.nombre}
        </Link>
      </Celda>
      {consecutivo ? (
        <Celda etiqueta="Número">
          {partirConsecutivo(consecutivo)?.numero}
        </Celda>
      ) : (
        <Celda>Sin número</Celda>
      )}
      {fecha_emision ? (
        <Celda etiqueta="Fecha">{fechaDelInstante(fecha_emision)}</Celda>
      ) : (
        <Celda>Sin emitir</Celda>
      )}
      <Celda etiqueta="Estado">
        <Estado tono={tono}>{texto}</Estado>
      </Celda>
      <Celda cifra>{totalDe(factura)}</Celda>
    </Fila>
  );
}

function totalDe({
  total_comprobante,
  lineas,
}: FacturaDeLaLista): string | null {
  if (total_comprobante) {
    return enDolares(montoGuardado(total_comprobante));
  }
  const calculo = calcularFactura(lineas);
  return calculo.ok ? enDolares(calculo.resumen.totalComprobante) : null;
}
