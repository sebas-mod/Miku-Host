import { useEffect, useState } from "react";
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Href, useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Eyebrow, Miku, MikuButton, MikuCard, MikuScreen } from "@/components/miku/ui";
import { MikuApiError, mikuApi } from "@/lib/miku-api/client";

export default function LoginScreen() {
  const router = useRouter();
  const [codeDrift] = useState(() => new Animated.Value(0));
  const [titlePulse] = useState(() => new Animated.Value(0));
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    void mikuApi.getRememberedUsername().then((savedUsername) => {
      if (!active || !savedUsername) return;
      setUsername(savedUsername);
      setRemember(true);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const nativeDriver = Platform.OS !== "web";
    const drift = Animated.loop(Animated.sequence([
      Animated.timing(codeDrift, { toValue: 1, duration: 7200, easing: Easing.inOut(Easing.sin), useNativeDriver: nativeDriver }),
      Animated.timing(codeDrift, { toValue: 0, duration: 7200, easing: Easing.inOut(Easing.sin), useNativeDriver: nativeDriver }),
    ]));
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(titlePulse, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: nativeDriver }),
      Animated.timing(titlePulse, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: nativeDriver }),
    ]));
    drift.start();
    pulse.start();
    return () => { drift.stop(); pulse.stop(); };
  }, [codeDrift, titlePulse]);

  const driftLeft = codeDrift.interpolate({ inputRange: [0, 1], outputRange: [-8, 10] });
  const driftRight = codeDrift.interpolate({ inputRange: [0, 1], outputRange: [9, -7] });
  const titleOpacity = titlePulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] });

  const submit = async () => {
    if (!username.trim() || !password) {
      setMessage("Escribe tu usuario y contraseña.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const session = await mikuApi.login(username, password, remember);
      router.replace((session.mustChangePassword ? "/change-password" : "/(tabs)") as Href);
    } catch (error) {
      setMessage(error instanceof MikuApiError ? error.message : "No se pudo iniciar sesión.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <MikuScreen contentStyle={styles.screen}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.motionField}>
        <Animated.Text style={[styles.codeLine, styles.codeLineTop, { transform: [{ translateX: driftLeft }] }]}>01  /  MIKU  /  HOST  /  10  /  BOT</Animated.Text>
        <Animated.Text style={[styles.codeLine, styles.codeLineBottom, { transform: [{ translateX: driftRight }] }]}>MK-01  ·  SESSION READY  ·  0101</Animated.Text>
      </View>
      <View style={styles.glow} />
      <View style={styles.brand}><BrandMark size={58} /><Eyebrow>BOT HOSTING PLATFORM</Eyebrow><Animated.Text style={[styles.title, { opacity: titleOpacity }]}>MIKU HOST</Animated.Text><Text style={styles.subtitle}>Tu centro de control para bots WhatsApp.</Text></View>
      <MikuCard style={styles.form}>
        <View style={styles.formTitle}><Text style={styles.formHeading}>Inicia sesión</Text><Text style={styles.formSub}>Continúa con tu cuenta de Miku Host.</Text></View>
        <View style={styles.field}><Text style={styles.label}>USUARIO</Text><TextInput value={username} onChangeText={setUsername} style={styles.input} placeholder="Tu usuario" placeholderTextColor="#668A74" autoCapitalize="none" autoCorrect={false} autoComplete="username" textContentType="username" accessibilityLabel="Usuario" returnKeyType="next" /></View>
        <View style={styles.field}><Text style={styles.label}>CONTRASEÑA</Text><View style={styles.passwordWrap}><TextInput value={password} onChangeText={setPassword} style={[styles.input, { flex: 1, borderWidth: 0 }]} placeholder="Tu contraseña" placeholderTextColor="#668A74" secureTextEntry={!showPassword} autoComplete="current-password" textContentType="password" accessibilityLabel="Contraseña" returnKeyType="go" onSubmitEditing={() => void submit()} /><Pressable onPress={() => setShowPassword((value) => !value)} style={styles.eye} accessibilityRole="button" accessibilityLabel={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}><MaterialCommunityIcons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={Miku.muted} /></Pressable></View></View>
        <View style={styles.formRow}><Pressable onPress={() => setRemember((value) => !value)} style={styles.remember} accessibilityRole="checkbox" accessibilityState={{ checked: remember }}><View style={[styles.checkbox, remember && styles.checkboxChecked]}>{remember ? <MaterialCommunityIcons name="check" size={14} color={Miku.bg} /> : null}</View><Text style={styles.rememberText}>Recordarme</Text></Pressable><Pressable onPress={() => setMessage("La recuperación requiere configurar un servicio de correo en el backend.")} hitSlop={8}><Text style={styles.link}>¿Olvidaste tu contraseña?</Text></Pressable></View>
        <Text style={styles.rememberHint}>Si activas Recordarme, se guarda el usuario y se mantiene la sesión en este dispositivo. La contraseña no se guarda en la app.</Text>
        <Text style={styles.rememberHint}>Si activas Recordarme, se guarda el usuario y se mantiene la sesión en este dispositivo. La contraseña no se guarda en la app.</Text>
        <MikuButton label={busy ? "Conectando…" : "Iniciar sesión"} icon="login" disabled={busy} onPress={() => void submit()} />
        {message ? <Text style={styles.message} accessibilityRole="alert">{message}</Text> : null}
        {!mikuApi.isConfigured ? <Text style={styles.apiHint}>El backend Miku no tiene una URL pública configurada. El ingreso real se habilitará al configurar el servicio.</Text> : null}
        <View style={styles.createRow}><Text style={styles.createText}>¿Todavía no tienes cuenta?</Text><Pressable onPress={() => router.push("/register" as Href)}><Text style={styles.link}>Crear cuenta</Text></Pressable></View>
      </MikuCard>
      <Text style={styles.footer}>{mikuApi.isConfigured ? "API DE MIKU CONFIGURADA" : "INTERFAZ DE MUESTRA · API PENDIENTE"}</Text>
    </MikuScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1, justifyContent: "center", paddingTop: 34, paddingBottom: 34 },
  motionField: { position: "absolute", top: 56, left: 0, right: 0, height: 190, overflow: "hidden", justifyContent: "space-between" },
  codeLine: { position: "absolute", color: Miku.redSoft, opacity: 0.24, fontFamily: Miku.orbitronMedium, fontSize: 8, letterSpacing: 2 },
  codeLineTop: { top: 12, left: 8 },
  codeLineBottom: { top: 122, right: 8, color: Miku.green, opacity: 0.2 },
  glow: { position: "absolute", top: 45, left: -100, width: 300, height: 210, backgroundColor: "#1D0A11", borderRadius: 160, opacity: 0.8 },
  brand: { alignItems: "center", gap: 10, marginBottom: 26 },
  title: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 27, letterSpacing: 2 },
  subtitle: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 16, textAlign: "center" },
  form: { padding: 18, gap: 16 },
  formTitle: { gap: 3, marginBottom: 2 },
  formHeading: { color: Miku.green, fontFamily: Miku.orbitron, fontSize: 17 },
  formSub: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  field: { gap: 6 },
  label: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 9, letterSpacing: 0.8 },
  input: { minHeight: 48, borderWidth: 1, borderColor: Miku.line, backgroundColor: "#11070A", paddingHorizontal: 13, color: Miku.text, fontFamily: Miku.rajdhani, fontSize: 16, outlineStyle: "none" as never },
  passwordWrap: { minHeight: 48, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: Miku.line, backgroundColor: "#11070A", paddingRight: 10 },
  eye: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  formRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 },
  remember: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7 },
  checkbox: { width: 18, height: 18, borderWidth: 1, borderColor: Miku.muted, alignItems: "center", justifyContent: "center" },
  checkboxChecked: { backgroundColor: Miku.green, borderColor: Miku.green },
  rememberText: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  rememberHint: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12, lineHeight: 16 },
  link: { color: Miku.redSoft, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  createRow: { flexDirection: "row", justifyContent: "center", gap: 6, flexWrap: "wrap" },
  createText: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  message: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 13, textAlign: "center" },
  apiHint: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13, textAlign: "center", lineHeight: 18 },
  footer: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 8, textAlign: "center", letterSpacing: 1, marginTop: 20 },
});
