import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "CCDriver",
  slug: "ccdriver-mobile",
  version: "0.1.0",
  icon: "./assets/icon.png",
  orientation: "default",
  userInterfaceStyle: "automatic",
  scheme: "ccdriver-dev",
  updates: { enabled: false },
  ios: {
    bundleIdentifier: "com.diaojunxian.ccdriver.dev",
    buildNumber: "5",
    supportsTablet: true,
    infoPlist: {
      NSLocalNetworkUsageDescription: "通过 NetBird 连接你的 Herdr。",
      NSAppTransportSecurity: { NSAllowsArbitraryLoads: true },
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: "com.diaojunxian.ccdriver.dev",
  },
  plugins: [
    [
      "expo-build-properties",
      {
        ios: { deploymentTarget: "18.0", usePrecompiledModules: false },
        android: { usesCleartextTraffic: true },
      },
    ],
    ["expo-secure-store", { configureAndroidBackup: true }],
  ],
};
export default config;
