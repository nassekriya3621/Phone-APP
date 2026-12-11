import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sleephealth.app',
  appName: '健康生活',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
};

export default config;
