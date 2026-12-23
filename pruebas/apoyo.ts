import { createHash } from 'node:crypto';
import { crearHttp } from '../api/http.ts';
import { Servicio } from '../api/servicio.ts';
import { abrirSqlite } from '../api/sqlite.ts';
import { Telefono, type Pedir } from '../nucleo/telefono.ts';

export const CLAVE = 'clave-de-oficina-para-pruebas';
export const FIRMA = 'M10 10L20 25L40 12';

export function azarCon(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const foto = (n: number | string): Uint8Array => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...createHash('sha256').update(String(n)).digest()]);

export function montar() {
  const base = abrirSqlite(':memory:');
  let t = Date.parse('2026-12-22T15:00:00Z');
  const ahora = () => t;
  const servicio = new Servicio(base, ahora);
  const app = crearHttp(servicio, { claveOficina: CLAVE, ahora });
  const directo: Pedir = async (ruta, init) => app.request(ruta, init as RequestInit);
  let folio = 0;
  const chofer = (nombre: string) => {
    const id = servicio.crearChofer(nombre);
    return { id, ficha: servicio.vincular(servicio.codigoPara(id))!.ficha };
  };
  const entrega = (c: string, mas = {}) =>
    servicio.crearEntrega({ folio: `F-${++folio}`, fecha: '2026-12-22', orden: folio, cliente: `Cliente ${folio}`, direccion: 'Calle 1', referencia: 'Portón azul', chofer: c, ...mas });
  const telefono = (pedir: Pedir = directo, suya = abrirSqlite(':memory:')) => ({ t: new Telefono(suya, pedir, () => crypto.randomUUID(), ahora), base: suya });
  const oficina = (ruta: string, method = 'GET', body?: unknown) =>
    app.request(`/oficina${ruta}`, { method, headers: { Authorization: `Bearer ${CLAVE}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { base, servicio, app, directo, chofer, entrega, telefono, oficina, avanzar: (ms: number) => { t += ms; } };
}
