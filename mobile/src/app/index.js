// TokApp for Android/iOS: the full tokapp.ge inside a native shell, so the app always
// has every feature of the website. Native parts: permissions for calls and photos,
// Google sign-in through the phone's browser, vibration, the Android back button, a no-connection screen and links that open outside.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Pressable, StyleSheet, Text, useColorScheme, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { WebView } from 'react-native-webview';
import * as WebBrowser from 'expo-web-browser';

const SITE = 'https://tokapp.ge';
const OWN_HOSTS = ['tokapp.ge', 'www.tokapp.ge', 'tokapp.onrender.com'];
const isOwn = (url) => {
  try { return OWN_HOSTS.includes(new URL(url).hostname); } catch { return false; }
};

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const web = useRef(null);
  const canGoBack = useRef(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const dark = useColorScheme() === 'dark';

  // Android back button: go back inside the site instead of closing the app
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack.current) { web.current?.goBack(); return true; }
      return false;
    });
    return () => sub.remove();
  }, []);

  // Google blocks sign-in inside a WebView, so it happens in the phone's browser (Custom Tab):
  // tokapp.ge/app-google signs in and returns tokapp://google?code=…; the site redeems the code
  const googleLogin = useCallback(async (url) => {
    try {
      const r = await WebBrowser.openAuthSessionAsync(url, 'tokapp://google');
      if (r.type !== 'success' || !r.url) return;
      const code = new URL(r.url.replace(/^tokapp:/, 'https:')).searchParams.get('code');
      if (code && /^[A-Za-z0-9_-]+$/.test(code)) web.current?.injectJavaScript(`window.__tokappGoogle && window.__tokappGoogle(${JSON.stringify(code)}); true;`);
    } catch { /* the user closed the browser */ }
  }, []);

  const loaded = useCallback(() => { setReady(true); SplashScreen.hideAsync().catch(() => {}); }, []);
  const retry = () => { setFailed(false); setReady(false); web.current?.reload(); };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: dark ? '#14111b' : '#f3f1f8' }]} edges={['top', 'bottom']}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {failed ? (
        <View style={styles.center}>
          <Text style={styles.big}>📡</Text>
          <Text style={[styles.title, dark && styles.light]}>No internet connection</Text>
          <Text style={[styles.sub, dark && styles.light]}>ინტერნეტთან კავშირი არ არის</Text>
          <Pressable style={styles.btn} onPress={retry}><Text style={styles.btnText}>Try again · თავიდან ცდა</Text></Pressable>
        </View>
      ) : (
        <WebView
          ref={web}
          source={{ uri: SITE }}
          style={styles.web}
          // lets the site know it runs inside the app (no "install the app" prompt there)
          applicationNameForUserAgent="TokAppNative/1.1"
          // same layout on every phone: ignore Android's system font-size setting inside the page
          textZoom={100}
          // no native scrollbars on top of the page
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          overScrollMode="never"
          bounces={false}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          mediaCapturePermissionGrantType="grant"
          allowsBackForwardNavigationGestures
          allowFileAccess
          setSupportMultipleWindows={false}
          // the site has its own pull-to-refresh (works on Android too), so the native one stays off
          pullToRefreshEnabled={false}
          startInLoadingState
          renderLoading={() => <View style={styles.center}><ActivityIndicator size="large" color="#6d28d9" /></View>}
          onLoadEnd={loaded}
          onError={() => { setFailed(true); loaded(); }}
          onHttpError={(e) => { if (e.nativeEvent.statusCode >= 500 && !ready) { setFailed(true); loaded(); } }}
          onMessage={(e) => {
            // the site asks for vibration (incoming call ring); 0 / [] stops it
            try {
              const m = JSON.parse(e.nativeEvent.data);
              if (m?.type === 'google-login' && typeof m.url === 'string' && isOwn(m.url)) { googleLogin(m.url); return; }
              if (m?.type === 'vibrate') { if (Array.isArray(m.pattern) && m.pattern.length) Vibration.vibrate([0, ...m.pattern.slice(0, 20).map(Number)]); else Vibration.cancel(); }
            } catch { /* not ours */ }
          }}
          onNavigationStateChange={(s) => { canGoBack.current = s.canGoBack; }}
          // our pages stay in the app; other sites (YouTube, maps, mail, phone) open outside
          onShouldStartLoadWithRequest={(req) => {
            if (req.isTopFrame === false) return true; // embedded players inside a post
            if (isOwn(req.url) || req.url.startsWith('about:') || req.url.startsWith('blob:') || req.url.startsWith('data:')) return true;
            Linking.openURL(req.url).catch(() => {});
            return false;
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  web: { flex: 1, backgroundColor: 'transparent' },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  big: { fontSize: 56 },
  title: { fontSize: 20, fontWeight: '700', color: '#1c1a24' },
  sub: { fontSize: 15, color: '#6b6878' },
  light: { color: '#ece9f3' },
  btn: { marginTop: 12, backgroundColor: '#6d28d9', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 99 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
