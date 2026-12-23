import { useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { Boton, Campo, Falla, Pantalla } from './piezas.tsx';
import { c, f } from './tema.ts';

export function Vincular({ servidorPrevio, porEnviar, vincular }: { servidorPrevio: string; porEnviar: number; vincular: (servidor: string, codigo: string) => Promise<void> }) {
  const [servidor, ponServidor] = useState(servidorPrevio);
  const [codigo, ponCodigo] = useState('');
  const [falla, ponFalla] = useState<string | null>(null);
  const [ocupado, ponOcupado] = useState(false);

  const ligar = async () => {
    ponFalla(null);
    ponOcupado(true);
    try {
      await vincular(servidor.trim().replace(/\/+$/, ''), codigo);
    } catch (e) {
      ponFalla(e instanceof Error ? e.message : 'No se pudo ligar.');
    } finally {
      ponOcupado(false);
    }
  };

  return (
    <Pantalla titulo="Ligar este teléfono">
      <ScrollView contentContainerStyle={e.hoja} keyboardShouldPersistTaps="handled">
        <Text style={e.texto}>Pide a la oficina la dirección del servidor y un código. El código sirve una vez y dura 10 minutos.</Text>
        {porEnviar > 0 ? <Text style={e.aviso}>Tienes {porEnviar} por enviar guardadas en este teléfono. Se envían cuando vuelvas a ligarlo.</Text> : null}
        <Campo nombre="Dirección del servidor" value={servidor} onChangeText={ponServidor} placeholder="https://" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <Campo nombre="Código" value={codigo} onChangeText={ponCodigo} autoCapitalize="characters" autoCorrect={false} maxLength={14} />
        <Falla>{falla}</Falla>
        <Boton alTocar={() => void ligar()} apagado={ocupado || !servidor || !codigo}>{ocupado ? 'Ligando…' : 'Ligar teléfono'}</Boton>
      </ScrollView>
    </Pantalla>
  );
}

const e = StyleSheet.create({
  hoja: { padding: 18, gap: 18 },
  texto: { fontFamily: f.normal, fontSize: 17, lineHeight: 25, color: c.tinta },
  aviso: { fontFamily: f.media, fontSize: 16, lineHeight: 23, color: c.tinta, backgroundColor: c.amarilloSuave, padding: 12, borderRadius: 8 },
});
