import { DatabaseSync } from 'node:sqlite';
import type { Base, Valor } from '../nucleo/base.ts';

export function abrirSqlite(archivo: string): Base & { cerrar(): void } {
  const db = new DatabaseSync(archivo);
  db.exec('pragma journal_mode = wal; pragma foreign_keys = on; pragma synchronous = full');
  const listas = new Map<string, ReturnType<DatabaseSync['prepare']>>();
  const lista = (sql: string) => {
    let s = listas.get(sql);
    if (!s) listas.set(sql, (s = db.prepare(sql)));
    return s;
  };
  return {
    ejecutar: (sql: string, datos: Valor[] = []) => Number(lista(sql).run(...datos).changes),
    filas: <T>(sql: string, datos: Valor[] = []) => lista(sql).all(...datos) as T[],
    transaccion: (f) => {
      db.exec('begin immediate');
      try {
        const r = f();
        db.exec('commit');
        return r;
      } catch (e) {
        db.exec('rollback');
        throw e;
      }
    },
    cerrar: () => db.close(),
  };
}
