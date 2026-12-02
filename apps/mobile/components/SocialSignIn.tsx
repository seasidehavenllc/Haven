import * as AppleAuthentication from "expo-apple-authentication";
import * as Google from "expo-auth-session/providers/google";
import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, View } from "react-native";
import { API_URL, api, saveTokens } from "@/lib/api";
import { ErrorNote, Icon, T, useColors, type IconName } from "./ui";

WebBrowser.maybeCompleteAuthSession();

/**
 * Continue with Apple (iOS), Google and Facebook. Apple and Google give the app an ID token that the API
 * verifies; Facebook runs as a short web sign-in on the API. Each button only appears when the server has
 * that provider set up (and, for Google, this build has its client ids: EXPO_PUBLIC_GOOGLE_*_CLIENT_ID).
 */
const googleIds = {
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
};
const googleReady = Platform.OS === "ios" ? !!googleIds.iosClientId : Platform.OS === "android" ? !!googleIds.androidClientId : !!googleIds.webClientId;

export type Providers = { apple: boolean; google: boolean; facebook: boolean; phone: boolean };

export function SocialSignIn({ providers }: { providers: Providers | null }) {
  const c = useColors();
  const [appleOk, setAppleOk] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<any>(null);
  useEffect(() => {
    if (Platform.OS === "ios") AppleAuthentication.isAvailableAsync().then(setAppleOk).catch(() => {});
  }, []);

  const finish = async (path: string, body: Record<string, unknown>) => {
    setErr(null);
    try {
      await saveTokens(await api(path, { body }));
    } catch (e) {
      setErr(e);
    }
  };

  async function apple() {
    try {
      const nonce = Crypto.randomUUID();
      const cred = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL], nonce });
      if (!cred.identityToken) throw new Error("Apple didn't return a sign-in token");
      const name = cred.fullName ? AppleAuthentication.formatFullName(cred.fullName) : "";
      await finish("/auth/apple", { idToken: cred.identityToken, nonce, name: name || undefined });
    } catch (e: any) {
      if (e?.code !== "ERR_REQUEST_CANCELED") setErr(e);
    }
  }

  async function facebook() {
    setErr(null);
    setBusy("facebook");
    try {
      const back = Linking.createURL("auth");
      const r = await WebBrowser.openAuthSessionAsync(`${API_URL}/auth/facebook/start?return=${encodeURIComponent(back)}`, back);
      if (r.type !== "success") return;
      const q = Linking.parse(r.url).queryParams ?? {};
      if (q.fb_ticket) await finish("/auth/facebook/finish", { ticket: String(q.fb_ticket) });
      else if (q.fb_error && q.fb_error !== "cancelled") setErr(new Error(String(q.fb_error)));
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(null);
    }
  }

  const showApple = !!providers?.apple && appleOk;
  const showGoogle = !!providers?.google && googleReady;
  const showFacebook = !!providers?.facebook;
  if (!showApple && !showGoogle && !showFacebook) return null;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 6 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
        <T size={13} color={c.muted}>or continue with</T>
        <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
      </View>
      {showApple && (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
          cornerRadius={14}
          style={{ height: 50 }}
          onPress={apple}
        />
      )}
      {showGoogle && <GoogleButton onToken={(idToken, nonce) => finish("/auth/google", { idToken, nonce })} onError={setErr} />}
      {showFacebook && <ProviderButton icon="logo-facebook" title="Continue with Facebook" bg="#1877F2" fg="#fff" busy={busy === "facebook"} onPress={facebook} />}
      <ErrorNote error={err} />
    </View>
  );
}

function ProviderButton({ icon, title, bg, fg, border, busy, disabled, onPress }: { icon: IconName; title: string; bg: string; fg: string; border?: string; busy?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => ({ height: 50, borderRadius: 14, backgroundColor: bg, borderWidth: border ? 1 : 0, borderColor: border, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 })}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Icon name={icon} size={19} color={fg} />}
      <T size={16} weight="600" color={fg}>{title}</T>
    </Pressable>
  );
}

/** Separate component so the Google hook only runs when Google is configured. */
function GoogleButton({ onToken, onError }: { onToken: (idToken: string, nonce?: string) => void; onError: (e: any) => void }) {
  const [nonce] = useState(() => Crypto.randomUUID());
  const [request, response, prompt] = Google.useIdTokenAuthRequest({ ...googleIds, extraParams: { nonce } });
  useEffect(() => {
    if (response?.type === "success" && response.params.id_token) onToken(response.params.id_token, nonce);
    else if (response?.type === "error") onError(response.error ?? new Error("Google sign-in didn't finish"));
  }, [response]);
  return <ProviderButton icon="logo-google" title="Continue with Google" bg="#f4f7fa" fg="#0b131c" disabled={!request} onPress={() => prompt()} />;
}
