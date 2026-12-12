# 0017. Tipo de cambio: uno por día, y el manual vale solo para su emisor

Fecha: 2026-12-12. Estado: aceptada.

## Contexto

Para una factura en dólares, el Anexo pide el tipo de cambio de venta de referencia del BCCR. La API pública de Hacienda lo da en `/indicadores/tc/dolar`, sin parámetros. El 12 de diciembre de 2026 contestó esto:

```json
{
  "venta": { "fecha": "2026-12-12", "valor": 445.67 },
  "compra": { "fecha": "2026-12-12", "valor": 439.93 }
}
```

Dos cosas complican usarlo:

- Hacienda bloquea la IP diez minutos si se pasa el límite de solicitudes, y en Vercel la IP se comparte. La API también se cae: ese mismo día, `/indicadores/tc/dolar/historico` contestó 503.
- La respuesta trae su propia fecha y la documentación no dice a qué hora cambia ni qué da un domingo o un feriado.

## Decisión

- La tabla `tipos_cambio` guarda el de Hacienda una vez por día y sin emisor: es el mismo para todos. Solo lo escribe el servidor, con la llave de servicio, y nadie lo cambia después.
- Si Hacienda no responde, la persona escribe la venta a mano. Queda con la fuente `manual` y con su emisor, y las políticas RLS no dejan que otro lo vea. Puede corregirlo el mismo día.
- El día es el de Costa Rica y sale de `dominio/fechas`. Si la respuesta trae otra fecha, no se guarda ni se usa, y la persona lo escribe a mano.
- Orden de búsqueda: el de Hacienda guardado, el manual del emisor y, si no hay ninguno, la API. Con uno manual no se vuelve a consultar ese día.
- Cero, un negativo o más de cinco decimales se rechazan, vengan de la API o de la persona.

## Alternativas descartadas

- Un tipo de cambio manual para todos: una persona cambiaría las facturas de las demás, y en la demo entra cualquiera.
- Guardar el manual solo en la factura: con Hacienda caída habría que escribirlo en cada una, y cada intento esperaría los cinco segundos de la consulta.
- Usar el del día anterior si falta el de hoy: el Anexo pide el de referencia, y nadie se enteraría de que la factura lleva otro.
- Pedirlo cada mañana con pg_cron: suma un trabajo, y si falla hace falta igual el camino de la consulta.

## Consecuencias

Dos personas que abren la primera factura del día a la vez pueden hacer dos consultas. Queda una sola fila.

Si Hacienda vuelve a responder después de que alguien escribió el suyo, esa persona sigue con el manual hasta que otra consulta guarde el oficial. La pantalla tiene que mostrar cuál se usa.

La factura guarda su propia copia al emitirse, así que corregir el manual no cambia una factura ya emitida.
