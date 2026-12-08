// Granvia Partner — Expo WebView wrapper.
//
// This thin native shell simply loads the deployed universal mobile app
// (frontend/src/universal-mobile) at its /app route inside a full-screen
// WebView, then packages it as an Android APK via EAS Build.
//
// The web app already detects APK mode (window.__GRANVIA_APK__) and boots
// straight into the universal app in full-screen — we set that flag before the
// page content loads.
import { useEffect, useRef, useState } from 'react';
import {
  BackHandler, SafeAreaView, StyleSheet, ActivityIndicator, View, Platform,
  PermissionsAndroid, Alert, AppState, Linking,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  WebView,
  type WebViewNavigation,
  type WebViewMessageEvent,
} from 'react-native-webview';
import Constants from 'expo-constants';
import * as Location from 'expo-location';

// The deployed universal-app URL. Configured in app.json → extra.appUrl.
// For device testing against a local dev server use your machine's LAN IP,
// e.g. http://192.168.1.20:5199/app
const APP_URL: string =
  process.env.EXPO_PUBLIC_APP_URL ??
  (Constants.expoConfig?.extra as { appUrl?: string } | undefined)?.appUrl ??
  'https://granvia.netlify.app/universal-app';

// Marks the WebView as the packaged APK so the web app switches to full-screen
// mode and routes to the universal app.
const APP_VERSION = Constants.expoConfig?.version ?? 'unknown';
const TRUSTED_APP_ORIGIN = (() => { try { return new URL(APP_URL).origin; } catch { return APP_URL; } })();
const INJECT_BEFORE_LOAD = `
  window.__GRANVIA_APK__ = true;
  window.__GRANVIA_APP_VERSION__ = ${JSON.stringify(APP_VERSION)};
  true;
`;

type NativePositionResult = {
  position: {
    lat: number;
    lng: number;
    accuracyMeters: number | null;
    acquiredAt: string;
    permissionPrecision: 'precise';
    mocked: boolean | null;
    source: 'native_expo';
    acquisitionDurationMs: number;
    appVersion: string;
  } | null;
  error: 'permission_denied' | 'precise_required' | 'services_disabled' | 'timeout' | 'unavailable' | 'cancelled' | null;
};

export default function App() {
  const webRef = useRef<WebView>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [loading, setLoading] = useState(true);
  const waitingForLocationSettings = useRef(false);
  const locationSettingsWasBackgrounded = useRef(false);
  const locationRequestInFlight = useRef(false);
  const cancelLocationAcquisition = useRef<(() => void) | null>(null);

  // Android hardware back button navigates WebView history instead of exiting.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const onBack = () => {
      if (canGoBack && webRef.current) {
        webRef.current.goBack();
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBack);
    return () => sub.remove();
  }, [canGoBack]);

  const onNav = (nav: WebViewNavigation) => setCanGoBack(nav.canGoBack);

  const sendCurrentPositionResult = (result: NativePositionResult) => {
    webRef.current?.injectJavaScript(`
      window.dispatchEvent(new CustomEvent('granvia-current-position', {
        detail: ${JSON.stringify(result)}
      }));
      true;
    `);
  };

  const sendLocationSettingsResult = (retry: boolean) => {
    webRef.current?.injectJavaScript(`
      window.dispatchEvent(new CustomEvent('granvia-location-settings-return', {
        detail: ${JSON.stringify({ retry })}
      }));
      true;
    `);
  };

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        cancelLocationAcquisition.current?.();
        if (waitingForLocationSettings.current) locationSettingsWasBackgrounded.current = true;
      }
      if (state === 'active' && locationSettingsWasBackgrounded.current) {
        waitingForLocationSettings.current = false;
        locationSettingsWasBackgrounded.current = false;
        sendLocationSettingsResult(true);
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => () => cancelLocationAcquisition.current?.(), []);

  const requestCurrentPosition = async (options?: { maxAccuracyMeters?: number; timeoutMs?: number; maxAgeMs?: number }) => {
    if (locationRequestInFlight.current) return;
    locationRequestInFlight.current = true;
    const startedAt = Date.now();
    const finish = (result: NativePositionResult) => {
      if (!locationRequestInFlight.current) return;
      locationRequestInFlight.current = false;
      cancelLocationAcquisition.current = null;
      sendCurrentPositionResult(result);
    };
    if (Platform.OS !== 'android') {
      finish({ position: null, error: 'unavailable' });
      return;
    }

    try {
      const fine = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
      const coarse = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;
      let fineGranted = await PermissionsAndroid.check(fine);
      if (!fineGranted) {
        const results = await PermissionsAndroid.requestMultiple([fine, coarse]);
        fineGranted = results[fine] === PermissionsAndroid.RESULTS.GRANTED;
        const coarseGranted = results[coarse] === PermissionsAndroid.RESULTS.GRANTED || await PermissionsAndroid.check(coarse);
        if (!fineGranted && coarseGranted) {
          finish({ position: null, error: 'precise_required' });
          Alert.alert('Precise Location required', 'Precise Location is required to verify your attendance at the assigned work site. Please enable Precise Location in device settings.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => void Linking.openSettings() },
          ]);
          return;
        }
        if (!fineGranted) {
          finish({ position: null, error: 'permission_denied' });
          const permanentlyDenied = results[fine] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
          if (permanentlyDenied) Alert.alert('Location permission required', 'Enable Precise Location for Granvia in App Settings.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => void Linking.openSettings() },
          ]);
          return;
        }
      }

      if (!(await Location.hasServicesEnabledAsync())) {
        finish({ position: null, error: 'services_disabled' });
        return;
      }

      const maxAccuracyMeters = Math.max(5, Number(options?.maxAccuracyMeters ?? 50));
      const timeoutMs = Math.min(120_000, Math.max(5_000, Number(options?.timeoutMs ?? 30_000)));
      const maxAgeMs = Math.min(300_000, Math.max(5_000, Number(options?.maxAgeMs ?? 30_000)));
      let best: Location.LocationObject | null = null;
      let subscription: Location.LocationSubscription | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let completed = false;

      const stop = () => {
        if (timer) clearTimeout(timer);
        timer = null;
        subscription?.remove();
        subscription = null;
      };
      const completeWith = (fix: Location.LocationObject | null, error: NativePositionResult['error']) => {
        if (completed) return;
        completed = true;
        stop();
        if (!fix) return finish({ position: null, error });
        const accuracy = typeof fix.coords.accuracy === 'number' && Number.isFinite(fix.coords.accuracy) ? fix.coords.accuracy : null;
        finish({
          position: {
            lat: fix.coords.latitude,
            lng: fix.coords.longitude,
            accuracyMeters: accuracy,
            acquiredAt: new Date(fix.timestamp).toISOString(),
            permissionPrecision: 'precise',
            mocked: typeof fix.mocked === 'boolean' ? fix.mocked : null,
            source: 'native_expo',
            acquisitionDurationMs: Date.now() - startedAt,
            appVersion: APP_VERSION,
          },
          error,
        });
      };
      cancelLocationAcquisition.current = () => completeWith(null, 'cancelled');
      timer = setTimeout(() => completeWith(best, best ? null : 'timeout'), timeoutMs);
      const createdSubscription = await Location.watchPositionAsync({
        accuracy: Location.Accuracy.Highest,
        timeInterval: 1_000,
        distanceInterval: 0,
      }, (fix) => {
        if (Date.now() - fix.timestamp > maxAgeMs) return;
        if (!Number.isFinite(fix.coords.latitude) || !Number.isFinite(fix.coords.longitude)) return;
        const accuracy = fix.coords.accuracy;
        if (!best || (accuracy != null && (best.coords.accuracy == null || accuracy < best.coords.accuracy))) best = fix;
        if (accuracy != null && accuracy <= maxAccuracyMeters) completeWith(fix, null);
      });
      subscription = createdSubscription;
      if (completed) createdSubscription.remove();
    } catch {
      finish({ position: null, error: 'unavailable' });
    }
  };

  const openLocationSettings = () => {
    Alert.alert(
      'Enable location services',
      'Granvia needs your live location. Turn on Location/GPS, then return to the app.',
      [
        { text: 'Cancel', style: 'cancel', onPress: () => sendLocationSettingsResult(false) },
        {
          text: 'Enable Location',
          onPress: async () => {
            try {
              waitingForLocationSettings.current = true;
              locationSettingsWasBackgrounded.current = false;
              await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
            } catch {
              waitingForLocationSettings.current = false;
              sendLocationSettingsResult(false);
            }
          },
        },
      ],
      { cancelable: false },
    );
  };

  const onMessage = (event: WebViewMessageEvent) => {
    try {
      if (!event.nativeEvent.url.startsWith(TRUSTED_APP_ORIGIN)) return;
      const message = JSON.parse(event.nativeEvent.data) as { type?: string; maxAccuracyMeters?: number; timeoutMs?: number; maxAgeMs?: number };
      if (message.type === 'GRANVIA_REQUEST_CURRENT_POSITION') {
        void requestCurrentPosition(message);
      } else if (message.type === 'GRANVIA_OPEN_LOCATION_SETTINGS') {
        openLocationSettings();
      } else if (message.type === 'GRANVIA_OPEN_APP_SETTINGS') {
        waitingForLocationSettings.current = true;
        locationSettingsWasBackgrounded.current = false;
        void Linking.openSettings().catch(() => {
          waitingForLocationSettings.current = false;
          sendLocationSettingsResult(false);
        });
      }
    } catch {
      // Ignore messages that are not part of the native bridge.
    }
  };

  return (
    <SafeAreaView
      style={[
        styles.container,
        Platform.OS === 'android' && { paddingTop: Constants.statusBarHeight },
      ]}
    >
      <StatusBar style="light" backgroundColor="#0f1e3c" translucent />
      <WebView
        ref={webRef}
        source={{ uri: APP_URL }}
        injectedJavaScriptBeforeContentLoaded={INJECT_BEFORE_LOAD}
        onNavigationStateChange={onNav}
        onMessage={onMessage}
        onLoadEnd={() => setLoading(false)}
        originWhitelist={['*']}
        domStorageEnabled
        javaScriptEnabled
        geolocationEnabled
        allowsBackForwardNavigationGestures
        setSupportMultipleWindows={false}
        overScrollMode="never"
        bounces={false}
        style={styles.webview}
      />
      {loading && (
        <View style={styles.loader} pointerEvents="none">
          <ActivityIndicator size="large" color="#8b1a1a" />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f1e3c' },
  webview: { flex: 1, backgroundColor: '#f1f5f9' },
  loader: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#0f1e3c',
  },
});
