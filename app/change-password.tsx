import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { Href, useRouter } from "expo-router";
import { Eyebrow, Miku, MikuButton, MikuCard, MikuScreen } from "@/components/miku/ui";
import { MikuApiError, mikuApi } from "@/lib/miku-api/client";

export default function ChangePasswordScreen() {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const submit = async () => {
    if (newPassword.length < 12) { setMessage("La nueva contraseña debe tener al menos 12 caracteres."); return; }
    if (newPassword !== confirmation) { setMessage("Las contraseñas nuevas no coinciden."); return; }
    setBusy(true);
    setMessage("");
    try {
      await mikuApi.changePassword(currentPassword, newPassword);
      router.replace("/(tabs)" as Href);
    } catch (error) {
      setMessage(error instanceof MikuApiError ? error.message : "No se pudo cambiar la contraseña.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <MikuScreen contentStyle={styles.screen}>
      <Eyebrow>SEGURIDAD DE LA CUENTA</Eyebrow>
      <Text style={styles.title}>Cambia tu contraseña</Text>
      <Text style={styles.subtitle}>Este paso es obligatorio antes de continuar. Usa una contraseña nueva de al menos 12 caracteres.</Text>
      <MikuCard style={styles.card}>
        <Field label="CONTRASEÑA ACTUAL" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry />
        <Field label="NUEVA CONTRASEÑA" value={newPassword} onChangeText={setNewPassword} secureTextEntry />
        <Field label="CONFIRMA LA NUEVA CONTRASEÑA" value={confirmation} onChangeText={setConfirmation} secureTextEntry />
        <MikuButton label={busy ? "Guardando…" : "Actualizar contraseña"} icon="key-change" disabled={busy} onPress={() => void submit()} />
        {message ? <Text style={styles.message} accessibilityRole="alert">{message}</Text> : null}
      </MikuCard>
    </MikuScreen>
  );
}

function Field({ label, value, onChangeText, secureTextEntry }: { label: string; value: string; onChangeText: (value: string) => void; secureTextEntry?: boolean }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput value={value} onChangeText={onChangeText} secureTextEntry={secureTextEntry} autoCapitalize="none" autoCorrect={false} style={styles.input} accessibilityLabel={label} /></View>;
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1, justifyContent: "center" },
  title: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 22 },
  subtitle: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 16, lineHeight: 21 },
  card: { padding: 18, gap: 15 },
  field: { gap: 6 },
  label: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 9, letterSpacing: 0.7 },
  input: { minHeight: 48, borderWidth: 1, borderColor: Miku.line, backgroundColor: "#11070A", paddingHorizontal: 13, color: Miku.text, fontFamily: Miku.rajdhani, fontSize: 16, outlineStyle: "none" as never },
  message: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 14 },
});
