import type { Foto } from '../movil/Chofer.tsx';

/** El navegador no abre la cámara: dibuja una caja frente a una puerta. El archivo sí es un JPEG de verdad. */
export async function dibujarFoto(n: number): Promise<Foto> {
  const l = document.createElement('canvas');
  [l.width, l.height] = [800, 600];
  const d = l.getContext('2d')!;
  const caja = (color: string, x: number, y: number, w: number, h: number) => { d.fillStyle = color; d.fillRect(x, y, w, h); };
  caja(['#d9c8a9', '#b9c7c9', '#d3b3a2', '#c9cfae'][n % 4]!, 0, 0, 800, 460);
  caja('#8d8a80', 0, 460, 800, 140);
  caja('#57534a', 430, 60, 260, 400);
  caja(['#2f5d50', '#7a3b2e', '#35507a', '#6b5320'][n % 4]!, 446, 76, 228, 384);
  d.fillStyle = '#e8c766';
  d.beginPath(); d.arc(648, 280, 11, 0, 7); d.fill();
  const x = 150 + (n % 3) * 40;
  d.fillStyle = 'rgba(0,0,0,.22)';
  d.beginPath(); d.ellipse(x + 140, 548, 190, 22, 0, 0, 7); d.fill();
  caja('#b98a52', x, 330, 280, 214);
  caja('#a47640', x, 330, 280, 40);
  caja('#e6d6b4', x + 118, 330, 44, 214);
  caja('#fff', x + 22, 420, 84, 62);
  d.fillStyle = '#222';
  for (let i = 0; i < 14; i++) d.fillRect(x + 30 + i * 5, 430, i % 3 ? 2 : 3, 30);
  d.font = '700 15px sans-serif';
  d.fillText(`A-${100 + n}`, x + 40, 476);
  const blob = await new Promise<Blob>((si) => l.toBlob((b) => si(b!), 'image/jpeg', 0.7));
  return { datos: new Uint8Array(await blob.arrayBuffer()), uri: URL.createObjectURL(blob) };
}
