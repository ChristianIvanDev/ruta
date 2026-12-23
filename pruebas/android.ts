/**
 * Prueba la aplicación instalada en un Android de verdad o virtual, contra la API de verdad.
 * Uso: node pruebas/android.ts ruta-prueba.apk  (compilada con RUTA_PRUEBA=1, con adb conectado)
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { crearHttp } from '../api/http.ts';
import { Servicio } from '../api/servicio.ts';
import { abrirSqlite } from '../api/sqlite.ts';

const APP = 'com.christianivandev.ruta';
const adb = (...a: string[]) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 5e7, timeout: 60_000 });
const sh = (orden: string) => adb('shell', orden);
const dormir = (ms: number) => new Promise((si) => setTimeout(si, ms));

interface Nodo { texto: string; id: string; clase: string; x1: number; y1: number; x2: number; y2: number }
function pantalla(): Nodo[] {
  try { sh('uiautomator dump /sdcard/v.xml'); } catch { return []; }
  const limpio = (t: string) => t.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  return [...adb('exec-out', 'cat', '/sdcard/v.xml').matchAll(/<node ([^>]*)>/g)].map(([, t]) => {
    const v = (k: string) => limpio(t!.match(new RegExp(` ${k}="([^"]*)"`))?.[1] ?? '');
    const [x1, y1, x2, y2] = v('bounds').match(/\d+/g)!.map(Number) as [number, number, number, number];
    return { texto: v('text') || v('content-desc'), id: v('resource-id'), clase: v('class'), x1, y1, x2, y2 };
  });
}
async function espera(que: string, sirve: (n: Nodo) => boolean, s = 40): Promise<Nodo> {
  for (const fin = Date.now() + s * 1000; Date.now() < fin; await dormir(500)) {
    const n = pantalla().filter((x) => x.x2 > x.x1 && x.y2 > x.y1).find(sirve);
    if (n) return n;
  }
  throw new Error(`No apareció: ${que}\nEn pantalla: ${pantalla().map((n) => n.texto).filter(Boolean).join(' | ')}`);
}
const ver = (t: string, s?: number) => espera(t, (n) => n.texto.includes(t), s);
const tocar = async (n: Nodo | string) => {
  const p = typeof n === 'string' ? await espera(n, (x) => x.texto === n || x.texto.startsWith(`${n},`)) : n;
  sh(`input tap ${(p.x1 + p.x2) >> 1} ${(p.y1 + p.y2) >> 1}`);
  await dormir(700);
};
const campo = async (nombre: string, valor: string, borrar = 0) => {
  await tocar(await espera(nombre, (n) => n.clase.endsWith('EditText') && (n.texto.includes(nombre) || (borrar > 0 && n.texto.startsWith('https')))));
  if (borrar) sh(`input keyevent KEYCODE_MOVE_END ${'67 '.repeat(borrar)}`);
  sh(`input text '${valor.replaceAll(' ', '%s')}'`);
  await dormir(500);
  if (nombre.startsWith('Nombre')) captura('teclado');
  if (sh('dumpsys input_method').includes('mInputShown=true')) sh('input keyevent 4'); // Atrás cierra el teclado
  await dormir(900);
};
const captura = (n: string) => writeFileSync(`capturas/${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 5e7 }));
async function hasta(que: string, sirve: () => boolean, s = 45): Promise<void> {
  for (const fin = Date.now() + s * 1000; Date.now() < fin; await dormir(300)) if (sirve()) return;
  throw new Error(`No pasó: ${que}`);
}

mkdirSync('capturas', { recursive: true });
const servicio = new Servicio(abrirSqlite(':memory:'));
const servidor = serve({ fetch: crearHttp(servicio, { claveOficina: crypto.randomUUID() }).fetch, port: 8787, hostname: '127.0.0.1' });
const chofer = servicio.crearChofer('Ana Torres');
const nueva = (n: number, cliente: string) => servicio.crearEntrega({ folio: `A-${n}`, fecha: '2026-12-22', orden: n, cliente, direccion: `Calle ${n}`, referencia: '', chofer });
const [una, dos] = [nueva(1, 'Ferreteria Lupita'), nueva(2, 'Papeleria El Lapiz')];
const de = (id: string) => servicio.entregas().find((e) => e.id === id)!;
const paso = (t: string) => console.log(`✓ ${t}`);

try {
  adb('install', '-r', process.argv[2]!);
  adb('reverse', 'tcp:8787', 'tcp:8787');
  sh(`monkey -p ${APP} -c android.intent.category.LAUNCHER 1`);
  await ver('Antes de empezar', 90);
  captura('1-descargo');
  sh('input swipe 500 1500 500 400 300');
  await tocar('Entiendo y acepto');
  await campo('Dirección del servidor', 'http://localhost:8787', 10);
  await campo('Código', servicio.codigoPara(chofer));
  await tocar('Ligar teléfono');
  await ver('Ferreteria Lupita');
  captura('2-lista');
  paso('se liga y recibe sus entregas');

  await tocar(await ver('Ferreteria Lupita'));
  await tocar('Entregar');
  await tocar('Tomar foto');
  const permiso = await espera('permiso de cámara', (n) => /permission_allow_foreground_only_button/.test(n.id) || /shutter_button/.test(n.id));
  if (permiso.id.includes('permission')) await tocar(permiso);
  // La cámara puede pedir su propio permiso la primera vez.
  for (let i = 0; i < 4; i++) {
    const n = await espera('cámara', (x) => /shutter_button|permission_(allow|deny)|confirm_button/.test(x.id));
    await tocar(n);
    if (n.id.includes('shutter')) break;
  }
  await tocar(await espera('aceptar la foto', (n) => /done_button/.test(n.id)));
  await ver('Tomar otra');
  sh('input swipe 500 1500 500 500 300');
  await campo('Nombre de quien recibe', 'Rosa Diaz');
  sh('input swipe 500 1500 500 300 300');
  const f = await ver('Espacio para firmar');
  const [w, h] = [f.x2 - f.x1, f.y2 - f.y1];
  sh(`input swipe ${f.x1 + (w >> 3)} ${f.y1 + (h >> 2)} ${f.x2 - (w >> 3)} ${f.y2 - (h >> 2)} 900`);
  await ver('Firma capturada');
  captura('3-firma');
  await tocar('Guardar entrega');
  await hasta('la entrega llega al servidor', () => de(una).estado === 'entregada');
  const foto = servicio.foto(de(una).foto!)!;
  if (foto[0] !== 0xff || foto[1] !== 0xd8 || foto.length > 1_000_000) throw new Error('La foto no llegó bien');
  if (foto.subarray(0, 4096).includes(0xe1) && Buffer.from(foto.subarray(0, 4096)).includes('GPS')) throw new Error('La foto trae la ubicación');
  writeFileSync('capturas/foto-recibida.jpg', foto);
  paso(`entrega con foto (${Math.round(foto.length / 1024)} KB) y firma`);

  await ver('Entregada');
  await tocar('Volver');
  adb('reverse', '--remove-all'); // se fue la señal
  await tocar(await ver('Papeleria El Lapiz'));
  await tocar('No se pudo entregar');
  await tocar('No había nadie');
  await tocar('Guardar');
  await ver('Guardada en tu teléfono');
  captura('4-sin-senal');
  sh(`am force-stop ${APP}`);
  sh(`monkey -p ${APP} -c android.intent.category.LAUNCHER 1`);
  await ver('Por enviar', 60);
  captura('5-tras-cerrarse');
  if (de(dos).estado !== 'pendiente') throw new Error('Llegó sin señal');
  paso('lo guardado sin señal sobrevive a que se cierre la aplicación');

  adb('reverse', 'tcp:8787', 'tcp:8787');
  await hasta('se envía sola al volver la señal', () => de(dos).estado === 'no_entregada', 90);
  await ver('Todo enviado');
  if (servicio.historial(dos).length !== 2) throw new Error('Se aplicó más de una vez');
  captura('6-enviado');
  paso('al volver la señal se envía sola, una sola vez');
} catch (e) {
  try { captura('fallo'); writeFileSync('capturas/registro.txt', adb('logcat', '-d', '-t', '1500')); } catch { /* sin teléfono */ }
  console.error(e);
  process.exitCode = 1;
} finally {
  servidor.close();
}
