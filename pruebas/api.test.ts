import { expect, test, vi } from 'vitest';
import { crearHttp } from '../api/http.ts';
import { leerOperacion } from '../nucleo/modelo.ts';
import { CLAVE, FIRMA, foto, montar } from './apoyo.ts';
import { createHash } from 'node:crypto';

const json = (ficha: string, body: unknown): RequestInit => ({ method: 'POST', headers: { Authorization: `Bearer ${ficha}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const op = (entrega: string, mas = {}) => ({ id: crypto.randomUUID(), entrega, hora: '2026-12-22T15:00:00Z', tipo: 'fallar', motivo: 'No había nadie', foto: null, ...mas });
const huella = (f: Uint8Array) => createHash('sha256').update(f).digest('hex');

test('el código para ligar sirve una vez y vence', async () => {
  const m = montar();
  const id = m.servicio.crearChofer('Ana');
  const ligar = (codigo: unknown) => m.app.request('/vincular', { method: 'POST', body: JSON.stringify({ codigo }) });
  const c = m.servicio.codigoPara(id);
  const r = await ligar(` ${c.slice(0, 5).toLowerCase()}-${c.slice(5)} `);
  expect(await r.json()).toMatchObject({ nombre: 'Ana', ficha: expect.stringMatching(/^[0-9a-f]{64}$/) });
  expect((await ligar(c)).status).toBe(401);
  const viejo = m.servicio.codigoPara(id);
  m.avanzar(600_000);
  expect((await ligar(viejo)).status).toBe(401);
  for (const malo of [null, 5, {}, '']) expect((await ligar(malo)).status).toBe(401);
});

test('no se adivinan códigos', async () => {
  const m = montar();
  const ligar = () => m.app.request('/vincular', { method: 'POST', body: '{"codigo":"AAAAAAAAAA"}' });
  const r = await Promise.all(Array.from({ length: 14 }, ligar));
  expect(r.filter((x) => x.status === 429)).toHaveLength(4);
  m.avanzar(600_000);
  expect((await ligar()).status).toBe(401);
});

test('sin ficha o con otra no se entra', async () => {
  const m = montar();
  const ana = m.chofer('Ana');
  for (const f of ['', 'x', CLAVE]) expect((await m.app.request('/sync', json(f, { desde: 0, operaciones: [] }))).status).toBe(401);
  for (const f of ['', 'x', ana.ficha]) for (const ruta of ['/entregas', '/choferes', `/fotos/${'a'.repeat(64)}`]) {
    expect((await m.app.request(`/oficina${ruta}`, { headers: { Authorization: `Bearer ${f}` } })).status).toBe(401);
  }
  const base = JSON.stringify(m.base.filas('select * from dispositivo'));
  expect(base).not.toContain(ana.ficha);
});

test('un chofer no toca ni ve las entregas de otro', async () => {
  const m = montar();
  const [ana, beto] = [m.chofer('Ana'), m.chofer('Beto')];
  const id = m.entrega(beto.id);
  const r = await (await m.app.request('/sync', json(ana.ficha, { desde: 0, operaciones: [op(id)] }))).json();
  expect(r).toMatchObject({ resultados: [{ paso: 'rechazada' }], cambios: [] });
  expect(m.servicio.entregas()[0]!.estado).toBe('pendiente');
});

test('no se usa la foto de otro como evidencia', async () => {
  const m = montar();
  const [ana, beto] = [m.chofer('Ana'), m.chofer('Beto')];
  const id = m.entrega(ana.id);
  const f = foto(1);
  await m.app.request(`/fotos/${huella(f)}`, { method: 'PUT', headers: { Authorization: `Bearer ${beto.ficha}` }, body: f as BodyInit });
  const pedir = async () => (await m.app.request('/sync', json(ana.ficha, { desde: 0, operaciones: [op(id, { tipo: 'entregar', recibe: 'Luis', firma: FIRMA, foto: huella(f) })] }))).json();
  expect((await pedir()).resultados[0]).toMatchObject({ paso: 'rechazada', porque: 'Falta la foto.' });
  await m.app.request(`/fotos/${huella(f)}`, { method: 'PUT', headers: { Authorization: `Bearer ${ana.ficha}` }, body: f as BodyInit });
  expect((await pedir()).resultados[0].paso).toBe('aplicada');
});

test('fotos: solo JPEG, completas y de tamaño razonable', async () => {
  const m = montar();
  const ana = m.chofer('Ana');
  const subir = (h: string, body: Uint8Array) => Promise.resolve(m.app.request(`/fotos/${h}`, { method: 'PUT', headers: { Authorization: `Bearer ${ana.ficha}` }, body: body as BodyInit })).then((r) => r.status);
  const f = foto(1);
  expect(await subir(huella(f), f)).toBe(204);
  expect(await subir(huella(f), f)).toBe(204);
  expect(await subir(huella(f), f.slice(0, -1))).toBe(400);
  const html = new TextEncoder().encode('<script>alert(1)</script>');
  expect(await subir(huella(html), html)).toBe(415);
  const grande = new Uint8Array(2_000_001).fill(1);
  grande.set([0xff, 0xd8, 0xff]);
  expect(await subir(huella(grande), grande)).toBe(413);
  const r = await m.oficina(`/fotos/${huella(f)}`);
  expect(r.headers.get('content-type')).toBe('image/jpeg');
  expect(new Uint8Array(await r.arrayBuffer())).toEqual(f);
});

test('el mismo identificador con otro contenido no se aplica', async () => {
  const m = montar();
  const ana = m.chofer('Ana');
  const [a, b] = [m.entrega(ana.id), m.entrega(ana.id)];
  const o = op(a);
  const mandar = async (x: object) => (await m.app.request('/sync', json(ana.ficha, { desde: 0, operaciones: [x] }))).json();
  expect((await mandar(o)).resultados[0].paso).toBe('aplicada');
  expect((await mandar({ ...o, entrega: b })).resultados[0].paso).toBe('rechazada');
  expect(m.servicio.entregas().find((e) => e.id === b)!.estado).toBe('pendiente');
});

test('una operación mal hecha no detiene a las demás', async () => {
  const m = montar();
  const ana = m.chofer('Ana');
  const id = m.entrega(ana.id);
  const r = await (await m.app.request('/sync', json(ana.ficha, { desde: 0, operaciones: [null, { tipo: 'borrar' }, op(id)] }))).json();
  expect(r.resultados.map((x: { paso: string }) => x.paso)).toEqual(['rechazada', 'rechazada', 'aplicada']);
});

test('la firma solo puede traer trazos', () => {
  const o = (firma: unknown) => leerOperacion(op(crypto.randomUUID(), { tipo: 'entregar', recibe: 'Luis', foto: 'a'.repeat(64), firma }));
  expect(o(FIRMA)).toMatchObject({ firma: FIRMA });
  for (const f of ['', 'M1 1', '"/><script>', 'M1 1L2 2 onload=x', 5, 'M1 1' + 'L2 2'.repeat(6000)]) expect(o(f)).toBe('firma');
  expect(leerOperacion({ ...op(crypto.randomUUID()), extra: 1, estado: 'entregada' })).not.toHaveProperty('extra');
});

test('peticiones mal hechas', async () => {
  const m = montar();
  const ana = m.chofer('Ana');
  for (const v of [null, [], 'x', {}, { desde: -1, operaciones: [] }, { desde: 1.5, operaciones: [] }, { desde: 0, operaciones: Array(51).fill(null) }]) {
    expect((await m.app.request('/sync', json(ana.ficha, v))).status).toBe(400);
  }
  expect((await m.app.request('/sync', { ...json(ana.ficha, 0), body: '{' })).status).toBe(400);
  const r = await m.app.request('/nada');
  expect(r.status).toBe(404);
  expect(r.headers.get('x-content-type-options')).toBe('nosniff');
  expect(r.headers.get('cache-control')).toBe('no-store');
});

test('oficina: crear, editar, cancelar y reabrir', async () => {
  const m = montar();
  const { id: chofer } = await (await m.oficina('/choferes', 'POST', { nombre: 'Ana' })).json();
  expect((await (await m.oficina(`/choferes/${chofer}/codigo`, 'POST')).json()).codigo).toMatch(/^[A-Z2-9]{10}$/);
  const nueva = { folio: 'A-1', fecha: '2026-12-22', orden: 1, cliente: 'X', direccion: 'Calle 1', chofer };
  const r = await m.oficina('/entregas', 'POST', nueva);
  expect(r.status).toBe(201);
  const { id } = await r.json();
  expect((await m.oficina('/entregas', 'POST', nueva)).status).toBe(409);
  for (const mal of [{ fecha: 'ayer' }, { fecha: '2026-13-01' }, { orden: '1' }, { cliente: ' ' }]) expect((await m.oficina('/entregas', 'POST', { ...nueva, folio: 'B', ...mal })).status).toBe(400);
  expect((await m.oficina('/entregas', 'POST', { ...nueva, folio: 'B', chofer: 'x' })).status).toBe(409);
  expect((await m.oficina(`/entregas/${id}`, 'PATCH', { cancelada: true })).status).toBe(204);
  expect((await m.oficina(`/entregas/${id}`, 'PATCH', { cancelada: true })).status).toBe(409);
  expect((await m.oficina(`/entregas/${id}`, 'PATCH', { reabrir: true })).status).toBe(204);
  expect((await m.oficina(`/entregas/${id}`, 'PATCH', { reabrir: true })).status).toBe(409);
  expect((await m.oficina(`/entregas/${id}`, 'PATCH', { estado: 'entregada' })).status).toBe(400);
  expect((await (await m.oficina(`/entregas/${id}/historial`)).json()).map((h: { que: string }) => h.que)).toEqual(['crear', 'editar', 'editar']);
});

test('un error interno no enseña detalles', async () => {
  const m = montar();
  const callar = vi.spyOn(console, 'error').mockImplementation(() => {});
  m.servicio.entregas = () => { throw new Error('select secreto'); };
  const r = await m.oficina('/entregas');
  expect(r.status).toBe(500);
  expect(await r.text()).not.toContain('secreto');
  callar.mockRestore();
});

test('no arranca con una clave corta', () => {
  expect(() => crearHttp(montar().servicio, { claveOficina: 'corta' })).toThrow('24');
});
