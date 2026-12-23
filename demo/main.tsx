import letraNormal from '@fontsource/overpass/files/overpass-latin-400-normal.woff2?url';
import letraMedia from '@fontsource/overpass/files/overpass-latin-600-normal.woff2?url';
import letraFuerte from '@fontsource/overpass/files/overpass-latin-800-normal.woff2?url';
import { useEffect, useReducer, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { View } from 'react-native';
import { Chofer } from '../movil/Chofer.tsx';
import { DESCARGO } from '../movil/Descargo.tsx';
import { c } from '../movil/tema.ts';
import { Camino } from './Camino.tsx';
import './estilo.css';
import { dibujarFoto } from './foto.ts';
import { Mundo } from './mundo.ts';
import { Oficina } from './Oficina.tsx';
import { SITUACIONES } from './situaciones.ts';
import { cargarSqlite } from './sqljs.ts';

let tomas = 0;
const aparato = {
  tomarFoto: () => dibujarFoto(++tomas),
  abrirMapa: (d: string) => void window.open(`https://www.openstreetmap.org/search?query=${encodeURIComponent(d)}`, '_blank', 'noopener,noreferrer'),
};

const guardado = (): boolean => { try { return localStorage.getItem('ruta-descargo') === '1'; } catch { return false; } };

/** Espera a que los teléfonos terminen lo que están enviando. */
async function calma(m: Mundo): Promise<void> {
  do await new Promise((si) => setTimeout(si, 80)); while (m.ana.ritmo.trabajando || m.beto.ritmo.trabajando);
}

function Descargo() {
  const d = useRef<HTMLDialogElement>(null);
  const acepto = useRef(false);
  useEffect(() => { if (!guardado()) d.current?.showModal(); }, []);
  const aceptar = () => {
    try { localStorage.setItem('ruta-descargo', '1'); } catch { /* sin almacenamiento, se pregunta la próxima vez */ }
    acepto.current = true;
    d.current?.close();
  };
  return (
    <dialog ref={d} aria-labelledby="descargo" onClose={() => { if (!acepto.current) d.current?.showModal(); /* Chrome deja cerrar con Escape aunque se le pida que no */ }}>
      <h2 id="descargo">Antes de empezar</h2>
      <p>Las personas, los negocios y las direcciones de esta página son inventados. Todo corre en tu navegador y se borra al cerrarla: no se envía nada.</p>
      {DESCARGO.slice(0, 2).map((t) => <p key={t}>{t}</p>)}
      <p>Se entrega como está, sin garantía.</p>
      <button type="button" className="fuerte" onClick={aceptar}>Entiendo y acepto</button>
    </dialog>
  );
}

function App() {
  const [, pintar] = useReducer((n: number) => n + 1, 0);
  const [mundo, ponMundo] = useState(() => new Mundo(() => pintar()));
  const [ver, ponVer] = useState<'ana' | 'beto'>('ana');
  const [abierta, abrir] = useState<string | null>(null);
  const [sit, ponSit] = useState<{ id: string; paso: number } | null>(null);
  const [ocupado, ponOcupado] = useState(false);
  useEffect(() => { mundo.arrancar(); return () => mundo.terminar(); }, [mundo]);

  const correr = async (m: Mundo, id: string, paso: number) => {
    const p = SITUACIONES.find((s) => s.id === id)!.pasos[paso]!;
    ponSit({ id, paso });
    if (p.ver) ponVer(p.ver);
    if (p.abre !== undefined) abrir(`A-${101 + p.abre}`);
    ponOcupado(true);
    await p.hacer?.(m);
    // El paso siguiente cuenta con que este ya llegó a todos.
    await calma(m);
    ponOcupado(false);
  };
  const nuevo = (): Mundo => {
    const m = new Mundo(() => pintar());
    ponMundo(m);
    ponVer('ana');
    abrir(null);
    ponSit(null);
    return m;
  };
  const empezar = async (id: string) => {
    const m = nuevo();
    ponSit({ id, paso: 0 });
    // Primero el teléfono recibe sus entregas; si no, no habría nada que entregar sin señal.
    ponOcupado(true);
    await calma(m);
    await correr(m, id, 0);
  };

  const movil = mundo[ver];
  const s = SITUACIONES.find((x) => x.id === sit?.id);
  const ultimo = s && sit ? sit.paso === s.pasos.length - 1 : false;
  return (
    <>
      <Descargo />
      <header>
        <div className="letrero"><h1>Ruta</h1></div>
        <div>
          <p className="lema">Entregas con foto y firma que no se pierden cuando se va la señal.</p>
          <p>Es la aplicación del teléfono, con su base de datos y su servidor, funcionando aquí mismo. Lo único simulado es la red y la cámara. <a href="https://github.com/ChristianIvanDev/ruta">Ver el código</a></p>
        </div>
      </header>
      <main>
        <section className="situaciones" aria-label="Situaciones">
          <div className="opciones">
            {SITUACIONES.map((x) => <button key={x.id} type="button" aria-pressed={sit?.id === x.id} disabled={ocupado} onClick={() => void empezar(x.id)}>{x.nombre}</button>)}
          </div>
          <div className="relato" aria-live="polite">
            {s && sit ? (
              <>
                <p><b>{sit.paso + 1} de {s.pasos.length}</b> {s.pasos[sit.paso]!.dice}</p>
                {ultimo
                  ? <button type="button" className="fuerte" onClick={() => nuevo()}>Empezar de cero</button>
                  : <button type="button" className="fuerte" disabled={ocupado} onClick={() => void correr(mundo, s.id, sit.paso + 1)}>Siguiente</button>}
              </>
            ) : <p>Elige una situación para verla paso a paso, o usa el teléfono y la oficina por tu cuenta.</p>}
          </div>
        </section>
        <div className="escena">
          <section aria-label="Teléfono" className="lado">
            <div className="pestanas" role="group" aria-label="De quién es el teléfono">
              {(['ana', 'beto'] as const).map((q) => <button key={q} type="button" aria-pressed={ver === q} onClick={() => ponVer(q)}>Teléfono de {mundo[q].nombre.split(' ')[0]}</button>)}
            </div>
            <div className="telefono">
              <View style={{ flex: 1, backgroundColor: c.papel }}>
                <Chofer key={`${movil.id}-${sit?.id ?? ''}`} telefono={movil.telefono} nombre={movil.nombre} fin={movil.ritmo.fin} trabajando={movil.ritmo.trabajando} sincronizar={movil.ritmo.ya} pronto={movil.ritmo.pronto} aparato={aparato} />
              </View>
            </div>
          </section>
          <Camino movil={movil} />
          <section aria-labelledby="oficina" className="oficina">
            <h2 id="oficina">Oficina</h2>
            <Oficina mundo={mundo} abierta={abierta} abrir={abrir} />
          </section>
        </div>
      </main>
    </>
  );
}

const letras = [['Overpass_400Regular', letraNormal], ['Overpass_600SemiBold', letraMedia], ['Overpass_800ExtraBold', letraFuerte]] as const;
for (const [nombre, url] of letras) document.fonts.add(new FontFace(nombre, `url("${url}")`, { display: 'swap' }));
await cargarSqlite();
createRoot(document.getElementById('raiz')!).render(<App />);
