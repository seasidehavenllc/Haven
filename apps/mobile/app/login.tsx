import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, saveTokens } from "@/lib/api";
import { SocialSignIn, type Providers } from "@/components/SocialSignIn";
import { Btn, ErrorNote, Field, Icon, T, useColors } from "@/components/ui";

const SITE = "https://sales.seasidehavenllc.com";

type Step = "phone" | "code" | "profile" | "email" | "register";

/**
 * The welcome screen: the first thing anyone sees before signing in. Phone first (we text a code), with
 * email and password, Apple and Google as the other ways in. A new phone number finishes with
 * a name and email. Signing in opens the tabs (see the protected stack in app/_layout.tsx).
 */
export default function Login() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [providers, setProviders] = useState<Providers | null>(null);
  const [step, setStep] = useState<Step>("phone");
  const [f, setF] = useState({ phone: "", code: "", email: "", password: "", displayName: "", handle: "" });
  const [ticket, setTicket] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [err, setErr] = useState<any>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: k === "handle" ? v.toLowerCase().replace(/[^a-z0-9_]/g, "") : v });

  useEffect(() => {
    api<Providers>("/auth/providers")
      .then((p) => {
        setProviders(p);
        // No texting set up on the server yet: start on email.
        if (!p.phone) setStep((s) => (s === "phone" ? "email" : s));
      })
      .catch(() => setProviders({ apple: false, google: false, phone: false }));
  }, []);

  const go = (s: Step) => {
    setErr(null);
    setNote("");
    setStep(s);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    setNote("");
    try {
      await fn();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      const r = await api<{ phone: string }>("/auth/phone/start", { body: { phone: f.phone } });
      setSentTo(r.phone);
      setF((x) => ({ ...x, code: "" }));
      if (step === "code") setNote("We sent a new code.");
      else setStep("code");
    });

  const verify = () =>
    run(async () => {
      const r = await api<any>("/auth/phone/verify", { body: { phone: sentTo, code: f.code.trim() } });
      if (r.needsProfile) {
        setTicket(r.phoneTicket);
        setStep("profile");
      } else await saveTokens(r);
    });

  const finishProfile = () => run(async () => saveTokens(await api("/auth/phone/register", { body: { phoneTicket: ticket, displayName: f.displayName.trim(), email: f.email.trim() } })));

  const emailSubmit = () =>
    run(async () => {
      const r = await api(`/auth/${step === "register" ? "register" : "login"}`, {
        body: step === "register" ? { email: f.email.trim(), password: f.password, displayName: f.displayName, handle: f.handle } : { email: f.email.trim(), password: f.password },
      });
      await saveTokens(r);
    });

  const head = {
    phone: ["Welcome back", "We'll text you a code to sign in."],
    code: ["Check your texts", `Enter the code we sent to ${pretty(sentTo)}.`],
    profile: ["You're almost in", "Add your name and email to finish your Haven account."],
    email: ["Welcome back", "Sign in with your email and password."],
    register: ["Join Haven", "Shop live drops from real sellers, or start selling yourself."],
  }[step];
  const phoneOn = !!providers?.phone;
  const canBack = step === "code" || step === "profile" || step === "register" || (step === "email" && phoneOn);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.paper }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 20, paddingHorizontal: 24, gap: 14 }} keyboardShouldPersistTaps="handled">
        <View style={{ height: 40, justifyContent: "center" }}>
          {canBack && (
            <Pressable onPress={() => go(step === "register" && !phoneOn ? "email" : "phone")} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 40 }}>
              <Icon name="arrow-back" size={24} color={c.ink} />
            </Pressable>
          )}
        </View>

        <View style={{ alignItems: "center", gap: 8, marginTop: 12, marginBottom: 10 }}>
          <View style={{ width: 92, height: 92, borderRadius: 46, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(20,154,184,0.12)", borderWidth: 1, borderColor: "rgba(95,211,232,0.35)", marginBottom: 6 }}>
            <Image source={require("../assets/mark.png")} style={{ width: 60, height: 60 }} accessibilityLabel="Haven" />
          </View>
          <T size={30} weight="800" style={{ textAlign: "center" }}>{head[0]}</T>
          <T size={15} color={c.muted} style={{ textAlign: "center" }}>{head[1]}</T>
        </View>

        {step === "phone" && (
          <>
            <PhoneInput value={f.phone} onChangeText={set("phone")} onSubmit={sendCode} />
            <ErrorNote error={err} />
            <Btn title="Text me a code" busy={busy} disabled={f.phone.replace(/\D/g, "").length < 10} onPress={sendCode} style={{ minHeight: 50 }} />
            <LinkText onPress={() => go("email")}>Sign in with email instead</LinkText>
          </>
        )}

        {step === "code" && (
          <>
            <TextInput
              value={f.code}
              onChangeText={(v) => set("code")(v.replace(/\D/g, "").slice(0, 6))}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="sms-otp"
              autoFocus
              maxLength={6}
              placeholder="••••••"
              placeholderTextColor={c.muted}
              onSubmitEditing={verify}
              accessibilityLabel="Code from the text"
              style={{ height: 60, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, color: c.ink, fontSize: 28, fontWeight: "700", letterSpacing: 12, textAlign: "center" }}
            />
            {!!note && <T size={13} color={c.ok} style={{ textAlign: "center" }}>{note}</T>}
            <ErrorNote error={err} />
            <Btn title="Sign in" busy={busy} disabled={f.code.length < 4} onPress={verify} style={{ minHeight: 50 }} />
            <View style={{ flexDirection: "row", justifyContent: "center", gap: 24 }}>
              <LinkText onPress={sendCode}>Resend code</LinkText>
              <LinkText onPress={() => go("phone")}>Change number</LinkText>
            </View>
          </>
        )}

        {step === "profile" && (
          <>
            <Field label="Name" value={f.displayName} onChangeText={set("displayName")} textContentType="name" autoComplete="name" autoFocus />
            <Field label="Email" value={f.email} onChangeText={set("email")} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" autoComplete="email" returnKeyType="go" onSubmitEditing={finishProfile} />
            <ErrorNote error={err} />
            <Btn title="Create account" busy={busy} disabled={!f.displayName.trim() || !f.email.includes("@")} onPress={finishProfile} style={{ minHeight: 50 }} />
          </>
        )}

        {(step === "email" || step === "register") && (
          <>
            {step === "register" && (
              <>
                <Field label="Name" value={f.displayName} onChangeText={set("displayName")} textContentType="name" autoComplete="name" />
                <Field label="Handle" value={f.handle} onChangeText={set("handle")} autoCapitalize="none" autoCorrect={false} placeholder="yourname" />
              </>
            )}
            <Field label="Email" value={f.email} onChangeText={set("email")} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
            <Field
              label="Password"
              value={f.password}
              onChangeText={set("password")}
              secureTextEntry
              textContentType={step === "email" ? "password" : "newPassword"}
              autoComplete={step === "email" ? "current-password" : "new-password"}
              returnKeyType="go"
              onSubmitEditing={emailSubmit}
            />
            {step === "register" && <T size={12} color={c.muted}>At least 10 characters.</T>}
            <ErrorNote error={err} />
            <Btn title={step === "email" ? "Log in" : "Create account"} busy={busy} onPress={emailSubmit} style={{ minHeight: 50 }} />
            {phoneOn && <LinkText onPress={() => go("phone")}>{step === "email" ? "Sign in with phone instead" : "Sign up with phone instead"}</LinkText>}
          </>
        )}

        {step !== "code" && step !== "profile" && (
          <Pressable onPress={() => go(step === "register" ? (phoneOn ? "phone" : "email") : "register")} style={{ alignItems: "center", paddingVertical: 4 }} accessibilityRole="button">
            <T size={15} color={c.muted}>
              {step === "register" ? "Already have an account? " : "New to Haven? "}
              <T size={15} weight="700" color={c.brandLight}>{step === "register" ? "Log in" : "Create account"}</T>
            </T>
          </Pressable>
        )}

        {step !== "code" && step !== "profile" && <SocialSignIn providers={providers} />}

        <View style={{ flex: 1, minHeight: 16 }} />
        <T size={12} color={c.muted} style={{ textAlign: "center" }}>
          By continuing you agree to Haven's{" "}
          <T size={12} color={c.brandLight} onPress={() => WebBrowser.openBrowserAsync(`${SITE}/terms`)}>Terms</T> and{" "}
          <T size={12} color={c.brandLight} onPress={() => WebBrowser.openBrowserAsync(`${SITE}/privacy`)}>Privacy policy</T>. Haven has zero tolerance for objectionable content or abusive people.
        </T>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function PhoneInput({ value, onChangeText, onSubmit }: { value: string; onChangeText: (v: string) => void; onSubmit: () => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", height: 54, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 14, gap: 10 }}>
      <Icon name="call-outline" size={18} color={c.brandLight} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder="Phone number"
        placeholderTextColor={c.muted}
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        returnKeyType="go"
        onSubmitEditing={onSubmit}
        accessibilityLabel="Phone number"
        style={{ flex: 1, color: c.ink, fontSize: 17, height: "100%" }}
      />
    </View>
  );
}

function LinkText({ children, onPress }: { children: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" style={{ alignItems: "center", paddingVertical: 4 }}>
      <T size={15} weight="600" color={c.brandLight}>{children}</T>
    </Pressable>
  );
}

/** "+15551234567" -> "(555) 123-4567"; other countries stay as they are. */
function pretty(e164: string) {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}
