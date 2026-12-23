import { espera, type Fin, type Telefono } from './telefono.ts';

/** Decide cuándo sincronizar: ya, si algo cambió; más tarde, si no hubo señal. */
export class Ritmo {
  fin: Fin | null = null;
  trabajando = false;
  private reloj: ReturnType<typeof setTimeout> | undefined;
  private fallos = 0;
  private pedida = 0;
  private detenido = false;
  private telefono: Pick<Telefono, 'sincronizar'>;
  private ficha: () => string;
  private alCambiar: () => void;
  private azar: () => number;

  constructor(telefono: Pick<Telefono, 'sincronizar'>, ficha: () => string, alCambiar: () => void, azar: () => number = Math.random) {
    this.telefono = telefono;
    this.ficha = ficha;
    this.alCambiar = alCambiar;
    this.azar = azar;
  }

  ya = (): void => {
    clearTimeout(this.reloj);
    const esta = ++this.pedida;
    this.trabajando = true;
    this.alCambiar();
    void this.telefono.sincronizar(this.ficha()).then((fin) => {
      if (this.detenido || esta !== this.pedida) return; // Contesta la última que se pidió.
      this.trabajando = false;
      this.fin = fin;
      this.fallos = fin === 'al_dia' ? 0 : this.fallos + 1;
      clearTimeout(this.reloj);
      if (fin !== 'sin_acceso') this.reloj = setTimeout(this.ya, fin === 'al_dia' ? 60_000 : espera(this.fallos - 1, this.azar));
      this.alCambiar();
    });
  };

  /** Tras cerrar una entrega: deja unos segundos para arrepentirse. Si la aplicación se cierra antes, sale al abrirla. */
  pronto = (): void => {
    clearTimeout(this.reloj);
    this.reloj = setTimeout(this.ya, 5_000);
    this.alCambiar();
  };

  detener(): void {
    this.detenido = true;
    clearTimeout(this.reloj);
  }
}
