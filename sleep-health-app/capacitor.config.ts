import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sleephealth.app',
  appName: '早睡健康值',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
};

export default config;
