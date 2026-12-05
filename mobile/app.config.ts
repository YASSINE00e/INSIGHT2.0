import type { ExpoConfig } from 'expo/config';

const demoProject = (process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'demo-insight').startsWith('demo-');

export default {
  name: 'INSIGHT Client',
  slug: 'insight-client',
  scheme: 'insight-client',
  version: '0.3.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  ios: { bundleIdentifier: 'com.insight.client' },
  android: { package: 'com.insight.client' },
  web: { bundler: 'metro', output: 'single' },
  plugins: [
    'expo-router',
    ['expo-build-properties', { android: { usesCleartextTraffic: demoProject } }],
    ['expo-image-picker', {
      cameraPermission: 'Take a photo of a receipt to capture a transaction.',
      photosPermission: 'Select a receipt from your photo library.',
      microphonePermission: false,
    }],
  ],
} satisfies ExpoConfig;
