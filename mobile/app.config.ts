import type { ExpoConfig } from 'expo/config';

const demoProject = (process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'demo-insight').startsWith('demo-');
const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
const googleServicesFile = process.env.ANDROID_GOOGLE_SERVICES_FILE;

export default {
  name: 'Flowy',
  slug: 'insight-client',
  scheme: 'insight-client',
  version: '1.0.0',
  icon: './assets/flowy-icon.png',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  ios: { bundleIdentifier: 'com.insight.client' },
  android: {
    package: 'com.insight.client',
    adaptiveIcon: { foregroundImage: './assets/flowy-adaptive-icon.png', backgroundColor: '#000027' },
    ...(googleServicesFile ? { googleServicesFile } : {}),
  },
  ...(projectId ? { extra: { eas: { projectId } } } : {}),
  web: { bundler: 'metro', output: 'single', favicon: './assets/flowy-favicon.png' },
  plugins: [
    'expo-router',
    ['expo-notifications', { defaultChannel: 'accounting' }],
    ['expo-build-properties', { android: { usesCleartextTraffic: demoProject } }],
    ['expo-image-picker', {
      cameraPermission: 'Take a photo of a receipt to capture a transaction.',
      photosPermission: 'Select a receipt from your photo library.',
      microphonePermission: false,
    }],
  ],
} satisfies ExpoConfig;
