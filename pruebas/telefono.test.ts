import { expect, test, vi } from 'vitest';
import { abrirSqlite } from '../api/sqlite.ts';
import { Ritmo } from '../nucleo/ritmo.ts';
import { espera, Telefono, type Fin, type Pedir } from '../nucleo/telefono.ts';
import { FIRMA, foto, montar } from './apoyo.ts';

async function listo(pedir?: (directo: Pedir) => Pedir) {
  const m = montar();
  const ana = m.chofer('Ana');
  const id = m.entrega(ana.id);
  const { t, base } = m.telefono(pedir?.(m.directo));
  await m.telefono().t.sincronizar(ana.ficha);
  return { ...m, ana, id, t, tb: base, una: () => t.entregas().find((e) => e.id === id)!, enOficina: () => m.servicio.entregas().find((e) => e.id === id)! };
}

test('se trabaja sin señal y llega todo al volver', async () => {
  let senal = true;
  const x = await listo((d) => (r, i) => (senal ? d(r, i) : Promise.reject(new Error('sin red'))));
  expect(await x.t.sincronizar(x.ana.ficha)).toBe('al_dia');
  senal = false;
  x.t.entregar(x.id, 'Luis', FIRMA, foto(1));
  expect(x.una()).toMatchObject({ estado: 'entregada', recibe: 'Luis', porEnviar: 1 });
  expect(await x.t.sincronizar(x.ana.ficha)).toBe('sin_senal');
  expect(x.enOficina().estado).toBe('pendiente');
  senal = true;
  expect(await x.t.sincronizar(x.ana.ficha)).toBe('al_dia');
  expect(x.enOficina()).toMatchObject({ estado: 'entregada', recibe: 'Luis', firma: FIRMA });
  expect(x.servicio.foto(x.enOficina().foto!)).toEqual(foto(1));
  expect(x.una().porEnviar).toBe(0);
  expect(x.tb.filas('select 1 from foto')).toEqual([]);
});

test('si se pierde la respuesta, repetir no duplica', async () => {
  let perder = false;
  const x = await listo((d) => async (r, i) => {
    const res = await d(r, i);
    if (perder && r === '/sync') throw new Error('se cortó');
    return res;
  });
  await x.t.sincronizar(x.ana.ficha);
  x.t.entregar(x.id, 'Luis', FIRMA, foto(1));
  perder = true;
  for (let i = 0; i < 3; i++) expect(await x.t.sincronizar(x.ana.ficha)).toBe('sin_senal');
  perder = false;
  expect(await x.t.sincronizar(x.ana.ficha)).toBe('al_dia');
  expect(x.t.avisos()).toEqual([]);
  expect(x.servicio.historial(x.id).map((h) => h.que)).toEqual(['crear', 'entregar']);
});

test('el wifi de un hotel que contesta 200 a todo no engaña al teléfono', async () => {
  let hotel = false;
  const x = await listo((d) => (r, i) => (hotel ? Promise.resolve(new Response('<html>Bienvenido</html>', { status: 200 })) : d(r, i)));
  await x.t.sincronizar(x.ana.ficha);
  x.t.entregar(x.id, 'Luis', FIRMA, foto(1));
  hotel = true;
  expect(await x.t.sincronizar(x.ana.ficha)).toBe('sin_senal');
  hotel = false;
  expect(await x.t.sincronizar(x.ana.ficha)).toBe('al_dia');
  expect(x.t.avisos()).toEqual([]);
  expect(x.enOficina().estado).toBe('entregada');
});

test('una respuesta a la que le faltan resultados no pierde nada ni se cicla', async () => {
  let mutilar = false;
  const x = await listo((d) => async (r, i) => {
    const res = await d(r, i);
    return mutilar && r === '/sync' ? Response.json({ ...(await res.json()), resultados: [] }) : res;
  });
  await x.t.sincronizar(x.ana.ficha);
  x.t.entregar(x.id, 'Luis', FIRMA, foto(1));
  mutilar = true;
  expect(await x.t.sincronizar(x.ana.ficha)).toBe('error_servidor');
  expect(x.t.porEnviar()).toBe(1);
});

test('la oficina cambia la dirección mientras el chofer entrega: quedan las dos cosas', async () => {
  const x = await listo();
  await x.t.sincronizar(x.ana.ficha);
  x.t.entregar(x.id, 'Luis', FIRMA, foto(1));
  x.servicio.editar(x.id, { direccion: 'Calle 2' });
  await x.t.sincronizar(x.ana.ficha);
  expect(x.una()).toMatchObject({ estado: 'entregada', direccion: 'Calle 2' });
});

test('cancelada en la oficina pero ya entregada en la calle: cuenta lo que pasó', async () => {
  const x = await listo();
  await x.t.sincronizar(x.ana.ficha);
  x.t.entregar(x.id, 'Luis', FIRMA, foto(1));
  x.servicio.editar(x.id, { cancelada: true });
  await x.t.sincronizar(x.ana.ficha);
  expect(x.enOficina()).toMatchObject({ estado: 'entregada', revisar: 'cancelada' });
  expect(x.t.avisos()[0]!.resultado).toMatchObject({ paso: 'revisar', causa: 'cancelada' });
  await x.oficina(`/entregas/${x.id}/revisada`, 'POST');
  expect(x.enOficina().revisar).toBeNull();
});

test('reasignada: al primero se le quita, y si ya la había entregado se respeta', async () => {
  const x = await listo();
  const beto = x.chofer('Beto');
  const b = x.telefono().t;
  await x.t.sincronizar(x.ana.ficha);
  x.t.entregar(x.id, 'Luis', FIRMA, foto(1));
  x.servicio.editar(x.id, { chofer: beto.id });
  await b.sincronizar(beto.ficha);
  expect(b.entregas()[0]!.estado).toBe('pendiente');
  await x.t.sincronizar(x.ana.ficha);
  expect(x.t.entregas()).toEqual([]);
  expect(x.t.avisos()[0]!.cliente).toBe('Cliente 1');
  expect(x.enOficina()).toMatchObject({ estado: 'entregada', revisar: 'reasignada' });
  // Beto, sin señal todavía, también la cierra: no se pisa la primera, y su evidencia queda.
  b.entregar(x.id, 'Marta', FIRMA, foto(2));
  await b.sincronizar(beto.ficha);
  expect(x.enOficina()).toMatchObject({ recibe: 'Luis', revisar: 'doble' });
  expect(b.avisos()[0]!.resultado.paso).toBe('doble');
  expect(x.servicio.historial(x.id).at(-1)!.datos).toMatchObject({ recibe: 'Marta', paso: 'doble' });
  expect(b.entregas()[0]).toMatchObject({ estado: 'entregada', recibe: 'Luis' });
});

test('le quitan una entrega y se la regresan', async () => {
  const x = await listo();
  const beto = x.chofer('Beto');
  await x.t.sincronizar(x.ana.ficha);
  x.servicio.editar(x.id, { chofer: beto.id });
  await x.t.sincronizar(x.ana.ficha);
  expect(x.t.entregas()).toEqual([]);
  x.servicio.editar(x.id, { chofer: x.ana.id });
  expect(x.servicio.sincronizar(x.ana.id, 0, []).cambios).toMatchObject([{ quitada: false }]);
  await x.t.sincronizar(x.ana.ficha);
  expect(x.una().estado).toBe('pendiente');
});

test.each([true, false])('dos personas cambian la referencia: se pregunta (con la mía: %s)', async (mia) => {
  const x = await listo();
  await x.t.sincronizar(x.ana.ficha);
  x.t.cambiarReferencia(x.id, 'Portón verde');
  x.servicio.editar(x.id, { referencia: 'Junto a la farmacia' });
  await x.t.sincronizar(x.ana.ficha);
  const [a] = x.t.avisos();
  expect(a!.resultado).toMatchObject({ paso: 'conflicto', actual: 'Junto a la farmacia' });
  expect(x.una().referencia).toBe('Junto a la farmacia');
  x.t.resolver(a!.id, mia);
  await x.t.sincronizar(x.ana.ficha);
  expect(x.enOficina().referencia).toBe(mia ? 'Portón verde' : 'Junto a la farmacia');
  expect(x.t.avisos()).toEqual([]);
});

test('varios cambios seguidos a la referencia no chocan entre sí', async () => {
  const x = await listo();
  await x.t.sincronizar(x.ana.ficha);
  for (const r of ['a', 'b', 'c']) x.t.cambiarReferencia(x.id, r);
  await x.t.sincronizar(x.ana.ficha);
  expect(x.t.avisos()).toEqual([]);
  expect(x.enOficina().referencia).toBe('c');
});

test('deshacer solo mientras no haya salido del teléfono', async () => {
  let senal: 'si' | 'no' | 'pierde' = 'si';
  const x = await listo((d) => async (r, i) => {
    if (senal === 'no') throw new Error('sin red');
    const res = await d(r, i);
    if (senal === 'pierde' && !String(i.body).includes('"operaciones":[]')) throw new Error('se cortó');
    return res;
  });
  await x.t.sincronizar(x.ana.ficha);
  x.t.entregar(x.id, 'Luis', FIRMA, foto(1));
  expect(x.una().sePuedeDeshacer).toBe(true);
  expect(x.t.deshacer(x.id)).toBe(true);
  expect(x.una().estado).toBe('pendiente');
  expect(x.tb.filas('select 1 from foto')).toEqual([]);
  x.t.fallar(x.id, 'No había nadie', null);
  senal = 'no';
  await x.t.sincronizar(x.ana.ficha);
  expect(x.una().sePuedeDeshacer, 'un intento sin señal no la compromete').toBe(true);
  senal = 'pierde';
  await x.t.sincronizar(x.ana.ficha); // llegó, pero el teléfono no lo sabe
  expect(x.una().sePuedeDeshacer).toBe(false);
  expect(x.t.deshacer(x.id)).toBe(false);
});

test('deshacer mientras sube la foto: no se manda', async () => {
  let alSubir = () => {};
  const x = await listo((d) => async (r, i) => {
    if (r.startsWith('/fotos')) alSubir();
    return d(r, i);
  });
  await x.t.sincronizar(x.ana.ficha);
  x.t.entregar(x.id, 'Luis', FIRMA, foto(1));
  alSubir = () => void x.t.deshacer(x.id);
  expect(await x.t.sincronizar(x.ana.ficha)).toBe('al_dia');
  expect(x.enOficina().estado).toBe('pendiente');
  expect(x.una().estado).toBe('pendiente');
});

test('una foto que el servidor no acepta no detiene a las demás y se conserva', async () => {
  const x = await listo();
  const otra = x.entrega(x.ana.id);
  await x.t.sincronizar(x.ana.ficha);
  x.t.entregar(x.id, 'Luis', FIRMA, new Uint8Array([1, 2, 3]));
  x.t.entregar(otra, 'Marta', FIRMA, foto(2));
  expect(await x.t.sincronizar(x.ana.ficha)).toBe('al_dia');
  expect(x.servicio.entregas().find((e) => e.id === otra)!.estado).toBe('entregada');
  expect(x.t.avisos()[0]!.resultado.paso).toBe('rechazada');
  expect(x.tb.filas('select 1 from foto')).toHaveLength(1);
  expect(x.una().estado).toBe('pendiente');
});

test('no se cierra dos veces ni con datos incompletos', async () => {
  const x = await listo();
  await x.t.sincronizar(x.ana.ficha);
  for (const f of [() => x.t.entregar(x.id, '  ', FIRMA, foto(1)), () => x.t.entregar(x.id, 'Luis', '', foto(1)), () => x.t.fallar(x.id, '', null)]) expect(f).toThrow();
  expect(x.t.porEnviar()).toBe(0);
  x.t.entregar(x.id, 'Luis', FIRMA, foto(1));
  expect(() => x.t.entregar(x.id, 'Luis', FIRMA, foto(1))).toThrow('cerrada');
  expect(x.t.porEnviar()).toBe(1);
});

test('sin acceso no se pierde lo pendiente; al ligar de nuevo, sale', async () => {
  const x = await listo();
  await x.t.sincronizar(x.ana.ficha);
  x.t.entregar(x.id, 'Luis', FIRMA, foto(1));
  x.servicio.desvincular(x.ana.id);
  expect(await x.t.sincronizar(x.ana.ficha)).toBe('sin_acceso');
  expect(x.t.porEnviar()).toBe(1);
  const nueva = x.servicio.vincular(x.servicio.codigoPara(x.ana.id))!.ficha;
  expect(await x.t.sincronizar(nueva)).toBe('al_dia');
  expect(x.enOficina().estado).toBe('entregada');
});

test('muchas entregas y muchos pendientes van por partes', async () => {
  const x = await listo();
  const ids = Array.from({ length: 130 }, () => x.entrega(x.ana.id));
  await x.t.sincronizar(x.ana.ficha);
  expect(x.t.entregas()).toHaveLength(131);
  for (const id of ids) x.t.fallar(id, 'No había nadie', null);
  expect(await x.t.sincronizar(x.ana.ficha)).toBe('al_dia');
  expect(x.servicio.entregas().filter((e) => e.estado === 'no_entregada')).toHaveLength(130);
});

test('pedir sincronizar varias veces no abre varias a la vez', async () => {
  let dentro = 0;
  let maximo = 0;
  const x = await listo((d) => async (r, i) => {
    maximo = Math.max(maximo, ++dentro);
    const res = await d(r, i);
    dentro--;
    return res;
  });
  const todas = [x.t.sincronizar(x.ana.ficha), x.t.sincronizar(x.ana.ficha)];
  await Promise.all(todas);
  x.t.fallar(x.id, 'No había nadie', null);
  const primera = x.t.sincronizar(x.ana.ficha);
  void x.t.sincronizar(x.ana.ficha);
  await primera;
  expect(maximo).toBe(1);
});

test('la espera crece, tiene tope y no es igual para todos', () => {
  expect([0, 1, 2, 3].map((n) => espera(n, () => 1))).toEqual([2000, 4000, 8000, 16000]);
  expect(espera(50, () => 1)).toBe(300_000);
  expect(espera(3, () => 0)).toBe(8000);
});

test('una conexión colgada no detiene la sincronización para siempre', async () => {
  const m = montar();
  let cortada = false;
  const t = new Telefono(abrirSqlite(':memory:'), (_, i) => { i.signal.addEventListener('abort', () => { cortada = true; }); return new Promise(() => {}); }, () => 'x', Date.now, 20);
  expect(await t.sincronizar(m.chofer('Ana').ficha)).toBe('sin_senal');
  expect(cortada).toBe(true);
});

test('el teléfono pasa a otro chofer sin mezclar entregas', async () => {
  const x = await listo();
  const beto = x.chofer('Beto');
  x.entrega(beto.id);
  x.t.ligar(x.ana.id);
  await x.t.sincronizar(x.ana.ficha);
  x.t.fallar(x.id, 'No había nadie', null);
  expect(() => x.t.ligar(beto.id)).toThrow('sin enviar');
  await x.t.sincronizar(x.ana.ficha);
  x.t.ligar(beto.id);
  await x.t.sincronizar(beto.ficha);
  expect(x.t.entregas().map((e) => e.folio)).toEqual(['F-2']);
});

test('el ritmo: reintenta cada vez más espaciado, vuelve a empezar al lograrlo y se detiene sin acceso', async () => {
  vi.useFakeTimers();
  const veces: number[] = [];
  let fin: Fin = 'sin_senal';
  const falso = { sincronizar: async () => { veces.push(Date.now()); return fin; } };
  const inicio = Date.now();
  const r = new Ritmo(falso, () => 'f', () => {}, () => 1);
  r.ya();
  await vi.advanceTimersByTimeAsync(14_000);
  expect(veces.map((v) => v - inicio)).toEqual([0, 2000, 6000, 14000]);
  fin = 'al_dia';
  r.ya();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(veces).toHaveLength(6);
  r.pronto();
  await vi.advanceTimersByTimeAsync(4_999);
  expect(veces).toHaveLength(6);
  await vi.advanceTimersByTimeAsync(1);
  expect(veces).toHaveLength(7);
  fin = 'sin_acceso';
  r.ya();
  await vi.advanceTimersByTimeAsync(600_000);
  expect(veces).toHaveLength(8);
  expect(r.fin).toBe('sin_acceso');
  fin = 'al_dia';
  r.ya();
  await vi.advanceTimersByTimeAsync(0);
  r.detener();
  await vi.advanceTimersByTimeAsync(600_000);
  expect(veces).toHaveLength(9);
  vi.useRealTimers();
});

test('si la señal vuelve mientras falla un intento, no se espera al siguiente', async () => {
  let intentos = 0;
  const x: Awaited<ReturnType<typeof listo>> = await listo((d) => async (r, i) => {
    if (++intentos > 1) return d(r, i);
    void x.t.sincronizar(x.ana.ficha);
    throw new Error('sin red');
  });
  expect(await x.t.sincronizar(x.ana.ficha)).toBe('al_dia');
  expect(intentos).toBe(2);
});

test.each([
  ['hasta', { resultados: [], cambios: [] }], ['cambios', { resultados: [], hasta: 5 }], ['resultados', { cambios: [], hasta: 5 }], ['un número en hasta', { resultados: [], cambios: [], hasta: 'x' }],
])('una respuesta sin %s no es del servidor', async (_, cuerpo) => {
  const x = await listo(() => async () => Response.json(cuerpo));
  expect(await x.t.sincronizar(x.ana.ficha)).toBe('sin_senal');
  expect(x.tb.filas(`select 1 from ajuste where clave = 'desde'`)).toEqual([]);
});

test.each(['cancelada', 'reasignada'])('no se pudo entregar y ya estaba %s: la decisión de la oficina se queda', async (caso) => {
  const x = await listo();
  await x.t.sincronizar(x.ana.ficha);
  x.t.fallar(x.id, 'No había nadie', null);
  x.servicio.editar(x.id, caso === 'cancelada' ? { cancelada: true } : { chofer: x.chofer('Beto').id });
  await x.t.sincronizar(x.ana.ficha);
  expect(x.enOficina()).toMatchObject({ estado: caso === 'cancelada' ? 'cancelada' : 'pendiente', motivo: null });
  expect(x.servicio.historial(x.id).at(-1)!.que).toBe('fallar');
});

test('el ritmo cuenta una vez cada fallo y, ya detenido, no agenda nada', async () => {
  vi.useFakeTimers();
  let veces = 0;
  const r = new Ritmo({ sincronizar: async () => { veces++; return 'sin_senal'; } }, () => 'f', () => {}, () => 1);
  r.ya();
  r.ya();
  await vi.advanceTimersByTimeAsync(1_999);
  expect(veces).toBe(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(veces).toBe(3);
  r.ya();
  r.detener();
  await vi.advanceTimersByTimeAsync(600_000);
  expect(veces).toBe(4);
  vi.useRealTimers();
});
