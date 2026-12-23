/**
 * Lo que hace el teléfono: guarda primero, manda después.
 *
 * La tabla «entrega» es la última copia del servidor y «pendiente» es lo que el chofer hizo.
 * Lo que se ve en pantalla es la suma de las dos, así que recibir cambios nunca pisa su trabajo.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { Base } from './base.ts';
import { conPendientes, leerOperacion, LOTE, type Entrega, type Operacion, type RespuestaSync, type Resultado } from './modelo.ts';

const ESQUEMA = `
create table if not exists entrega (id text primary key, datos text not null);
create table if not exists pendiente (
  n integer primary key autoincrement, id text not null unique, entrega text not null, datos text not null, enviada integer not null default 0
);
create table if not exists foto (huella text primary key, datos blob not null, subida integer not null default 0);
create table if not exists aviso (id text primary key, entrega text not null, operacion text not null, resultado text not null, cliente text not null);
create table if not exists ajuste (clave text primary key, valor text not null);
`;

export type Pedir = (ruta: string, init: { method: string; headers: Record<string, string>; body: string | Uint8Array; signal: AbortSignal }) => Promise<Response>;
export interface Aviso { id: string; entrega: string; operacion: Operacion; resultado: Resultado; cliente: string }
export interface Vista extends Entrega { porEnviar: number; sePuedeDeshacer: boolean }
export type Fin = 'al_dia' | 'sin_senal' | 'sin_acceso' | 'error_servidor';

type SinId<T> = T extends unknown ? Omit<T, 'id' | 'hora'> : never;
type Nueva = SinId<Operacion>;

/** Una conexión que se queda colgada es peor que no tenerla: detiene todo lo que sigue. */
const TOPE = 30_000;

class SinSenal extends Error {}
class SinAcceso extends Error {}
class ErrorServidor extends Error {}

export class Telefono {
  private base: Base;
  private pedir: Pedir;
  private uuid: () => string;
  private ahora: () => number;
  private tope: number;
  private enCurso: Promise<Fin> | null = null;
  private otraVez = false;

  constructor(base: Base, pedir: Pedir, uuid: () => string, ahora: () => number = Date.now, tope = TOPE) {
    this.base = base;
    this.pedir = pedir;
    this.uuid = uuid;
    this.ahora = ahora;
    this.tope = tope;
    for (const orden of ESQUEMA.split(';')) if (orden.trim()) base.ejecutar(orden);
  }

  // --- Lo que se ve ---

  private pendientes(entrega?: string): { datos: string; enviada: number; entrega: string }[] {
    return entrega === undefined
      ? this.base.filas('select datos, enviada, entrega from pendiente order by n')
      : this.base.filas('select datos, enviada, entrega from pendiente where entrega = ? order by n', [entrega]);
  }

  entregas(): Vista[] {
    const suyas = new Map<string, { op: Operacion; enviada: number }[]>();
    for (const p of this.pendientes()) suyas.set(p.entrega, [...(suyas.get(p.entrega) ?? []), { op: JSON.parse(p.datos), enviada: p.enviada }]);
    return this.base
      .filas<{ datos: string }>('select datos from entrega')
      .map(({ datos }) => {
        const e: Entrega = JSON.parse(datos);
        const ops = suyas.get(e.id) ?? [];
        return { ...conPendientes(e, ops.map((o) => o.op)), porEnviar: ops.length, sePuedeDeshacer: ops.at(-1)?.enviada === 0 };
      })
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.orden - b.orden || a.folio.localeCompare(b.folio));
  }

  avisos(): Aviso[] {
    return this.base
      .filas<{ id: string; entrega: string; operacion: string; resultado: string; cliente: string }>('select * from aviso order by rowid')
      .map((a) => ({ id: a.id, entrega: a.entrega, operacion: JSON.parse(a.operacion), resultado: JSON.parse(a.resultado), cliente: a.cliente }));
  }

  porEnviar(): number {
    return this.base.filas<{ n: number }>('select count(*) as n from pendiente')[0]!.n;
  }

  // --- Lo que hace el chofer. Todo queda en el teléfono antes de responder. ---

  entregar(entrega: string, recibe: string, firma: string, foto: Uint8Array): void {
    this.cerrar({ tipo: 'entregar', entrega, recibe, firma, foto: bytesToHex(sha256(foto)) }, foto);
  }

  fallar(entrega: string, motivo: string, foto: Uint8Array | null): void {
    this.cerrar({ tipo: 'fallar', entrega, motivo, foto: foto && bytesToHex(sha256(foto)) }, foto);
  }

  cambiarReferencia(entrega: string, valor: string): void {
    const v = this.una(entrega);
    if (v.referencia !== valor) this.anotar({ tipo: 'referencia', entrega, antes: v.referencia, valor }, null);
  }

  private una(id: string): Vista {
    const v = this.entregas().find((e) => e.id === id);
    if (!v) throw new Error('Esa entrega ya no está en tu ruta.');
    return v;
  }

  private cerrar(nueva: Nueva, foto: Uint8Array | null): void {
    // Dos toques seguidos al botón no deben cerrar dos veces.
    if (this.una(nueva.entrega).estado !== 'pendiente') throw new Error('Esa entrega ya está cerrada.');
    this.anotar(nueva, foto);
  }

  private anotar(nueva: Nueva, foto: Uint8Array | null): void {
    const op = leerOperacion({ ...nueva, id: this.uuid(), hora: new Date(this.ahora()).toISOString() });
    if (typeof op === 'string') throw new Error(`Falta o no sirve: ${op}.`);
    this.base.transaccion(() => {
      // La foto va en la misma transacción: si la aplicación muere aquí, quedan las dos cosas o ninguna.
      if (foto && 'foto' in op) this.base.ejecutar('insert or ignore into foto (huella, datos) values (?, ?)', [op.foto, foto]);
      this.base.ejecutar('insert into pendiente (id, entrega, datos) values (?, ?, ?)', [op.id, op.entrega, JSON.stringify(op)]);
    });
  }

  /** Quita lo último que hizo en esa entrega, si todavía no salió del teléfono. */
  deshacer(entrega: string): boolean {
    return this.base.transaccion(() => {
      const quitadas = this.base.ejecutar(
        'delete from pendiente where enviada = 0 and n = (select max(n) from pendiente where entrega = ?)',
        [entrega],
      );
      this.tirarFotos();
      return quitadas === 1;
    });
  }

  /** Borra las fotos que ya nadie necesita: ni un pendiente ni un aviso. */
  private tirarFotos(): void {
    this.base.ejecutar(`delete from foto where huella not in (
      select json_extract(datos, '$.foto') from pendiente where json_extract(datos, '$.foto') is not null
      union select json_extract(operacion, '$.foto') from aviso where json_extract(operacion, '$.foto') is not null)`);
  }

  // --- Avisos ---

  /** Tras un conflicto de referencia, el chofer elige: la suya vuelve a mandarse contra lo que hay ahora. */
  resolver(id: string, conLaMia: boolean): void {
    const a = this.avisos().find((x) => x.id === id);
    if (!a) return;
    this.base.transaccion(() => {
      this.base.ejecutar('delete from aviso where id = ?', [id]);
      this.tirarFotos();
    });
    if (conLaMia && a.operacion.tipo === 'referencia' && this.entregas().some((e) => e.id === a.entrega)) {
      this.cambiarReferencia(a.entrega, a.operacion.valor);
    }
  }

  // --- Acceso ---

  /** Liga el teléfono a un chofer. Si antes era de otra persona, no se mezclan sus entregas. */
  ligar(chofer: string): void {
    if (this.ajuste('chofer') === chofer) return;
    if (this.porEnviar() > 0) throw new Error('Este teléfono tiene entregas sin enviar de otra persona. Primero tiene que enviarlas.');
    this.base.transaccion(() => {
      this.base.ejecutar('delete from entrega');
      this.base.ejecutar('delete from aviso');
      this.base.ejecutar('delete from foto');
      this.poner('desde', '0');
      this.poner('chofer', chofer);
    });
  }

  private ajuste(clave: string): string | null {
    return this.base.filas<{ valor: string }>('select valor from ajuste where clave = ?', [clave])[0]?.valor ?? null;
  }

  private poner(clave: string, valor: string): void {
    this.base.ejecutar('insert or replace into ajuste values (?, ?)', [clave, valor]);
  }

  // --- Sincronizar ---

  /**
   * Nunca corren dos a la vez. Si la piden mientras corre, da otra vuelta al terminar, también si falló:
   * quien la pide puede ser el aviso de que ya volvió la señal.
   */
  sincronizar(ficha: string): Promise<Fin> {
    if (this.enCurso) {
      this.otraVez = true;
      return this.enCurso;
    }
    this.enCurso = (async () => {
      let fin: Fin;
      do {
        this.otraVez = false;
        fin = await this.vuelta(ficha);
      } while (this.otraVez && fin !== 'sin_acceso');
      return fin;
    })().finally(() => {
      this.enCurso = null;
    });
    return this.enCurso;
  }

  private async vuelta(ficha: string): Promise<Fin> {
    try {
      for (;;) {
        const lote = this.base.filas<{ id: string; datos: string }>('select id, datos from pendiente order by n limit ?', [LOTE]);
        const ops: Operacion[] = lote.map((p) => JSON.parse(p.datos));
        const fotos = await this.subirFotos(ops, ficha);
        if (fotos === 'rehacer') continue;
        // Antes de comprometer nada se confirma que el servidor contesta: sin señal, todavía se puede deshacer.
        if (ops.length > 0 && fotos === 0) await this.mandar([], ficha);
        // Se marca antes de mandar: aunque no llegue respuesta, pudo haber llegado y ya no se puede deshacer.
        // Si el chofer deshizo algo mientras tanto, no se manda.
        const vivas = this.base.transaccion(() =>
          ops.filter((o) => this.base.ejecutar('update pendiente set enviada = 1 where id = ?', [o.id]) === 1),
        );
        const respuesta = await this.mandar(vivas, ficha);
        if (!respuesta.hayMas && this.porEnviar() === 0) return 'al_dia';
      }
    } catch (e) {
      if (e instanceof SinSenal) return 'sin_senal';
      if (e instanceof SinAcceso) return 'sin_acceso';
      if (e instanceof ErrorServidor) return 'error_servidor';
      throw e;
    }
  }

  private async mandar(operaciones: Operacion[], ficha: string): Promise<RespuestaSync> {
    const r = await this.llamar('/sync', ficha, 'POST', JSON.stringify({ desde: Number(this.ajuste('desde') ?? 0), operaciones }), 'application/json');
    const respuesta = r.cuerpo as RespuestaSync | null;
    // El wifi de un hotel contesta «200» con su propia página: eso no es el servidor.
    if (!Array.isArray(respuesta?.resultados) || !Array.isArray(respuesta.cambios) || !Number.isSafeInteger(respuesta.hasta)) throw new SinSenal();
    if (respuesta.resultados.length !== operaciones.length) throw new ErrorServidor('faltan resultados');
    this.recibir(operaciones, respuesta);
    return respuesta;
  }

  /** Cuántas subió. Si alguna no se aceptó, su operación pasa a avisos y hay que rehacer el lote. */
  private async subirFotos(ops: Operacion[], ficha: string): Promise<number | 'rehacer'> {
    let subidas = 0;
    for (const op of ops) {
      const huella = 'foto' in op ? op.foto : null;
      if (!huella) continue;
      const f = this.base.filas<{ datos: Uint8Array; subida: number }>('select datos, subida from foto where huella = ?', [huella])[0];
      if (!f || f.subida) continue;
      const r = await this.llamar(`/fotos/${huella}`, ficha, 'PUT', f.datos, 'image/jpeg', [413, 415, 422]);
      if (r.status === 200) throw new SinSenal(); // El servidor contesta 204; un 200 es de alguien más.
      if (!r.ok) {
        // No debe detener a las demás entregas. La evidencia se queda en el teléfono.
        this.base.transaccion(() => this.aAvisos(op, { id: op.id, paso: 'rechazada', porque: 'El servidor no aceptó la foto.' }));
        return 'rehacer';
      }
      this.base.ejecutar('update foto set subida = 1 where huella = ?', [huella]);
      subidas++;
    }
    return subidas;
  }

  private aAvisos(op: Operacion, r: Resultado): void {
    this.base.ejecutar('delete from pendiente where id = ?', [op.id]);
    // El nombre se copia: la entrega puede desaparecer de la ruta en este mismo momento.
    const e = this.base.filas<{ datos: string }>('select datos from entrega where id = ?', [op.entrega])[0];
    this.base.ejecutar('insert or replace into aviso values (?, ?, ?, ?, ?)', [op.id, op.entrega, JSON.stringify(op), JSON.stringify(r), e ? (JSON.parse(e.datos) as Entrega).cliente : '']);
  }

  private recibir(ops: Operacion[], r: RespuestaSync): void {
    const por = new Map(r.resultados.map((x) => [x.id, x]));
    // Todo o nada: si la aplicación muere a la mitad, la siguiente vez se repite completo.
    this.base.transaccion(() => {
      for (const op of ops) {
        const x = por.get(op.id);
        if (!x) continue;
        if (x.paso === 'aplicada') this.base.ejecutar('delete from pendiente where id = ?', [op.id]);
        else this.aAvisos(op, x);
      }
      for (const c of r.cambios) {
        if (c.quitada) this.base.ejecutar('delete from entrega where id = ?', [c.id]);
        else this.base.ejecutar('insert or replace into entrega values (?, ?)', [c.entrega.id, JSON.stringify(c.entrega)]);
      }
      this.poner('desde', String(r.hasta));
      this.tirarFotos();
    });
  }

  private async llamar(ruta: string, ficha: string, method: string, body: string | Uint8Array, tipo: string, aceptar: number[] = []): Promise<{ ok: boolean; status: number; cuerpo: unknown }> {
    const corte = new AbortController();
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const r = await Promise.race([
      this.pedir(ruta, { method, body, signal: corte.signal, headers: { Authorization: `Bearer ${ficha}`, 'Content-Type': tipo } })
        .then(async (x) => ({ ok: x.ok, status: x.status, cuerpo: x.status === 200 ? await x.json().catch(() => null) : null })),
      new Promise<never>((_, falla) => { reloj = setTimeout(() => falla(new SinSenal()), this.tope); }),
    ]).catch(() => { throw new SinSenal(); }).finally(() => { clearTimeout(reloj); corte.abort(); });
    if (r.ok || aceptar.includes(r.status)) return r;
    if (r.status === 401) throw new SinAcceso();
    throw new ErrorServidor(`respuesta ${r.status}`);
  }
}

/** Cuánto esperar antes de reintentar: crece hasta 5 minutos, con azar para que no vuelvan todos juntos. */
export const espera = (fallos: number, azar: () => number = Math.random): number =>
  Math.round(Math.min(300_000, 2_000 * 2 ** Math.min(fallos, 10)) * (0.5 + azar() / 2));
