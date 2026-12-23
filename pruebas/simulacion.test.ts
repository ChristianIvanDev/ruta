/** Dos choferes y una oficina trabajan al azar mientras la red y la aplicación fallan de todas las formas que se me ocurrieron. */
import { expect, test } from 'vitest';
import type { Operacion } from '../nucleo/modelo.ts';
import { Telefono, type Pedir } from '../nucleo/telefono.ts';
import { abrirSqlite } from '../api/sqlite.ts';
import { azarCon, FIRMA, foto, montar } from './apoyo.ts';

const RONDAS = Number(process.env.RUTA_RONDAS ?? 400);

async function ronda(semilla: number) {
  const azar = azarCon(semilla);
  const uno = <T>(v: readonly T[]): T => v[Math.floor(azar() * v.length)]!;
  const m = montar();
  let buena = false;
  const fallas: Record<string, number> = {};

  const nuevoChofer = (nombre: string) => {
    const c = m.chofer(nombre);
    const base = abrirSqlite(':memory:');
    let t: Telefono;
    let morir = () => {};
    const pedir: Pedir = async (ruta, init) => {
      const r = azar();
      const f = buena || r < 0.45 ? 'bien' : uno(['sin_red', 'sin_respuesta', 'a_medias', 'muere_antes', 'muere_despues', 'hotel', 'error']);
      fallas[f] = (fallas[f] ?? 0) + 1;
      if (f === 'sin_red') throw new Error(f);
      if (f === 'hotel') return new Response('<html>', { status: 200 });
      if (f === 'error') return new Response('{}', { status: 503 });
      if (f === 'muere_antes') { morir(); return new Promise(() => {}); }
      const res = await m.directo(ruta, init);
      if (f === 'sin_respuesta') throw new Error(f);
      if (f === 'muere_despues') { morir(); return new Promise(() => {}); }
      if (f === 'a_medias') return new Response((await res.text()).slice(0, 20), { status: res.status === 204 ? 200 : res.status });
      return res;
    };
    const abrir = () => { t = new Telefono(base, pedir, () => crypto.randomUUID()); };
    abrir();
    // Morir es quedarse sin memoria: la petición en curso nunca regresa y la aplicación abre con lo que haya en su base.
    const sincronizar = () => new Promise<void>((fin) => {
      morir = () => { abrir(); fin(); };
      void t.sincronizar(c.ficha).then(() => fin());
    });
    const pendientes = () => base.filas<{ datos: string }>('select datos from pendiente').map((p): Operacion => JSON.parse(p.datos));
    return { ...c, base, sincronizar, pendientes, t: () => t, hechas: new Map<string, Operacion>() };
  };

  const choferes = [nuevoChofer('Ana'), nuevoChofer('Beto')];
  for (let i = 0; i < 5; i++) m.entrega(uno(choferes).id);
  const deshechas = new Set<string>();

  for (let paso = 0; paso < 45; paso++) {
    const c = uno(choferes);
    const que = azar();
    if (que < 0.35) await c.sincronizar();
    else if (que < 0.75) {
      const v = c.t().entregas();
      if (!v.length) continue;
      const e = uno(v);
      const antes = new Set(c.pendientes().map((o) => o.id));
      if (azar() < 0.2) {
        const ultima = c.pendientes().filter((o) => o.entrega === e.id).at(-1);
        if (c.t().deshacer(e.id)) deshechas.add(ultima!.id);
      } else if (azar() < 0.4) c.t().cambiarReferencia(e.id, `ref ${paso}`);
      else if (e.estado === 'pendiente') {
        if (azar() < 0.6) c.t().entregar(e.id, `Persona ${paso}`, FIRMA, foto(paso % 7));
        else c.t().fallar(e.id, 'No había nadie', azar() < 0.5 ? foto(paso % 7) : null);
      }
      for (const o of c.pendientes()) if (!antes.has(o.id)) c.hechas.set(o.id, o);
    } else if (que < 0.8) {
      const a = c.t().avisos();
      if (a.length) {
        const antes = new Set(c.pendientes().map((o) => o.id));
        c.t().resolver(uno(a).id, azar() < 0.5);
        for (const o of c.pendientes()) if (!antes.has(o.id)) c.hechas.set(o.id, o);
      }
    } else if (que < 0.85) m.entrega(uno(choferes).id);
    else if (que < 0.9) {
      // Lo que más confunde: le pasan a otro una entrega que el primero ya cerró sin señal.
      const suya = c.pendientes().find((o) => o.tipo !== 'referencia' && m.servicio.entregas().some((e) => e.id === o.entrega && e.estado === 'pendiente'));
      const otro = choferes.find((x) => x !== c)!;
      if (suya) {
        m.servicio.editar(suya.entrega, { chofer: otro.id });
        await otro.sincronizar();
      }
    } else {
      const e = uno(m.servicio.entregas());
      try {
        m.servicio.editar(e.id, uno([{ direccion: `Calle ${paso}` }, { referencia: `oficina ${paso}` }, { cancelada: true as const }, { chofer: uno(choferes).id }, { chofer: uno(choferes).id }, { chofer: uno(choferes).id }, { reabrir: true as const }]));
      } catch { /* la oficina intentó algo que no se puede */ }
    }
  }

  buena = true;
  for (let i = 0; i < 2; i++) for (const c of choferes) await c.sincronizar();

  const enServidor = m.base.filas<{ id: string; resultado: string }>('select id, resultado from operacion');
  const ids = new Set(enServidor.map((o) => o.id));
  const aplicadas = m.base.filas<{ id: string }>(`select json_extract(datos, '$.id') as id from historial where quien <> 'oficina'`).map((h) => h.id);
  expect(new Set(aplicadas).size, 'nada se aplicó dos veces').toBe(aplicadas.length);
  const oficina = m.servicio.entregas();
  for (const c of choferes) {
    expect(c.t().porEnviar(), 'nada se quedó en el teléfono').toBe(0);
    for (const o of c.hechas.values()) {
      expect(ids.has(o.id), deshechas.has(o.id) ? 'lo deshecho nunca llega' : 'todo lo demás llega').toBe(!deshechas.has(o.id));
      if (deshechas.has(o.id)) continue;
      expect(aplicadas).toContain(o.id);
      if (o.tipo === 'entregar') {
        expect(m.servicio.foto(o.foto), 'la foto está en el servidor').not.toBeNull();
      }
    }
    const suyas = oficina.filter((e) => e.chofer === c.id).map(({ chofer: _, nombre: _n, revisar: _r, firma: _f, foto: _o, ...e }) => e).sort((a, b) => a.id.localeCompare(b.id));
    const vistas = c.t().entregas().map(({ porEnviar: _, sePuedeDeshacer: _s, ...e }) => e).sort((a, b) => a.id.localeCompare(b.id));
    expect(vistas, 'el teléfono y la oficina ven lo mismo').toEqual(suyas);
  }
  // Una entrega con evidencia aceptada queda entregada para siempre.
  for (const h of m.base.filas<{ entrega: string }>(`select entrega from historial where que = 'entregar' and json_extract(datos, '$.paso') <> 'doble'`)) {
    expect(oficina.find((e) => e.id === h.entrega)!.estado).toBe('entregada');
  }
  return { ops: enServidor, fallas };
}

test(`${RONDAS} jornadas al azar`, async () => {
  const total: Record<string, number> = {};
  const pasos: Record<string, number> = {};
  for (let s = 1; s <= RONDAS; s++) {
    const r = await ronda(s).catch((e: Error) => { e.message = `semilla ${s}: ${e.message}`; throw e; });
    for (const [k, n] of Object.entries(r.fallas)) total[k] = (total[k] ?? 0) + n;
    for (const o of r.ops) { const p = JSON.parse(o.resultado).paso; pasos[p] = (pasos[p] ?? 0) + 1; }
  }
  console.log({ red: total, operaciones: pasos });
  // Si algún caso dejara de ocurrir, la prueba ya no estaría probando nada.
  for (const f of ['sin_red', 'sin_respuesta', 'a_medias', 'muere_antes', 'muere_despues', 'hotel', 'error']) expect(total[f]).toBeGreaterThan(RONDAS / 4);
  for (const p of ['aplicada', 'revisar', 'doble', 'conflicto']) expect(pasos[p]).toBeGreaterThan(RONDAS / 20);
}, 300_000);
