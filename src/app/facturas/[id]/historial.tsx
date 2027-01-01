import type { SupabaseClient } from "@supabase/supabase-js";

import { Aviso } from "@/componentes/aviso";
import { leerBitacora } from "@/servidor/comprobantes/bitacora";
import type { Database } from "@/servidor/supabase/tipos";

import { momentoDelInstante } from "../cifras";
import { eventoEnTexto } from "../estados";
import estilos from "../facturas.module.css";

/** La línea de tiempo de una factura, como está en su bitácora (decisión 0008). */
export async function Historial({
  supabase,
  id,
}: {
  supabase: SupabaseClient<Database>;
  id: string;
}) {
  const eventos = await leerBitacora(supabase, id);
  return (
    <section className={estilos.tarjeta}>
      <h2 className={estilos.tituloDeTarjeta}>Historial</h2>
      {eventos ? (
        <ol className={estilos.historial}>
          {eventos.map((evento) => (
            <li key={evento.id} className={estilos.evento}>
              <time className={estilos.momento} dateTime={evento.creado_en}>
                {momentoDelInstante(evento.creado_en)}
              </time>
              <div>
                <p>{eventoEnTexto(evento.tipo, evento.resultado)}</p>
                {/* Puede ser texto de Hacienda: va como texto, nunca como HTML. */}
                {evento.detalle ? (
                  <p className={estilos.deAfuera}>{evento.detalle}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <Aviso>
          No se pudo cargar el historial. Recargue la página en un momento.
        </Aviso>
      )}
    </section>
  );
}
