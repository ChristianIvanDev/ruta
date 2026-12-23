import { useEffect, useState } from 'react';
import { BackHandler, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MOTIVOS } from '../nucleo/modelo.ts';
import type { Aviso, Fin, Telefono, Vista } from '../nucleo/telefono.ts';
import { Firma, hayFirma } from './Firma.tsx';
import { Boton, Campo, Falla, Pantalla } from './piezas.tsx';
import { c, f } from './tema.ts';

export interface Foto { datos: Uint8Array; uri: string }
export interface Aparato { tomarFoto: () => Promise<Foto | null>; abrirMapa: (direccion: string) => void }

type Lugar = { en: 'lista' } | { en: 'detalle' | 'entregar' | 'fallar'; id: string };

interface Props { telefono: Telefono; nombre: string; fin: Fin | null; trabajando: boolean; sincronizar: () => void; pronto: () => void; aparato: Aparato }

const ESTADO = { pendiente: 'Pendiente', entregada: 'Entregada', no_entregada: 'No entregada', cancelada: 'Cancelada' } as const;

export function Chofer({ telefono, nombre, fin, trabajando, sincronizar, pronto, aparato }: Props) {
  const [lugar, ir] = useState<Lugar>({ en: 'lista' });
  const entregas = telefono.entregas();
  const actual = lugar.en === 'lista' ? undefined : entregas.find((e) => e.id === lugar.id);

  const volver = () => ir(lugar.en === 'entregar' || lugar.en === 'fallar' ? { en: 'detalle', id: lugar.id } : { en: 'lista' });
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const s = BackHandler.addEventListener('hardwareBackPress', () => {
      if (lugar.en === 'lista') return false;
      volver();
      return true;
    });
    return () => s.remove();
  });

  const hecho = (id: string) => { pronto(); ir({ en: 'detalle', id }); };

  if (lugar.en !== 'lista' && !actual) {
    return (
      <Pantalla titulo="Ya no está en tu ruta" alVolver={() => ir({ en: 'lista' })}>
        <View style={e.hoja}>
          <Text style={e.texto}>La oficina le dio esta entrega a otra persona. Lo que ya habías hecho en ella está guardado.</Text>
          <Boton alTocar={() => ir({ en: 'lista' })}>Ver mis entregas</Boton>
        </View>
      </Pantalla>
    );
  }
  // Si la oficina la cierra mientras el chofer captura, se ve el detalle y no un formulario que ya no sirve.
  if (actual && lugar.en === 'entregar' && actual.estado === 'pendiente') {
    return <Entregar entrega={actual} aparato={aparato} alVolver={volver} guardar={(r, t, x) => { telefono.entregar(actual.id, r, t, x); hecho(actual.id); }} />;
  }
  if (actual && lugar.en === 'fallar' && actual.estado === 'pendiente') {
    return <Fallar entrega={actual} aparato={aparato} alVolver={volver} guardar={(m, x) => { telefono.fallar(actual.id, m, x); hecho(actual.id); }} />;
  }
  if (actual) {
    return (
      <Detalle
        key={actual.id} entrega={actual} alVolver={() => ir({ en: 'lista' })} abrirMapa={() => aparato.abrirMapa(actual.direccion)}
        entregar={() => ir({ en: 'entregar', id: actual.id })} fallar={() => ir({ en: 'fallar', id: actual.id })}
        referencia={(v) => { telefono.cambiarReferencia(actual.id, v); pronto(); }}
        deshacer={() => { telefono.deshacer(actual.id); sincronizar(); }}
      />
    );
  }

  const faltan = entregas.filter((x) => x.estado === 'pendiente');
  const cerradas = entregas.filter((x) => x.estado !== 'pendiente').reverse();
  return (
    <Pantalla titulo={faltan.length === 0 ? 'Sin entregas pendientes' : faltan.length === 1 ? 'Falta 1 entrega' : `Faltan ${faltan.length} entregas`} sobre={nombre}>
      <Senal fin={fin} trabajando={trabajando} porEnviar={telefono.porEnviar()} sincronizar={sincronizar} />
      <ScrollView contentContainerStyle={e.hoja}>
        {telefono.avisos().map((a) => (
          <TarjetaAviso key={a.id} aviso={a} entrega={entregas.find((x) => x.id === a.entrega)} resolver={(mia) => { telefono.resolver(a.id, mia); sincronizar(); }} />
        ))}
        {entregas.length === 0 ? <Text style={e.texto}>{fin === 'al_dia' ? 'La oficina no te ha asignado entregas.' : 'Tus entregas aparecen aquí en cuanto haya señal.'}</Text> : null}
        {faltan.map((x) => <Tarjeta key={x.id} entrega={x} abrir={() => ir({ en: 'detalle', id: x.id })} />)}
        {cerradas.length > 0 ? <Text accessibilityRole="header" style={e.seccion}>Cerradas</Text> : null}
        {cerradas.map((x) => <Tarjeta key={x.id} entrega={x} abrir={() => ir({ en: 'detalle', id: x.id })} />)}
      </ScrollView>
    </Pantalla>
  );
}

function Senal({ fin, trabajando, porEnviar, sincronizar }: { fin: Fin | null; trabajando: boolean; porEnviar: number; sincronizar: () => void }) {
  const guardadas = porEnviar === 1 ? '1 cambio guardado aquí' : `${porEnviar} cambios guardados aquí`;
  const bien = fin === 'al_dia' && porEnviar === 0;
  const texto =
    bien ? 'Todo enviado' :
    fin === 'sin_senal' ? (porEnviar ? `Sin señal. ${guardadas}` : 'Sin señal. Puedes seguir trabajando') :
    fin === 'error_servidor' ? `El servidor falló${porEnviar ? `. ${guardadas}` : ''}` :
    porEnviar ? guardadas : 'Buscando tus entregas';
  return (
    <View style={[e.senal, bien && { backgroundColor: c.verdeSuave }]}>
      <Text accessibilityLiveRegion="polite" style={e.senalTexto}>{texto}</Text>
      {bien ? null : (
        <Pressable accessibilityRole="button" disabled={trabajando} onPress={sincronizar} style={e.enviar}>
          <Text style={e.enviarTexto}>{trabajando ? 'Enviando…' : 'Reintentar'}</Text>
        </Pressable>
      )}
    </View>
  );
}

function Tarjeta({ entrega: x, abrir }: { entrega: Vista; abrir: () => void }) {
  const cerrada = x.estado !== 'pendiente';
  return (
    <Pressable accessibilityRole="button" onPress={abrir} style={({ pressed }) => [e.tarjeta, cerrada && e.cerrada, pressed && { borderColor: c.verde }]}>
      <View style={[e.numero, cerrada && { backgroundColor: x.estado === 'entregada' ? c.verde : c.gris }]}>
        <Text style={[e.numeroTexto, cerrada && { color: c.blanco }]}>{x.estado === 'entregada' ? '✓' : cerrada ? '×' : x.orden}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={e.cliente}>{x.cliente}</Text>
        <Text style={e.chico}>{x.direccion}</Text>
        {cerrada ? <Text style={[e.chico, { fontFamily: f.media }]}>{x.estado === 'entregada' ? `Recibió ${x.recibe}` : (x.motivo ?? ESTADO[x.estado])}</Text> : null}
        {x.porEnviar > 0 ? <Text style={e.porEnviar}>Por enviar</Text> : null}
      </View>
    </Pressable>
  );
}

function TarjetaAviso({ aviso, entrega, resolver }: { aviso: Aviso; entrega: Vista | undefined; resolver: (mia: boolean) => void }) {
  const { resultado: r, operacion: o } = aviso;
  const choque = r.paso === 'conflicto' && o.tipo === 'referencia' && entrega !== undefined;
  const texto =
    r.paso === 'conflicto' ? 'La oficina y tú cambiaron las señas. ¿Cuáles se quedan?' :
    r.paso === 'doble' ? 'Ya la había cerrado otra persona. Tu foto y tu firma quedaron en el historial.' :
    r.paso === 'revisar' ? (r.causa === 'cancelada' ? 'La oficina la había cancelado, pero tú ya la entregaste. Cuenta como entregada y la oficina va a revisarla.' : 'La oficina ya se la había dado a otra persona. Cuenta tu entrega y la oficina va a revisarla.') :
    r.paso === 'rechazada' ? `No se pudo registrar. ${r.porque} Avisa a la oficina.` : '';
  return (
    <View accessibilityRole="alert" style={e.aviso}>
      <Text style={e.cliente}>{aviso.cliente}</Text>
      <Text style={e.texto}>{texto}</Text>
      {choque ? (
        <>
          <View style={e.version}><Text style={e.chico}>Tú escribiste</Text><Text style={e.texto}>{o.valor || 'Sin señas'}</Text></View>
          <View style={e.version}><Text style={e.chico}>La oficina escribió</Text><Text style={e.texto}>{r.actual || 'Sin señas'}</Text></View>
          <Boton alTocar={() => resolver(true)}>Dejar las mías</Boton>
          <Boton tono="claro" alTocar={() => resolver(false)}>Dejar las de la oficina</Boton>
        </>
      ) : <Boton tono="claro" alTocar={() => resolver(false)}>Enterado</Boton>}
    </View>
  );
}

function Detalle({ entrega: x, alVolver, abrirMapa, entregar, fallar, referencia, deshacer }: {
  entrega: Vista; alVolver: () => void; abrirMapa: () => void; entregar: () => void; fallar: () => void; referencia: (v: string) => void; deshacer: () => void;
}) {
  const [editando, editar] = useState<string | null>(null);
  return (
    <Pantalla titulo={x.cliente} sobre={`Folio ${x.folio}`} alVolver={alVolver}>
      <ScrollView contentContainerStyle={e.hoja} keyboardShouldPersistTaps="handled">
        {x.estado !== 'pendiente' ? (
          <View style={[e.cierre, x.estado !== 'entregada' && { backgroundColor: c.linea }]}>
            <Text style={e.cierreTitulo}>{ESTADO[x.estado]}</Text>
            {x.recibe ? <Text style={e.texto}>Recibió {x.recibe}</Text> : null}
            {x.motivo ? <Text style={e.texto}>{x.motivo}</Text> : null}
            {x.porEnviar > 0 ? <Text style={e.texto}>Guardada en tu teléfono. Se envía sola en cuanto haya señal.</Text> : null}
          </View>
        ) : null}
        <View style={{ gap: 4 }}>
          <Text style={e.chico}>Dirección</Text>
          <Text style={e.direccion}>{x.direccion}</Text>
        </View>
        <Boton tono="claro" alTocar={abrirMapa}>Abrir en el mapa</Boton>
        {editando === null ? (
          <View style={{ gap: 4 }}>
            <Text style={e.chico}>Señas del lugar</Text>
            <Text style={e.texto}>{x.referencia || 'Sin señas'}</Text>
            <Pressable accessibilityRole="button" onPress={() => editar(x.referencia)} style={e.liga}><Text style={e.ligaTexto}>Cambiar señas</Text></Pressable>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <Campo nombre="Señas del lugar" value={editando} onChangeText={editar} multiline maxLength={300} />
            <Boton alTocar={() => { referencia(editando.trim()); editar(null); }}>Guardar señas</Boton>
            <Boton tono="claro" alTocar={() => editar(null)}>Dejarlas como estaban</Boton>
          </View>
        )}
        {x.sePuedeDeshacer ? <Boton tono="claro" alTocar={deshacer}>Deshacer lo último</Boton> : null}
      </ScrollView>
      {x.estado === 'pendiente' && editando === null ? (
        <View style={e.pie}>
          <Boton alTocar={entregar}>Entregar</Boton>
          <Boton tono="rojo" alTocar={fallar}>No se pudo entregar</Boton>
        </View>
      ) : null}
    </Pantalla>
  );
}

function CapturaFoto({ foto, poner, aparato, nombre }: { foto: Foto | null; poner: (x: Foto) => void; aparato: Aparato; nombre: string }) {
  const [falla, ponFalla] = useState<string | null>(null);
  const tomar = async () => {
    ponFalla(null);
    try {
      const x = await aparato.tomarFoto();
      if (x) poner(x);
    } catch (err) {
      ponFalla(err instanceof Error ? err.message : 'No se pudo tomar la foto.');
    }
  };
  return (
    <View style={{ gap: 8 }}>
      <Text style={e.nombre}>{nombre}</Text>
      {foto ? <Image source={{ uri: foto.uri }} style={e.foto} resizeMode="cover" accessibilityLabel="Foto tomada" /> : null}
      <Boton tono="claro" alTocar={() => void tomar()}>{foto ? 'Tomar otra' : 'Tomar foto'}</Boton>
      <Falla>{falla}</Falla>
    </View>
  );
}

function Entregar({ entrega, aparato, alVolver, guardar }: { entrega: Vista; aparato: Aparato; alVolver: () => void; guardar: (recibe: string, firma: string, foto: Uint8Array) => void }) {
  const [foto, ponFoto] = useState<Foto | null>(null);
  const [recibe, ponRecibe] = useState('');
  const [firma, ponFirma] = useState('');
  const [firmando, ponFirmando] = useState(false);
  const [falla, ponFalla] = useState<string | null>(null);
  useEffect(() => ponFalla(null), [foto, recibe, firma]);

  const cerrar = () => {
    const falta = [!foto && 'la foto', !recibe.trim() && 'el nombre de quien recibe', !hayFirma(firma) && 'la firma'].filter(Boolean);
    if (falta.length || !foto) return ponFalla(`Falta ${falta.join(', ').replace(/, ([^,]*)$/, ' y $1')}.`);
    try {
      guardar(recibe, firma, foto.datos);
    } catch (err) {
      ponFalla(err instanceof Error ? err.message : 'No se pudo guardar.');
    }
  };

  return (
    <Pantalla titulo="Entregar" sobre={entrega.cliente} alVolver={alVolver}>
      <ScrollView contentContainerStyle={e.hoja} scrollEnabled={!firmando} keyboardShouldPersistTaps="handled">
        <CapturaFoto nombre="Foto de lo entregado" foto={foto} poner={ponFoto} aparato={aparato} />
        <Campo nombre="Nombre de quien recibe" value={recibe} onChangeText={ponRecibe} maxLength={80} autoCapitalize="words" />
        <Firma trazos={firma} alCambiar={ponFirma} alFirmar={ponFirmando} />
        <Falla>{falla}</Falla>
      </ScrollView>
      <View style={e.pie}><Boton alTocar={cerrar}>Guardar entrega</Boton></View>
    </Pantalla>
  );
}

function Fallar({ entrega, aparato, alVolver, guardar }: { entrega: Vista; aparato: Aparato; alVolver: () => void; guardar: (motivo: string, foto: Uint8Array | null) => void }) {
  const [motivo, ponMotivo] = useState<string | null>(null);
  const [foto, ponFoto] = useState<Foto | null>(null);
  const [falla, ponFalla] = useState<string | null>(null);
  return (
    <Pantalla titulo="No se pudo entregar" sobre={entrega.cliente} alVolver={alVolver}>
      <ScrollView contentContainerStyle={e.hoja}>
        <View accessibilityRole="radiogroup" accessibilityLabel="¿Qué pasó?" style={{ gap: 8 }}>
          <Text style={e.nombre}>¿Qué pasó?</Text>
          {MOTIVOS.map((m) => (
            <Pressable key={m} accessibilityRole="radio" accessibilityState={{ checked: m === motivo }} aria-checked={m === motivo} onPress={() => { ponMotivo(m); ponFalla(null); }} style={[e.motivo, m === motivo && e.elegido]}>
              <View style={[e.punto, m === motivo && { borderColor: c.verde, borderWidth: 7 }]} />
              <Text style={[e.texto, { flex: 1 }]}>{m}</Text>
            </Pressable>
          ))}
        </View>
        <CapturaFoto nombre="Foto del lugar (opcional)" foto={foto} poner={ponFoto} aparato={aparato} />
        <Falla>{falla}</Falla>
      </ScrollView>
      <View style={e.pie}>
        <Boton alTocar={() => {
          if (!motivo) return ponFalla('Elige qué pasó.');
          try { guardar(motivo, foto?.datos ?? null); } catch (err) { ponFalla(err instanceof Error ? err.message : 'No se pudo guardar.'); }
        }}>Guardar</Boton>
      </View>
    </Pantalla>
  );
}

const e = StyleSheet.create({
  hoja: { padding: 14, gap: 14 },
  texto: { fontFamily: f.normal, fontSize: 17, lineHeight: 24, color: c.tinta },
  chico: { fontFamily: f.normal, fontSize: 15, lineHeight: 20, color: c.gris },
  nombre: { fontFamily: f.media, fontSize: 16, color: c.tinta },
  seccion: { fontFamily: f.fuerte, fontSize: 17, color: c.tinta, marginTop: 6 },
  senal: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.amarillo, paddingHorizontal: 14, minHeight: 48 },
  senalTexto: { flex: 1, fontFamily: f.media, fontSize: 16, lineHeight: 20, color: c.tinta, paddingVertical: 6 },
  enviar: { minHeight: 44, justifyContent: 'center' },
  enviarTexto: { fontFamily: f.fuerte, fontSize: 16, color: c.tinta, textDecorationLine: 'underline' },
  tarjeta: { flexDirection: 'row', gap: 12, padding: 12, backgroundColor: c.blanco, borderRadius: 8, borderWidth: 1.5, borderColor: c.linea },
  cerrada: { backgroundColor: 'transparent' },
  numero: { width: 40, height: 40, borderRadius: 6, backgroundColor: c.amarillo, alignItems: 'center', justifyContent: 'center' },
  numeroTexto: { fontFamily: f.fuerte, fontSize: 20, lineHeight: 26, color: c.tinta },
  cliente: { fontFamily: f.fuerte, fontSize: 18, lineHeight: 23, color: c.tinta },
  porEnviar: { alignSelf: 'flex-start', fontFamily: f.media, fontSize: 14, color: c.tinta, backgroundColor: c.amarillo, borderRadius: 4, paddingHorizontal: 7, paddingVertical: 2, marginTop: 4, overflow: 'hidden' },
  aviso: { gap: 10, padding: 14, backgroundColor: c.amarilloSuave, borderRadius: 8, borderWidth: 1.5, borderColor: c.amarillo },
  version: { backgroundColor: c.blanco, borderRadius: 6, padding: 10 },
  cierre: { backgroundColor: c.verdeSuave, borderRadius: 8, padding: 14, gap: 2 },
  cierreTitulo: { fontFamily: f.fuerte, fontSize: 20, lineHeight: 26, color: c.tinta },
  direccion: { fontFamily: f.media, fontSize: 20, lineHeight: 27, color: c.tinta },
  liga: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  ligaTexto: { fontFamily: f.media, fontSize: 17, color: c.verde, textDecorationLine: 'underline' },
  pie: { padding: 14, gap: 10, backgroundColor: c.blanco, borderTopWidth: 1.5, borderColor: c.linea },
  foto: { width: '100%', aspectRatio: 4 / 3, borderRadius: 8, backgroundColor: c.linea },
  motivo: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingHorizontal: 14, backgroundColor: c.blanco, borderRadius: 8, borderWidth: 1.5, borderColor: c.linea },
  elegido: { borderColor: c.verde, backgroundColor: c.verdeSuave },
  punto: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.gris, backgroundColor: c.blanco },
});
