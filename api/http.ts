/** Las rutas. Usa Request y Response, así que corre igual en Node y dentro de la demostración. */
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { esHuella, leerOperacion, LOTE, MAXIMO_FOTO } from '../nucleo/modelo.ts';
import { NoSePuede, type Edicion, type Nueva, type Servicio } from './servicio.ts';

interface Opciones {
  claveOficina: string;
  /** De dónde viene la petición, para el tope de intentos. */
  red?: (c: Context) => string;
  ahora?: () => number;
}

const iguales = (a: string, b: string): boolean => {
  const [x, y] = [sha256(utf8ToBytes(a)), sha256(utf8ToBytes(b))];
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i]! ^ y[i]!;
  return d === 0;
};

const malo = (mensaje: string, estado: 400 | 401 | 404 | 409 | 415 | 422 | 429 = 400) => new HTTPException(estado, { message: mensaje });

export function crearHttp(servicio: Servicio, { claveOficina, red = () => '', ahora = Date.now }: Opciones) {
  if (claveOficina.length < 24) throw new Error('La clave de la oficina debe tener al menos 24 caracteres.');
  const app = new Hono<{ Variables: { chofer: string } }>();

  app.use(async (c, sigue) => {
    await sigue();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Cache-Control', 'no-store');
    c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  });
  app.onError((e, c) => {
    if (e instanceof HTTPException) return c.json({ error: e.message }, e.status);
    if (e instanceof NoSePuede) return c.json({ error: e.message }, 409);
    console.error(e);
    return c.json({ error: 'Error del servidor.' }, 500);
  });
  app.notFound((c) => c.json({ error: 'No existe.' }, 404));

  const cuerpo = async (c: Context): Promise<Record<string, unknown>> => {
    const v: unknown = await c.req.json().catch(() => null);
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw malo('Se esperaba un objeto JSON.');
    return v as Record<string, unknown>;
  };
  const ficha = (c: Context): string => c.req.header('Authorization')?.match(/^Bearer (\S{1,200})$/)?.[1] ?? '';

  // --- Ligar el teléfono ---

  const intentos = new Map<string, { n: number; hasta: number }>();
  app.post('/vincular', bodyLimit({ maxSize: 1_000 }), async (c) => {
    const [t, quien] = [ahora(), red(c)];
    for (const [k, v] of intentos) if (v.hasta <= t) intentos.delete(k);
    const v = intentos.get(quien) ?? { n: 0, hasta: t + 600_000 };
    intentos.set(quien, { ...v, n: v.n + 1 });
    if (v.n >= 10) throw malo('Demasiados intentos. Espera 10 minutos.', 429);
    const { codigo } = await cuerpo(c);
    const r = typeof codigo === 'string' && codigo.length <= 30 ? servicio.vincular(codigo) : null;
    if (!r) throw malo('Ese código no sirve o ya venció.', 401);
    return c.json(r);
  });

  // --- Chofer ---

  const soloChofer = async (c: Context<{ Variables: { chofer: string } }>, sigue: () => Promise<void>) => {
    const chofer = servicio.choferDe(ficha(c));
    if (!chofer) throw malo('Este teléfono no tiene acceso.', 401);
    c.set('chofer', chofer);
    await sigue();
  };

  app.put('/fotos/:huella', soloChofer, bodyLimit({ maxSize: MAXIMO_FOTO }), async (c) => {
    const huella = c.req.param('huella');
    const datos = new Uint8Array(await c.req.arrayBuffer());
    if (datos[0] !== 0xff || datos[1] !== 0xd8 || datos[2] !== 0xff) throw malo('Solo se aceptan fotos JPEG.', 415);
    if (!esHuella(huella) || !servicio.guardarFoto(c.get('chofer'), huella, datos)) throw malo('La foto llegó incompleta.', 400);
    return c.body(null, 204);
  });

  app.post('/sync', soloChofer, bodyLimit({ maxSize: 2_000_000 }), async (c) => {
    const { desde, operaciones } = await cuerpo(c);
    if (!Number.isSafeInteger(desde) || (desde as number) < 0 || !Array.isArray(operaciones) || operaciones.length > LOTE) throw malo('Petición mal hecha.');
    const ops = operaciones.map((o: unknown) => {
      const r = leerOperacion(o);
      return typeof r === 'string' ? { id: String((o as { id?: unknown } | null)?.id).slice(0, 36), mala: r } : r;
    });
    return c.json(servicio.sincronizar(c.get('chofer'), desde as number, ops));
  });

  // --- Oficina ---

  const oficina = new Hono();
  oficina.use(async (c, sigue) => {
    if (!iguales(ficha(c), claveOficina)) throw malo('Clave incorrecta.', 401);
    await sigue();
  });
  oficina.use(bodyLimit({ maxSize: 10_000 }));

  const texto = (v: unknown, campo: string, maximo: number, minimo = 1): string => {
    if (typeof v !== 'string' || v.trim().length < minimo || v.length > maximo) throw malo(`Revisa el campo ${campo}.`);
    return v.trim();
  };
  const orden = (v: unknown): number => {
    if (!Number.isSafeInteger(v) || (v as number) < 0) throw malo('Revisa el campo orden.');
    return v as number;
  };

  oficina.get('/choferes', (c) => c.json(servicio.choferes()));
  oficina.post('/choferes', async (c) => c.json({ id: servicio.crearChofer(texto((await cuerpo(c)).nombre, 'nombre', 80)) }, 201));
  oficina.post('/choferes/:id/codigo', (c) => c.json({ codigo: servicio.codigoPara(c.req.param('id')) }, 201));
  oficina.delete('/choferes/:id/telefonos', (c) => c.json({ cerrados: servicio.desvincular(c.req.param('id')) }));

  oficina.get('/entregas', (c) => c.json(servicio.entregas()));
  oficina.post('/entregas', async (c) => {
    const v = await cuerpo(c);
    const fecha = texto(v.fecha, 'fecha', 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(fecha))) throw malo('Revisa el campo fecha.');
    const nueva: Nueva = {
      fecha, folio: texto(v.folio, 'folio', 40), orden: orden(v.orden), cliente: texto(v.cliente, 'cliente', 120),
      direccion: texto(v.direccion, 'direccion', 300), referencia: texto(v.referencia ?? '', 'referencia', 300, 0), chofer: texto(v.chofer, 'chofer', 36),
    };
    return c.json({ id: servicio.crearEntrega(nueva) }, 201);
  });
  oficina.patch('/entregas/:id', async (c) => {
    const v = await cuerpo(c);
    const e: Edicion = {};
    if ('orden' in v) e.orden = orden(v.orden);
    if ('cliente' in v) e.cliente = texto(v.cliente, 'cliente', 120);
    if ('direccion' in v) e.direccion = texto(v.direccion, 'direccion', 300);
    if ('referencia' in v) e.referencia = texto(v.referencia, 'referencia', 300, 0);
    if ('chofer' in v) e.chofer = texto(v.chofer, 'chofer', 36);
    if (v.cancelada === true) e.cancelada = true;
    if (v.reabrir === true) e.reabrir = true;
    if (!Object.keys(e).length) throw malo('No hay nada que cambiar.');
    servicio.editar(c.req.param('id'), e);
    return c.body(null, 204);
  });
  oficina.get('/entregas/:id/historial', (c) => c.json(servicio.historial(c.req.param('id'))));
  oficina.post('/entregas/:id/revisada', (c) => {
    servicio.marcarRevisada(c.req.param('id'));
    return c.body(null, 204);
  });
  oficina.get('/fotos/:huella', (c) => {
    const f = servicio.foto(c.req.param('huella'));
    if (!f) throw malo('No existe.', 404);
    return c.body(new Uint8Array(f), 200, { 'Content-Type': 'image/jpeg' });
  });
  app.route('/oficina', oficina);

  return app;
}
