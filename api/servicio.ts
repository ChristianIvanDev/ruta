/** Las reglas del servidor. No sabe de HTTP. */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import type { Base, Valor } from '../nucleo/base.ts';
import { LOTE, type Cambio, type Entrega, type Operacion, type RespuestaSync, type Resultado } from '../nucleo/modelo.ts';

const ESQUEMA = `
create table if not exists chofer (id text primary key, nombre text not null);
create table if not exists codigo (huella text primary key, chofer text not null references chofer, vence integer not null);
create table if not exists dispositivo (huella text primary key, chofer text not null references chofer);
create table if not exists entrega (
  id text primary key, folio text not null unique, fecha text not null, orden integer not null, cliente text not null, direccion text not null,
  referencia text not null, estado text not null, recibe text, motivo text, firma text, foto text,
  chofer text not null references chofer, revisar text, sec integer not null
);
create index if not exists entrega_chofer on entrega (chofer, sec);
create table if not exists quitada (chofer text not null, entrega text not null, sec integer not null, primary key (chofer, entrega));
create table if not exists operacion (id text primary key, chofer text not null, huella text not null, resultado text not null);
create table if not exists historial (n integer primary key autoincrement, entrega text not null, quien text not null, que text not null, datos text not null, recibido integer not null);
create table if not exists foto (huella text primary key, datos blob not null);
create table if not exists foto_de (huella text not null, chofer text not null, primary key (huella, chofer));
create table if not exists contador (uno integer primary key check (uno = 1), sec integer not null);
insert or ignore into contador values (1, 0);
`;

const CAMPOS = 'e.id, e.folio, e.fecha, e.orden, e.cliente, e.direccion, e.referencia, e.estado, e.recibe, e.motivo';
const huellaDe = (v: string) => bytesToHex(sha256(utf8ToBytes(v)));

export interface Interna extends Entrega { chofer: string; nombre: string; revisar: string | null; firma: string | null; foto: string | null }
export interface Suceso { n: number; quien: string; que: string; datos: Record<string, unknown>; recibido: number }
export type Nueva = Pick<Entrega, 'folio' | 'fecha' | 'orden' | 'cliente' | 'direccion' | 'referencia'> & { chofer: string };
export type Edicion = Partial<Pick<Entrega, 'orden' | 'cliente' | 'direccion' | 'referencia'> & { chofer: string; cancelada: true; reabrir: true }>;

export class NoSePuede extends Error {}

export class Servicio {
  private base: Base;
  private ahora: () => number;
  private uuid: () => string;

  constructor(base: Base, ahora: () => number = Date.now, uuid: () => string = () => crypto.randomUUID()) {
    this.base = base;
    this.ahora = ahora;
    this.uuid = uuid;
    for (const orden of ESQUEMA.split(';')) if (orden.trim()) base.ejecutar(orden);
  }

  private una<T>(sql: string, datos: Valor[]): T | undefined {
    return this.base.filas<T>(sql, datos)[0];
  }

  /** Número que solo crece. El teléfono pide «lo que cambió después de este». */
  private sec(): number {
    this.base.ejecutar('update contador set sec = sec + 1');
    return this.una<{ sec: number }>('select sec from contador', [])!.sec;
  }

  private anotar(entrega: string, quien: string, que: string, datos: object): void {
    this.base.ejecutar('insert into historial (entrega, quien, que, datos, recibido) values (?, ?, ?, ?, ?)', [entrega, quien, que, JSON.stringify(datos), this.ahora()]);
  }

  // --- Choferes y sus teléfonos ---

  crearChofer(nombre: string): string {
    const id = this.uuid();
    this.base.ejecutar('insert into chofer values (?, ?)', [id, nombre]);
    return id;
  }

  choferes(): { id: string; nombre: string }[] {
    return this.base.filas('select id, nombre from chofer order by nombre');
  }

  /** Código de un solo uso, válido 10 minutos, para ligar un teléfono. */
  codigoPara(chofer: string): string {
    if (!this.una('select 1 from chofer where id = ?', [chofer])) throw new NoSePuede('Ese chofer no existe.');
    // Sin letras que se confundan al dictarlo. 32 símbolos: tomar 5 bits no favorece a ninguno.
    const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const codigo = [...crypto.getRandomValues(new Uint8Array(10))].map((b) => letras[b & 31]).join('');
    this.base.ejecutar('insert into codigo values (?, ?, ?)', [huellaDe(codigo), chofer, this.ahora() + 600_000]);
    return codigo;
  }

  vincular(codigo: string): { ficha: string; chofer: string; nombre: string } | null {
    const h = huellaDe(codigo.toUpperCase().replace(/[^A-Z0-9]/g, ''));
    return this.base.transaccion(() => {
      const c = this.una<{ chofer: string; nombre: string }>(
        'select c.chofer, h.nombre from codigo c join chofer h on h.id = c.chofer where c.huella = ? and c.vence > ?', [h, this.ahora()]);
      this.base.ejecutar('delete from codigo where huella = ? or vence <= ?', [h, this.ahora()]);
      if (!c) return null;
      const ficha = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
      this.base.ejecutar('insert into dispositivo values (?, ?)', [huellaDe(ficha), c.chofer]);
      return { ficha, chofer: c.chofer, nombre: c.nombre };
    });
  }

  /** Teléfono perdido: deja de tener acceso. */
  desvincular(chofer: string): number {
    return this.base.ejecutar('delete from dispositivo where chofer = ?', [chofer]);
  }

  choferDe(ficha: string): string | null {
    return this.una<{ chofer: string }>('select chofer from dispositivo where huella = ?', [huellaDe(ficha)])?.chofer ?? null;
  }

  // --- Oficina ---

  crearEntrega(n: Nueva): string {
    return this.base.transaccion(() => {
      if (!this.una('select 1 from chofer where id = ?', [n.chofer])) throw new NoSePuede('Ese chofer no existe.');
      if (this.una('select 1 from entrega where folio = ?', [n.folio])) throw new NoSePuede('Ese folio ya existe.');
      const id = this.uuid();
      this.base.ejecutar(
        `insert into entrega (id, folio, fecha, orden, cliente, direccion, referencia, estado, chofer, sec) values (?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, ?)`,
        [id, n.folio, n.fecha, n.orden, n.cliente, n.direccion, n.referencia, n.chofer, this.sec()]);
      this.anotar(id, 'oficina', 'crear', n);
      return id;
    });
  }

  editar(id: string, c: Edicion): void {
    this.base.transaccion(() => {
      const e = this.una<{ estado: string; chofer: string }>('select estado, chofer from entrega where id = ?', [id]);
      if (!e) throw new NoSePuede('Esa entrega no existe.');
      if ((c.cancelada || c.chofer) && e.estado !== 'pendiente') throw new NoSePuede('La entrega ya está cerrada.');
      if (c.reabrir && e.estado !== 'no_entregada' && e.estado !== 'cancelada') throw new NoSePuede('Solo se reabre lo que no se entregó.');
      if (c.chofer && !this.una('select 1 from chofer where id = ?', [c.chofer])) throw new NoSePuede('Ese chofer no existe.');
      const sec = this.sec();
      for (const campo of ['orden', 'cliente', 'direccion', 'referencia'] as const) {
        const v = c[campo];
        if (v !== undefined) this.base.ejecutar(`update entrega set ${campo} = ? where id = ?`, [v, id]);
      }
      if (c.cancelada) this.base.ejecutar(`update entrega set estado = 'cancelada' where id = ?`, [id]);
      if (c.reabrir) this.base.ejecutar(`update entrega set estado = 'pendiente', motivo = null, foto = null where id = ?`, [id]);
      if (c.chofer && c.chofer !== e.chofer) {
        this.base.ejecutar('update entrega set chofer = ? where id = ?', [c.chofer, id]);
        // El chofer anterior debe enterarse de que ya no es suya, y se recuerda que lo fue.
        this.base.ejecutar('insert or replace into quitada values (?, ?, ?)', [e.chofer, id, sec]);
      }
      this.base.ejecutar('update entrega set sec = ? where id = ?', [sec, id]);
      this.anotar(id, 'oficina', 'editar', c);
    });
  }

  marcarRevisada(id: string): void {
    this.base.transaccion(() => {
      if (this.base.ejecutar('update entrega set revisar = null where id = ? and revisar is not null', [id])) this.anotar(id, 'oficina', 'revisar', {});
    });
  }

  entregas(): Interna[] {
    return this.base.filas(`select ${CAMPOS}, e.chofer, h.nombre, e.revisar, e.firma, e.foto from entrega e join chofer h on h.id = e.chofer order by e.fecha, h.nombre, e.orden, e.folio`);
  }

  historial(id: string): Suceso[] {
    return this.base
      .filas<{ n: number; quien: string; que: string; datos: string; recibido: number }>('select n, quien, que, datos, recibido from historial where entrega = ? order by n', [id])
      .map((s) => ({ ...s, datos: JSON.parse(s.datos) }));
  }

  // --- Fotos ---

  guardarFoto(chofer: string, huella: string, datos: Uint8Array): boolean {
    if (bytesToHex(sha256(datos)) !== huella) return false;
    this.base.transaccion(() => {
      this.base.ejecutar('insert or ignore into foto values (?, ?)', [huella, datos]);
      this.base.ejecutar('insert or ignore into foto_de values (?, ?)', [huella, chofer]);
    });
    return true;
  }

  foto(huella: string): Uint8Array | null {
    return this.una<{ datos: Uint8Array }>('select datos from foto where huella = ?', [huella])?.datos ?? null;
  }

  // --- Sincronizar ---

  sincronizar(chofer: string, desde: number, ops: (Operacion | { id: string; mala: string })[]): RespuestaSync {
    return this.base.transaccion(() => {
      const resultados = ops.map((o): Resultado => ('mala' in o ? { id: o.id, paso: 'rechazada', porque: `No sirve: ${o.mala}.` } : this.unaVez(chofer, o)));
      return { resultados, ...this.cambios(chofer, desde) };
    });
  }

  /** Si la respuesta se perdió y el teléfono repite, se contesta lo mismo sin volver a aplicarla. */
  private unaVez(chofer: string, o: Operacion): Resultado {
    const huella = huellaDe(JSON.stringify(o));
    const previa = this.una<{ chofer: string; huella: string; resultado: string }>('select chofer, huella, resultado from operacion where id = ?', [o.id]);
    if (previa) {
      return previa.chofer === chofer && previa.huella === huella ? JSON.parse(previa.resultado) : { id: o.id, paso: 'rechazada', porque: 'Identificador repetido.' };
    }
    const r = this.aplicar(chofer, o);
    this.base.ejecutar('insert into operacion values (?, ?, ?, ?)', [o.id, chofer, huella, JSON.stringify(r)]);
    if (r.paso !== 'rechazada') this.anotar(o.entrega, chofer, o.tipo, { ...o, paso: r.paso });
    return r;
  }

  private aplicar(chofer: string, o: Operacion): Resultado {
    const e = this.una<{ estado: string; chofer: string; referencia: string }>('select estado, chofer, referencia from entrega where id = ?', [o.entrega]);
    const eraSuya = () => this.una('select 1 from quitada where chofer = ? and entrega = ?', [chofer, o.entrega]) !== undefined;
    if (!e || (e.chofer !== chofer && !eraSuya())) return { id: o.id, paso: 'rechazada', porque: 'Esa entrega no es de tu ruta.' };
    if ('foto' in o && o.foto && !this.una('select 1 from foto_de where huella = ? and chofer = ?', [o.foto, chofer])) {
      return { id: o.id, paso: 'rechazada', porque: 'Falta la foto.' };
    }

    if (o.tipo === 'referencia') {
      // Tres versiones: lo que veía el chofer, lo que escribió y lo que hay. Solo choca si alguien cambió lo mismo.
      if (e.referencia !== o.antes && e.referencia !== o.valor) return { id: o.id, paso: 'conflicto', actual: e.referencia };
      this.base.ejecutar('update entrega set referencia = ?, sec = ? where id = ?', [o.valor, this.sec(), o.entrega]);
      return { id: o.id, paso: 'aplicada' };
    }

    if (e.estado === 'entregada' || e.estado === 'no_entregada') {
      this.base.ejecutar(`update entrega set revisar = 'doble' where id = ?`, [o.entrega]);
      return { id: o.id, paso: 'doble' };
    }
    const causa = e.chofer !== chofer ? 'reasignada' : e.estado === 'cancelada' ? 'cancelada' : null;
    if (o.tipo === 'fallar') {
      // No se entregó y ya no era suya o ya estaba cancelada: no cambia nada, solo queda en el historial.
      if (!causa) this.base.ejecutar(`update entrega set estado = 'no_entregada', motivo = ?, foto = ?, sec = ? where id = ?`, [o.motivo, o.foto, this.sec(), o.entrega]);
      return { id: o.id, paso: 'aplicada' };
    }
    // Lo que pasó en la calle no se borra: si la mercancía se entregó, está entregada aunque la oficina la haya cancelado.
    this.base.ejecutar(
      `update entrega set estado = 'entregada', recibe = ?, motivo = null, firma = ?, foto = ?, revisar = coalesce(?, revisar), sec = ? where id = ?`,
      [o.recibe, o.firma, o.foto, causa, this.sec(), o.entrega]);
    return causa ? { id: o.id, paso: 'revisar', causa } : { id: o.id, paso: 'aplicada' };
  }

  private cambios(chofer: string, desde: number): Omit<RespuestaSync, 'resultados'> {
    // Si la entrega volvió a ser suya, manda la entrega y no el aviso de que se la quitaron.
    const filas = this.base.filas<Entrega & { sec: number; suya: number }>(
      `select ${CAMPOS}, e.sec, 1 as suya from entrega e where e.chofer = ?1 and e.sec > ?2
       union all
       select ${CAMPOS}, q.sec, 0 as suya from quitada q join entrega e on e.id = q.entrega where q.chofer = ?1 and q.sec > ?2 and e.chofer <> ?1
       order by sec limit ${LOTE + 1}`, [chofer, desde]);
    const hayMas = filas.length > LOTE;
    const parte = filas.slice(0, LOTE);
    const cambios = parte.map(({ sec: _, suya, ...entrega }): Cambio => (suya ? { quitada: false, entrega } : { quitada: true, id: entrega.id }));
    return { cambios, hasta: parte.at(-1)?.sec ?? desde, hayMas };
  }
}
