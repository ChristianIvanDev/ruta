import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withAndroidManifest } from 'expo/config-plugins';

/**
 * Lo normal está en app.json. Con RUTA_PRUEBA=1 se permite además http, para que la prueba en el
 * teléfono virtual llegue al servidor de la misma máquina. El instalador que se entrega no lo lleva.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const c = config as ExpoConfig;
  if (process.env.RUTA_PRUEBA !== '1') return c;
  return withAndroidManifest(c, (m) => {
    m.modResults.manifest.application![0]!.$['android:usesCleartextTraffic'] = 'true';
    return m;
  });
};
