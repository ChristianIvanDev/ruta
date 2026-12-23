import initSqlJs, { type SqlJsStatic } from 'sql.js';
import wasm from 'sql.js/dist/sql-wasm-browser.wasm?url';
import type { Base, Valor } from '../nucleo/base.ts';

let sql: SqlJsStatic;
export const cargarSqlite = async (): Promise<void> => { sql ??= await initSqlJs({ locateFile: () => wasm }); };

export function abrirSqlite(): Base & { cerrar(): void } {
  const db = new sql.Database();
  const correr = <T>(orden: string, datos: Valor[]): T[] => {
    const s = db.prepare(orden);
    try {
      s.bind(datos);
      const r: T[] = [];
      while (s.step()) r.push(s.getAsObject() as T);
      return r;
    } finally {
      s.free();
    }
  };
  return {
    ejecutar: (orden, datos = []) => { correr(orden, datos); return db.getRowsModified(); },
    filas: <T,>(orden: string, datos: Valor[] = []) => correr<T>(orden, datos),
    transaccion: (f) => {
      db.run('begin');
      try { const r = f(); db.run('commit'); return r; } catch (e) { db.run('rollback'); throw e; }
    },
    cerrar: () => db.close(),
  };
}
