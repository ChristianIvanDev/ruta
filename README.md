# Ruta

El chofer cierra sus entregas con foto y firma aunque no haya señal, y todo se sincroniza después sin duplicarse ni perderse. Hecho en React Native con SQLite.

**[Corta la señal en tu navegador](https://christianivandev.github.io/ruta/)** · [Instalador para Android](https://github.com/ChristianIvanDev/ruta/releases/latest)

![Teléfono y oficina cambiaron las mismas señas: el chofer elige cuáles se quedan](docs/demo.png)

> **Es un proyecto de estudio.** No sustituye a la remisión ni a la carta porte, y la firma es un dibujo, no una firma electrónica.

## Qué hace

- El chofer ve su ruta, abre la dirección en el mapa y cierra cada entrega con foto, nombre y firma, o con el motivo por el que no se pudo.
- Todo se guarda primero en el teléfono. La red solo decide cuándo se envía.
- La oficina asigna, reasigna y cancela mediante una API, y revisa los casos dudosos con su historial completo.

## Qué pasa cuando algo sale mal

| Situación | Resultado |
| --- | --- |
| No hay señal | Queda en el teléfono y se envía sola al volver |
| El servidor la recibió, pero se perdió la respuesta | Se reenvía con el mismo identificador y no se aplica otra vez |
| La aplicación se cierra a la mitad | La foto y la entrega se guardan juntas: quedan las dos o ninguna |
| La oficina la canceló, pero ya se había entregado | Cuenta lo que pasó en la calle y la oficina la revisa |
| Se la dieron a otro chofer y la cierran los dos | No se pisa la primera. La evidencia de ambos queda en el historial |
| El chofer y la oficina cambian las mismas señas | El teléfono muestra las dos y el chofer elige |
| El wifi de un hotel contesta con su propia página | Se trata como falta de señal |
| Se pierde el teléfono | La oficina le quita el acceso. Lo que no se había enviado sí se pierde |

## Cómo se comprobó

- **Jornadas al azar:** dos choferes y una oficina trabajan mientras la red falla de seis maneras y la aplicación muere a media petición. Al final, el teléfono y la oficina deben ver lo mismo, nada se aplica dos veces y nada se pierde. Corrí 3,000 seguidas sin una diferencia.
- **Defensas quitadas a propósito:** quité 52, una por una. Al principio 7 pasaron sin que ninguna prueba lo notara, así que reforcé esas pruebas. Ahora detectan las 52.
- **En Android:** GitHub Actions compila el instalador, lo abre en un teléfono virtual y repite lo principal: toma la foto, firma, corta la señal, cierra la aplicación a la fuerza y comprueba que se envíe una sola vez.

![En Android: firma, entrega guardada sin señal y todo enviado](docs/android.png)

La demostración usa las mismas pantallas, la misma sincronización y la misma API que la aplicación. Solo la red y la cámara son simuladas.

## Probarlo en tu computadora

Necesitas Node 24.

```bash
npm ci
npm test
npm run demo                                   # la demostración
RUTA_CLAVE=una-clave-de-24-letras-o-mas npm run api
```

Con la API corriendo, la oficina da de alta a un chofer y pide su código para ligar el teléfono:

```bash
curl -X POST localhost:8787/oficina/choferes -H "Authorization: Bearer $RUTA_CLAVE" -d '{"nombre":"Ana"}'
curl -X POST localhost:8787/oficina/choferes/ID/codigo -H "Authorization: Bearer $RUTA_CLAVE"
```

Para compilar la aplicación con el SDK de Android: `npm run android`. La aplicación solo acepta servidores con https; para probar en el mismo teléfono también acepta `http://localhost`.

## Límites

- Una sola clave para toda la oficina, sin cuentas por persona.
- La base del servidor es un archivo de SQLite: sirve para una empresa pequeña en una sola máquina.
- La base del teléfono no está cifrada por la aplicación; depende del cifrado del propio teléfono. La ficha de acceso sí va en el almacén seguro.
- La hora de cada entrega es la del teléfono. El servidor guarda además cuándo la recibió.
- Solo Android, probada en un Android 14 virtual y no en un teléfono físico. Publicarla en una tienda cuesta, así que no está en ninguna.
- El instalador lleva la llave de prueba de React Native, que es pública. Para repartirlo, compílalo con la tuya.
- No borra entregas antiguas. Quien la use debe fijar cuánto tiempo guarda fotos y firmas, que son datos personales, y tener su aviso de privacidad.

Las decisiones y sus razones están en [docs/DECISIONES.md](docs/DECISIONES.md).

## In English

Ruta is a delivery app for drivers who lose signal. Each delivery is closed with a photo and a signature, saved in SQLite on the phone first, and synced later. Retries never apply twice, conflicts are never resolved silently, and what happened on the street outranks what the office cancelled. The [demo](https://christianivandev.github.io/ruta/) runs the real screens, sync engine and API in your browser. Built with React Native (Expo), SQLite, TypeScript and Hono. It is a study project.

## Licencia

MIT
