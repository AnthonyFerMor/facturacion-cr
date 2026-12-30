import estilos from "./numero-partido.module.css";

export type Parte = {
  /** Sin dígitos todavía, queda un renglón en blanco. */
  digitos?: string;
  nombre: string;
  /** La parte que dice qué tipo de comprobante es va en tinta. */
  destacada?: boolean;
};

/**
 * Un número oficial partido en sus partes, cada una con su nombre debajo, para
 * que se lea qué dice cada grupo de dígitos.
 */
export function NumeroPartido({
  titulo,
  partes,
}: {
  titulo: string;
  partes: Parte[];
}) {
  return (
    <div className={estilos.numero}>
      <p className={estilos.titulo}>{titulo}</p>
      <dl className={estilos.partes}>
        {partes.map((parte) => (
          <div
            key={parte.nombre}
            className={estilos.parte}
            data-destacada={parte.destacada || undefined}
          >
            <dt className={estilos.nombre}>{parte.nombre}</dt>
            <dd className={estilos.digitos}>
              {parte.digitos ?? <span className={estilos.falta} />}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
