import Constants from "expo-constants";
import { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { checkForAppUpdate, type AppUpdate } from "@/lib/app-updates";

export function AppUpdateBanner() {
  const insets = useSafeAreaInsets();
  const [update, setUpdate] = useState<AppUpdate | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let active = true;
    void checkForAppUpdate(Constants.expoConfig?.version ?? "1.0.0")
      .then((result) => { if (active) setUpdate(result); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  if (!update || hidden) return null;
  return (
    <View style={[styles.banner, { top: insets.top + 8 }]} accessibilityRole="alert">
      <View style={styles.copy}>
        <Text style={styles.title}>Actualización disponible · {update.version}</Text>
        <Text style={styles.body}>Descarga la nueva APK. Android te pedirá confirmar la instalación.</Text>
      </View>
      <Pressable onPress={() => void Linking.openURL(update.downloadUrl)} style={styles.button} accessibilityRole="button">
        <Text style={styles.buttonText}>Descargar APK</Text>
      </Pressable>
      <Pressable onPress={() => setHidden(true)} style={styles.close} accessibilityRole="button" accessibilityLabel="Cerrar aviso">
        <Text style={styles.closeText}>×</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { position: "absolute", left: 12, right: 12, zIndex: 1000, elevation: 1000, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderWidth: 1, borderColor: "#76E69A", backgroundColor: "#101A13" },
  copy: { flex: 1, gap: 3 },
  title: { color: "#B9F6CA", fontSize: 13, fontWeight: "700" },
  body: { color: "#C3CEC5", fontSize: 12 },
  button: { paddingVertical: 9, paddingHorizontal: 10, backgroundColor: "#76E69A" },
  buttonText: { color: "#07100A", fontSize: 12, fontWeight: "700" },
  close: { paddingHorizontal: 5, paddingVertical: 2 },
  closeText: { color: "#C3CEC5", fontSize: 19 },
});
