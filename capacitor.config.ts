import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.matrixel.app',
  appName: 'Matrixel',
  webDir: 'dist',
  server: {
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
  },
  plugins: {
    // Must stay false: global CapacitorHttp patching breaks Firebase Firestore WebChannel streams on Android.
    // native-direct calls CapacitorHttp.request() explicitly via nativeFetch instead.
    CapacitorHttp: {
      enabled: false,
    },
  },
};

export default config;
