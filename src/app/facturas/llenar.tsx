import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";

import { Aviso } from "@/componentes/aviso";
import { EnlaceBoton } from "@/componentes/boton";
import { PorVisita } from "@/componentes/por-visita";
import { Vacio } from "@/componentes/vacio";
import { EXTRANJERO_NO_DOMICILIADO } from "@/dominio/identificacion";
import { aTexto } from "@/dominio/montos";
import type { ValoresDelBorrador } from "@/servidor/comprobantes/esquema";
import { codigoDeLectura, registrarError } from "@/servidor/registro";
import type { Database } from "@/servidor/supabase/tipos";
import { tipoDeCambioDelDia } from "@/servidor/tipo-de-cambio/tipo-de-cambio";

import type { CambioDeHoy } from "./equivalente";
import estilos from "./facturas.module.css";
import { FormularioFactura } from "./formulario";

type Cliente = SupabaseClient<Database>;

/** Lo que se elige en una factura. Las políticas RLS dejan ver solo lo propio. */
function consultar(supabase: Cliente) {
  return Promise.all([
    supabase
      .from("emisores")
      .select(
        "nombre, tipo_identificacion, numero_identificacion, correo, codigo_postal, otras_senas, actividad_economica, sucursal, terminal, ambiente",
      )
      .maybeSingle(),
    supabase
      .from("clientes")
      .select(
        "id, nombre, tipo_identificacion, numero_identificacion, correo, otras_senas",
      )
      // La factura de exportación solo se le hace a un cliente del exterior.
      .eq("tipo_identificacion", EXTRANJERO_NO_DOMICILIADO.codigo)
      .order("nombre"),
    // La factura de exportación va en dólares (decisión 0013).
    supabase
      .from("servicios")
      .select("id, codigo_cabys, detalle, unidad_medida, precio_unitario")
      .eq("moneda", "USD")
      .order("detalle"),
  ]);
}

/** El tipo de cambio de hoy, o `null` si no se consiguió: sin él igual se llena la factura. */
async function cambioDeHoy(supabase: Cliente): Promise<CambioDeHoy | null> {
  try {
    const hoy = await tipoDeCambioDelDia(supabase, new Date());
    if (!hoy.ok) {
      return null;
    }
    const { dia, venta, fuente } = hoy.tipoDeCambio;
    return { dia, venta: aTexto(venta), fuente };
  } catch {
    // Lanza si falta la llave de servicio, con la que se guarda el de Hacienda.
    registrarError("No se pudo consultar el tipo de cambio", {
      codigo: "configuracion",
    });
    return null;
  }
}

/**
 * El formulario de una factura con los clientes y los servicios que se pueden elegir. Si
 * todavía no hay con qué hacerla, dice qué guardar antes.
 */
export async function LlenarFactura({
  supabase,
  id,
  inicial,
}: {
  supabase: Cliente;
  /** Sin `id`, la factura es nueva. */
  id?: string;
  inicial: ValoresDelBorrador;
}) {
  const [emisor, clientes, servicios] = await consultar(supabase);
  if (emisor.error || clientes.error || servicios.error) {
    const lecturas = [
      ["No se pudo leer el emisor", emisor],
      ["No se pudieron leer los clientes", clientes],
      ["No se pudieron leer los servicios", servicios],
    ] as const;
    for (const [mensaje, { error, status }] of lecturas) {
      if (error) {
        registrarError(mensaje, { codigo: codigoDeLectura(error, status) });
      }
    }
    return (
      <Aviso>No se pudo cargar la página. Recárguela en un momento.</Aviso>
    );
  }
  if (!emisor.data) {
    return (
      <p className={estilos.texto}>
        Antes de hacer una factura, complete los datos del emisor.{" "}
        <Link href="/emisor">Crear el emisor</Link>
      </p>
    );
  }
  // Un borrador ya tiene su cliente y sus líneas, aunque el servicio cambie de moneda.
  if (!id && (clientes.data.length === 0 || servicios.data.length === 0)) {
    return (
      <FaltaConQue
        cliente={clientes.data.length === 0}
        servicio={servicios.data.length === 0}
      />
    );
  }

  return (
    <PorVisita>
      <FormularioFactura
        id={id}
        inicial={inicial}
        emisor={emisor.data}
        clientes={clientes.data}
        servicios={servicios.data}
        // No se espera: Hacienda puede tardar cinco segundos y el formulario ya sirve.
        cambio={cambioDeHoy(supabase)}
      />
    </PorVisita>
  );
}

/** Una factura sale de un cliente y de un servicio en dólares: dice cuál falta guardar. */
function FaltaConQue({
  cliente,
  servicio,
}: {
  cliente: boolean;
  servicio: boolean;
}) {
  const faltan = [
    cliente && "un cliente del exterior",
    servicio && "un servicio en dólares",
  ].filter(Boolean);
  return (
    <Vacio titulo="Todavía no hay con qué hacer una factura">
      <p>
        Falta guardar {faltan.join(" y ")}. Queda en su lista para las
        siguientes facturas.
      </p>
      <div className={estilos.botones}>
        {cliente ? (
          <EnlaceBoton href="/clientes/nuevo" variante="principal">
            Nuevo cliente
          </EnlaceBoton>
        ) : null}
        {servicio ? (
          <EnlaceBoton
            href="/servicios/nuevo"
            variante={cliente ? "secundario" : "principal"}
          >
            Nuevo servicio
          </EnlaceBoton>
        ) : null}
      </div>
    </Vacio>
  );
}
