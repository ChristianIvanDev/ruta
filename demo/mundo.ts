/** Un servidor y dos teléfonos completos dentro de la página. Lo único inventado es la red. */
import { crearHttp } from '../api/http.ts';
import { Servicio, type Interna } from '../api/servicio.ts';
import { Ritmo } from '../nucleo/ritmo.ts';
import { Telefono, type Pedir } from '../nucleo/telefono.ts';
import { dibujarFoto } from './foto.ts';
import { abrirSqlite } from './sqljs.ts';

export type Senal = 'buena' | 'sin' | 'pierde';
export interface Viaje { n: number; va: boolean; que: string; muere: boolean }
export const TRAMO = 750;

const FIRMA = 'M210 250L230 170L262 120L280 180L268 280L300 210L340 180L352 240L390 190L420 180L430 236L470 200L520 168L540 230L600 190L680 205L760 150';
const dormir = (ms: number) => new Promise((si) => setTimeout(si, ms));

const ENTREGAS = [
  ['Ferretería Lupita', 'Av. Hidalgo 214, Centro', 'Portón azul'],
  ['Consultorio Dental Ríos', 'Calle 5 de Mayo 38, piso 2', 'Subir por la escalera de la izquierda'],
  ['Papelería El Lápiz', 'Privada Olivos 7, Las Flores', ''],
  ['Taller Hermanos Peña', 'Carretera Norte km 4', 'Pasando la gasolinera'],
] as const;

export class Movil {
  senal: Senal = 'buena';
  viaje: Viaje | null = null;
  readonly telefono: Telefono;
  readonly ritmo: Ritmo;
  readonly id: string;
  readonly nombre: string;
  readonly base = abrirSqlite();
  private mundo: Mundo;

  constructor(mundo: Mundo, nombre: string) {
    this.mundo = mundo;
    this.nombre = nombre;
    this.id = mundo.servicio.crearChofer(nombre);
    const { ficha } = mundo.servicio.vincular(mundo.servicio.codigoPara(this.id))!;
    this.telefono = new Telefono(this.base, this.pedir, () => crypto.randomUUID());
    this.telefono.ligar(this.id);
    this.ritmo = new Ritmo(this.telefono, () => ficha, () => mundo.cambio());
  }

  ponSenal(s: Senal): void {
    this.senal = s;
    if (s !== 'sin') this.ritmo.ya();
    this.mundo.cambio();
  }

  private viajar = async (va: boolean, que: string, muere: boolean) => {
    this.viaje = { n: ++this.mundo.viajes, va, que, muere };
    this.mundo.cambio();
    await dormir(TRAMO);
    this.viaje = null;
    this.mundo.cambio();
  };

  private pedir: Pedir = async (ruta, init) => {
    const n = typeof init.body === 'string' ? (JSON.parse(init.body).operaciones as unknown[]).length : 0;
    const que = ruta.startsWith('/fotos') ? 'Foto' : n === 0 ? '¿Hay cambios?' : n === 1 ? '1 cambio' : `${n} cambios`;
    const caida = this.senal === 'sin';
    await this.viajar(true, que, caida);
    if (caida) throw new Error('sin señal');
    const r = await this.mundo.app.request(ruta, init as RequestInit);
    this.mundo.cambio();
    // Las fotos sí confirman: así se ve el caso que importa, que se pierda la respuesta de la entrega.
    const pierde = (this.senal === 'pierde' && n > 0) || (this.senal as Senal) === 'sin';
    await this.viajar(false, 'Recibido', pierde);
    if (pierde) throw new Error('se perdió la respuesta');
    return r;
  };

  async entregar(lugar: number, recibe: string): Promise<void> {
    const e = this.telefono.entregas().find((x) => x.folio === `A-${101 + lugar}`)!;
    this.telefono.entregar(e.id, recibe, FIRMA, (await dibujarFoto(lugar + 1)).datos);
    this.ritmo.ya();
  }
}

export class Mundo {
  readonly base = abrirSqlite();
  readonly servicio = new Servicio(this.base);
  readonly app: ReturnType<typeof crearHttp>;
  readonly ana: Movil;
  readonly beto: Movil;
  viajes = 0;
  private clave = crypto.randomUUID();
  private alCambiar: () => void;
  private vivo = true;

  constructor(alCambiar: () => void) {
    this.alCambiar = alCambiar;
    this.app = crearHttp(this.servicio, { claveOficina: this.clave });
    this.ana = new Movil(this, 'Ana Torres');
    this.beto = new Movil(this, 'Beto Salas');
    const hoy = new Date().toLocaleDateString('sv');
    ENTREGAS.forEach(([cliente, direccion, referencia], i) =>
      this.servicio.crearEntrega({ folio: `A-${101 + i}`, fecha: hoy, orden: i + 1, cliente, direccion, referencia, chofer: i < 3 ? this.ana.id : this.beto.id }));
  }

  cambio(): void { if (this.vivo) this.alCambiar(); }
  arrancar(): void { this.ana.ritmo.ya(); this.beto.ritmo.ya(); }
  terminar(): void { this.vivo = false; for (const m of [this.ana, this.beto]) m.ritmo.detener(); }

  entregas(): Interna[] { return this.servicio.entregas(); }
  de(lugar: number): Interna { return this.entregas().find((e) => e.folio === `A-${101 + lugar}`)!; }

  /** La oficina usa la API como lo haría cualquier otro programa. Devuelve el error, si lo hay. */
  async oficina(ruta: string, method: 'PATCH' | 'POST', body: object = {}): Promise<string | null> {
    const r = await this.app.request(`/oficina${ruta}`, { method, headers: { Authorization: `Bearer ${this.clave}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    this.cambio();
    // En la vida real el teléfono pregunta cada minuto; aquí, en cuanto hay algo que ver.
    for (const m of [this.ana, this.beto]) if (m.senal !== 'sin') m.ritmo.ya();
    return r.ok ? null : ((await r.json()) as { error: string }).error;
  }
}
