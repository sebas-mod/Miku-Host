import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { Href, useRouter } from "expo-router";
import { Eyebrow, Miku, MikuButton, MikuCard, MikuScreen } from "@/components/miku/ui";
import { MikuApiError, mikuApi } from "@/lib/miku-api/client";

export default function RegisterScreen() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const submit = async () => {
    if (password.length < 12) { setMessage("La contraseña debe tener al menos 12 caracteres."); return; }
    setBusy(true);
    setMessage("");
    try {
      await mikuApi.register({ username, displayName, email: email || undefined, password });
      router.replace("/(tabs)" as Href);
    } catch (error) {
      setMessage(error instanceof MikuApiError ? error.message : "No se pudo crear la cuenta.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <MikuScreen contentStyle={styles.screen}>
      <Eyebrow>CUENTA MIKU HOST</Eyebrow>
      <Text style={styles.title}>Crea tu cuenta</Text>
      <Text style={styles.subtitle}>Las contraseñas no se guardan en la app; el backend las procesa con hash.</Text>
      <MikuCard style={styles.card}>
        <Field label="USUARIO" value={username} onChangeText={setUsername} autoCapitalize="none" />
        <Field label="NOMBRE PARA MOSTRAR" value={displayName} onChangeText={setDisplayName} />
        <Field label="CORREO · OPCIONAL" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
        <Field label="CONTRASEÑA · 12 CARACTERES MÍNIMO" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
        <MikuButton label={busy ? "Creando…" : "Crear cuenta"} icon="account-plus-outline" disabled={busy} onPress={() => void submit()} />
        {message ? <Text style={styles.message} accessibilityRole="alert">{message}</Text> : null}
        {!mikuApi.isConfigured ? <Text style={styles.message}>La API Miku aún no tiene una URL configurada.</Text> : null}
      </MikuCard>
    </MikuScreen>
  );
}

function Field({ label, value, onChangeText, secureTextEntry, autoCapitalize = "sentences", keyboardType = "default" }: { label: string; value: string; onChangeText: (value: string) => void; secureTextEntry?: boolean; autoCapitalize?: "none" | "sentences"; keyboardType?: "default" | "email-address" }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput value={value} onChangeText={onChangeText} secureTextEntry={secureTextEntry} autoCapitalize={autoCapitalize} autoCorrect={false} keyboardType={keyboardType} style={styles.input} accessibilityLabel={label} /></View>;
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1, justifyContent: "center" },
  title: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 22 },
  subtitle: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 16, lineHeight: 21 },
  card: { padding: 18, gap: 14 },
  field: { gap: 6 },
  label: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 9, letterSpacing: 0.7 },
  input: { minHeight: 48, borderWidth: 1, borderColor: Miku.line, backgroundColor: "#11070A", paddingHorizontal: 13, color: Miku.text, fontFamily: Miku.rajdhani, fontSize: 16, outlineStyle: "none" as never },
  message: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 14 },
});
