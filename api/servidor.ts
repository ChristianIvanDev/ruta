/** Arranca la API: RUTA_CLAVE=… node api/servidor.ts */
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { crearHttp } from './http.ts';
import { Servicio } from './servicio.ts';
import { abrirSqlite } from './sqlite.ts';

const { RUTA_CLAVE = '', RUTA_DB = 'ruta.db', RUTA_PUERTO = '8787', RUTA_ESCUCHA = '127.0.0.1' } = process.env;
const base = abrirSqlite(RUTA_DB);
const app = crearHttp(new Servicio(base), { claveOficina: RUTA_CLAVE, red: (c) => getConnInfo(c).remote.address ?? '' });
const s = serve({ fetch: app.fetch, port: Number(RUTA_PUERTO), hostname: RUTA_ESCUCHA }, (i) => console.log(`Ruta escucha en http://${i.address}:${i.port}`));

for (const senal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(senal, () => s.close(() => { base.cerrar(); process.exit(0); }));
}
