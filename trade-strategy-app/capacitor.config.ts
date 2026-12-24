import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tradestrategy.app',
  appName: '交易策',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
};

export default config;
