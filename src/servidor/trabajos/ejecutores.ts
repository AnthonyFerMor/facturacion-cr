import { consultar } from "./consultar";
import { enviar } from "./enviar";
import type { Ejecutor } from "./procesador";

/** El ejecutor de cada tipo de trabajo. */
export const EJECUTORES: Readonly<Record<string, Ejecutor>> = {
  enviar,
  consultar,
};
