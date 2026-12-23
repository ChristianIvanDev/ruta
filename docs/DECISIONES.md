# Decisiones

## Se mandan acciones, no el estado
El teléfono envía «la entregué a Rosa», no «esta es la entrega completa». Si mandara el estado, borraría lo que la oficina cambió mientras tanto, por ejemplo una dirección corregida. **Descarté** «gana el último que escribe», que pierde datos sin avisar, y los CRDT, que resuelven solos conflictos que aquí debe decidir una persona.

## Lo que se ve es la suma de dos cosas
El teléfono guarda aparte la última copia del servidor y lo pendiente. La pantalla las suma. Recibir cambios nunca pisa el trabajo del chofer, y deshacer es borrar un pendiente.

## Identificador por acción
Cada acción nace con un identificador. El servidor guarda qué contestó y, si llega otra vez, repite la respuesta. Así el teléfono puede insistir sin miedo, que es lo único seguro cuando no se sabe si algo llegó. El mismo identificador con otro contenido se rechaza.

## La calle manda sobre la oficina
Una mercancía entregada no se «desentrega» porque alguien la canceló en la computadora. Se registra y se marca para revisión. En cambio, si el chofer no pudo entregarla y la oficina ya la había cancelado o reasignado, se respeta a la oficina.

## Número que crece, no la hora
Los cambios se piden «después del número 57». Los relojes de los teléfonos se atrasan, se adelantan y cambian de huso; un contador no.

## La foto va primero y se llama por su contenido
Su nombre es su huella SHA-256: si se corta y se repite, es la misma, y si llega dañada, no coincide. La entrega se manda cuando la foto ya está. El servidor exige que la haya subido ese mismo chofer.

## Cuándo se puede deshacer
Hay cinco segundos antes de enviar, y todo el tiempo mientras no haya señal. En cuanto se intenta mandar ya no se puede, aunque no llegue respuesta: pudo haber llegado. Por eso el teléfono pregunta primero si el servidor contesta y solo entonces compromete la entrega. **Costo:** una petición más por envío.

## SQLite síncrono
Las transacciones no pueden quedar abiertas esperando a la red, porque el código no lo permite. Se usa `synchronous = full`: es más lento, pero lo guardado sobrevive a que se apague el teléfono.

## El mismo código en tres lugares
El núcleo solo pide tres funciones de SQLite. Las cumplen expo-sqlite en el teléfono, node:sqlite en el servidor y sql.js en la demostración. La demostración no puede mentir: si la sincronización se rompe, se rompe ahí también.

## Hono en vez de Express
Usa los `Request` y `Response` del estándar, así que la API corre sin cambios dentro del navegador.

## Dependencias corregidas a mano
Expo y react-native-svg traen versiones de `plist`, `minimatch`, `css-what` y `domutils` con alertas conocidas. No llegan a la aplicación, pero `package.json` fuerza las corregidas para que `npm audit` siga sirviendo de alarma.
