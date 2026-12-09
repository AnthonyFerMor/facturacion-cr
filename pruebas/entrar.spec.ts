import { expect, test } from "@playwright/test";

// /auth/confirmar manda a esta dirección cuando el enlace del correo venció o ya
// se usó.
const DESPUES_DE_UN_ENLACE_VENCIDO = "/entrar?error=enlace";
const AVISO = "Ese enlace venció o ya se usó. Pida uno nuevo.";

test("el aviso de enlace vencido acompaña solo al primer pedido de enlace", async ({
  page: pagina,
}) => {
  await pagina.goto(DESPUES_DE_UN_ENLACE_VENCIDO);
  // El anunciador de rutas de Next.js también tiene role="alert": se busca por el texto.
  const aviso = pagina.getByRole("alert").filter({ hasText: AVISO });
  await expect(aviso).toBeVisible();

  await pagina
    .getByLabel("Correo")
    .fill(`enlace-vencido-${Date.now()}@ejemplo.test`);
  await pagina.getByRole("button", { name: "Enviar enlace" }).click();
  await expect(
    pagina.getByRole("heading", { name: "Revise su correo" }),
  ).toBeVisible();

  await pagina.getByRole("button", { name: "Usar otro correo" }).click();
  await expect(
    pagina.getByRole("heading", { level: 1, name: "Entrar", exact: true }),
  ).toBeVisible();
  // La dirección sigue con error=enlace: el aviso lo quita el formulario, no la URL.
  await expect(pagina).toHaveURL(DESPUES_DE_UN_ENLACE_VENCIDO);
  await expect(aviso).toHaveCount(0);
});
