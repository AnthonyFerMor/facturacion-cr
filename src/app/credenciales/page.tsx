import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Aviso } from "@/componentes/aviso";
import { Pagina } from "@/componentes/pagina";
import { PorVisita } from "@/componentes/por-visita";
import { codigoDeLectura, registrarError } from "@/servidor/registro";
import { crearClienteSupabase } from "@/servidor/supabase/cliente";

import estilos from "./credenciales.module.css";
import { FormularioCredenciales } from "./formulario";

export const metadata: Metadata = {
  title: "Credenciales de Hacienda · Facturación CR",
};

export default function PaginaCredenciales() {
  return (
    <Pagina
      titulo="Credenciales de Hacienda"
      descripcion="Con ellas se firman y se envían las facturas. Se guardan cifradas y no se vuelven a mostrar"
    >
      <Suspense fallback={<p className={estilos.texto}>Cargando…</p>}>
        <EmisorDeLasCredenciales />
      </Suspense>
    </Pagina>
  );
}

// Lee el emisor en cada solicitud; por eso va dentro de <Suspense>.
async function EmisorDeLasCredenciales() {
  const supabase = await crearClienteSupabase();
  const { data: sesion } = await supabase.auth.getClaims();
  if (!sesion) {
    redirect("/entrar");
  }

  // Las políticas RLS dejan ver solo el emisor propio: no hace falta filtrar.
  const {
    data: emisor,
    error,
    status,
  } = await supabase.from("emisores").select("ambiente").maybeSingle();
  if (error) {
    registrarError("No se pudo leer el emisor", {
      codigo: codigoDeLectura(error, status),
    });
    return (
      <Aviso>
        No se pudo cargar el emisor. Recargue la página en un momento.
      </Aviso>
    );
  }
  if (!emisor) {
    return (
      <p className={estilos.texto}>
        Las credenciales son del emisor.{" "}
        <Link href="/emisor">Complete primero los datos del emisor</Link>.
      </p>
    );
  }

  return (
    <PorVisita>
      <FormularioCredenciales ambiente={emisor.ambiente} />
    </PorVisita>
  );
}
