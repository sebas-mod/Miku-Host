import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Href, useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Eyebrow, Miku, MikuButton, MikuCard, MikuScreen } from "@/components/miku/ui";
import { MikuApiError, mikuApi } from "@/lib/miku-api/client";

export default function LoginScreen() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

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
      <View style={styles.glow} />
      <View style={styles.brand}><BrandMark size={58} /><Eyebrow>BOT HOSTING PLATFORM</Eyebrow><Text style={styles.title}>MIKU HOST</Text><Text style={styles.subtitle}>Tu centro de control para bots WhatsApp.</Text></View>
      <MikuCard style={styles.form}>
        <View style={styles.formTitle}><Text style={styles.formHeading}>Inicia sesión</Text><Text style={styles.formSub}>Continúa con tu cuenta de Miku Host.</Text></View>
        <View style={styles.field}><Text style={styles.label}>USUARIO</Text><TextInput value={username} onChangeText={setUsername} style={styles.input} placeholder="Tu usuario" placeholderTextColor="#668A74" autoCapitalize="none" autoCorrect={false} accessibilityLabel="Usuario" returnKeyType="next" /></View>
        <View style={styles.field}><Text style={styles.label}>CONTRASEÑA</Text><View style={styles.passwordWrap}><TextInput value={password} onChangeText={setPassword} style={[styles.input, { flex: 1, borderWidth: 0 }]} placeholder="Tu contraseña" placeholderTextColor="#668A74" secureTextEntry={!showPassword} accessibilityLabel="Contraseña" returnKeyType="go" onSubmitEditing={() => void submit()} /><Pressable onPress={() => setShowPassword((value) => !value)} style={styles.eye} accessibilityRole="button" accessibilityLabel={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}><MaterialCommunityIcons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={Miku.muted} /></Pressable></View></View>
        <View style={styles.formRow}><Pressable onPress={() => setRemember((value) => !value)} style={styles.remember} accessibilityRole="checkbox" accessibilityState={{ checked: remember }}><View style={[styles.checkbox, remember && styles.checkboxChecked]}>{remember ? <MaterialCommunityIcons name="check" size={14} color={Miku.bg} /> : null}</View><Text style={styles.rememberText}>Recordarme</Text></Pressable><Pressable onPress={() => setMessage("La recuperación requiere configurar un servicio de correo en el backend.")} hitSlop={8}><Text style={styles.link}>¿Olvidaste tu contraseña?</Text></Pressable></View>
        <MikuButton label={busy ? "Conectando…" : "Iniciar sesión"} icon="login" disabled={busy} onPress={() => void submit()} />
        {message ? <Text style={styles.message} accessibilityRole="alert">{message}</Text> : null}
        {!mikuApi.isConfigured ? <Text style={styles.apiHint}>El backend Miku no tiene una URL pública configurada. El ingreso real se habilitará al configurar el servicio.</Text> : null}
        <MikuButton label="Ver demo · datos ficticios" tone="outline" icon="eye-outline" onPress={() => { setMessage("Modo de demostración. No se validó una cuenta ni se ejecutó ningún bot."); router.replace("/(tabs)" as Href); }} />
        <View style={styles.createRow}><Text style={styles.createText}>¿Todavía no tienes cuenta?</Text><Pressable onPress={() => router.push("/register" as Href)}><Text style={styles.link}>Crear cuenta</Text></Pressable></View>
      </MikuCard>
      <Text style={styles.footer}>{mikuApi.isConfigured ? "API DE MIKU CONFIGURADA" : "INTERFAZ DE MUESTRA · API PENDIENTE"}</Text>
    </MikuScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1, justifyContent: "center", paddingTop: 34, paddingBottom: 34 },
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
  link: { color: Miku.redSoft, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  createRow: { flexDirection: "row", justifyContent: "center", gap: 6, flexWrap: "wrap" },
  createText: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  message: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 13, textAlign: "center" },
  apiHint: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13, textAlign: "center", lineHeight: 18 },
  footer: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 8, textAlign: "center", letterSpacing: 1, marginTop: 20 },
});
