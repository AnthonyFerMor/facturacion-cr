import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";

import PaginaEntrar from "./page";

// /auth/confirmar manda a /entrar?error=enlace cuando el enlace del correo venció
// o ya se usó. Sin el aviso, la persona vuelve a la pantalla de entrada sin saber
// por qué no entró. Con error=sin-comprobar el enlace puede seguir sirviendo: decir
// que venció sería falso.

const AVISO = "Ese enlace venció o ya se usó. Pida uno nuevo.";
const AVISO_SIN_COMPROBAR =
  "No se pudo comprobar el enlace. Vuelva a abrirlo en un momento.";

// pedirEnlace habla con Supabase; acá solo importa lo que la pantalla muestra al abrir.
vi.mock("@/servidor/sesion", () => ({ pedirEnlace: vi.fn() }));

/** El HTML de /entrar con esos parámetros, ya resuelto lo que espera dentro de <Suspense>. */
async function renderizarEntrar(parametros: Record<string, string>) {
  const { prelude } = await prerender(
    <PaginaEntrar
      params={Promise.resolve({})}
      searchParams={Promise.resolve(parametros)}
    />,
  );
  return new Response(prelude).text();
}

/** El texto de los elementos con role="alert" que trae la pantalla, sin su marcado. */
function alertas(html: string) {
  return Array.from(
    html.matchAll(/<p [^>]*role="alert"[^>]*>(.*?)<\/p>/g),
    ([, contenido]) => contenido.replace(/<[^>]*>/g, ""),
  );
}

describe("pantalla de entrar", () => {
  it("con error=enlace, avisa que el enlace venció", async () => {
    const html = await renderizarEntrar({ error: "enlace" });

    expect(alertas(html)).toEqual([AVISO]);
  });

  it("con error=sin-comprobar, pide volver a abrir el enlace", async () => {
    const html = await renderizarEntrar({ error: "sin-comprobar" });

    expect(alertas(html)).toEqual([AVISO_SIN_COMPROBAR]);
  });

  it("sin el parámetro, no muestra el aviso", async () => {
    const html = await renderizarEntrar({});

    expect(alertas(html)).toEqual([]);
    expect(html).not.toContain(AVISO);
  });

  it("con otro valor de error, no muestra el aviso", async () => {
    const html = await renderizarEntrar({ error: "sesion" });

    expect(alertas(html)).toEqual([]);
    expect(html).not.toContain(AVISO);
  });
});
