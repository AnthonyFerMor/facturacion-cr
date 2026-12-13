import estilos from "./marca.module.css";

/** El nombre de la app con su símbolo: cuatro óvalos girados, el sello en su forma más simple. */
export function Marca() {
  return (
    <span className={estilos.marca}>
      <svg
        className={estilos.simbolo}
        viewBox="0 0 32 32"
        aria-hidden="true"
        focusable="false"
      >
        <rect width="32" height="32" rx="8" />
        <g transform="translate(16 16)">
          <ellipse rx="10.5" ry="4.5" />
          <ellipse rx="10.5" ry="4.5" transform="rotate(45)" />
          <ellipse rx="10.5" ry="4.5" transform="rotate(90)" />
          <ellipse rx="10.5" ry="4.5" transform="rotate(135)" />
        </g>
      </svg>
      Facturación CR
    </span>
  );
}
