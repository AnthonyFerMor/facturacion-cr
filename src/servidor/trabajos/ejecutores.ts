import type { Ejecutor } from "./procesador";

/**
 * El ejecutor de cada tipo de trabajo. Todavía no hay ninguno: `enviar` y `consultar`
 * llegan con el envío a Hacienda.
 */
export const EJECUTORES: Readonly<Record<string, Ejecutor>> = {};
