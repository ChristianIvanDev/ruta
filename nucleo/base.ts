/**
 * Lo mínimo que se necesita de SQLite. Tres implementaciones: expo-sqlite en el teléfono,
 * node:sqlite en el servidor y sql.js en la demostración. Es síncrono a propósito: una
 * transacción no puede quedar abierta mientras se espera a la red.
 */
export type Valor = string | number | null | Uint8Array;

export interface Base {
  /** Devuelve cuántas filas cambió. */
  ejecutar(sql: string, datos?: Valor[]): number;
  filas<T>(sql: string, datos?: Valor[]): T[];
  transaccion<T>(f: () => T): T;
}
