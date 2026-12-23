import { openDatabaseSync } from 'expo-sqlite';
import type { Base, Valor } from '../nucleo/base.ts';

export function abrirSqlite(archivo: string): Base {
  const db = openDatabaseSync(archivo);
  // FULL: lo que el chofer guardó sobrevive aunque se apague el teléfono en ese instante.
  db.execSync('pragma journal_mode = wal; pragma synchronous = full');
  return {
    ejecutar: (sql, datos: Valor[] = []) => db.runSync(sql, datos).changes,
    filas: <T,>(sql: string, datos: Valor[] = []) => db.getAllSync<T>(sql, datos),
    transaccion: <T,>(f: () => T): T => {
      let r: { valor: T } | undefined;
      db.withTransactionSync(() => { r = { valor: f() }; });
      return r!.valor;
    },
  };
}
