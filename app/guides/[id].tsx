import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Eyebrow, Miku, MikuCard, MikuScreen } from "@/components/miku/ui";

const content: Record<string, { title: string; intro: string; steps: string[]; icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"] }> = {
  pair: { title: "Vincular WhatsApp", intro: "La vinculación conecta una sesión de WhatsApp con un bot.", icon: "link-variant", steps: ["Abre WhatsApp en el teléfono que vas a vincular.", "Entra a Dispositivos vinculados.", "Elige Vincular con número de teléfono.", "Ingresa el código de emparejamiento que muestra la app.", "Nunca compartas el código. La sesión real requiere Baileys."] },
  battery: { title: "Mantener el host activo", intro: "Android puede detener procesos si restringe la batería.", icon: "battery-charging-outline", steps: ["Mantén el celular encendido y con una conexión disponible.", "En Ajustes de Android, permite actividad en segundo plano.", "Desactiva la optimización de batería para Miku Host cuando el sistema lo permita.", "Revisa los permisos de notificaciones del servicio persistente.", "Las opciones nativas se mostrarán cuando se integre el servicio Android."] },
  github: { title: "Configurar desde GitHub", intro: "Un repositorio puede contener código de terceros que se ejecutará como bot.", icon: "github", steps: ["Revisa el repositorio y el autor antes de desplegar.", "Configura la rama, comandos de instalación e inicio.", "Usa secretos solo en el almacenamiento cifrado del host.", "Aísla el proceso del bot y de los archivos de otras sesiones.", "La instalación real queda pendiente del motor y su aislamiento."] },
  custom: { title: "Subir un bot propio", intro: "Un ZIP debe contener un proyecto Node.js verificable.", icon: "folder-zip-outline", steps: ["Comprueba que el ZIP incluya package.json y un punto de entrada conocido.", "No incluyas contraseñas, tokens ni claves dentro del archivo.", "Confirma dependencias y comandos de arranque.", "Prueba el bot en un entorno aislado antes de vincular una cuenta real.", "La importación ZIP se activará después de implementar el runtime seguro."] },
};

export default function GuideDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const guide = content[id ?? "pair"] ?? content.pair!;
  return (
    <MikuScreen>
      <View style={styles.top}><Pressable onPress={() => router.back()} style={styles.back}><MaterialCommunityIcons name="arrow-left" size={20} color={Miku.green} /><Text style={styles.backText}>Guías</Text></Pressable><BrandMark size={32} /></View>
      <View style={styles.hero}><View style={styles.heroIcon}><MaterialCommunityIcons name={guide.icon} size={25} color={Miku.redSoft} /></View><Eyebrow>GUÍA MIKU HOST</Eyebrow><Text style={styles.title}>{guide.title}</Text><Text style={styles.intro}>{guide.intro}</Text></View>
      <MikuCard style={styles.steps}>{guide.steps.map((step, index) => <View key={step} style={styles.step}><View style={styles.number}><Text style={styles.numberText}>{String(index + 1).padStart(2, "0")}</Text></View><Text style={styles.stepText}>{step}</Text></View>)}</MikuCard>
      <MikuCard style={styles.safety}><MaterialCommunityIcons name="shield-lock-outline" size={20} color={Miku.amber} /><Text style={styles.safetyText}>No ejecutes código de un repositorio nuevo sin revisar su origen. Miku Host mostrará una advertencia antes del primer despliegue.</Text></MikuCard>
    </MikuScreen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 5 },
  backText: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 15 },
  hero: { gap: 8, alignItems: "flex-start", paddingVertical: 10 },
  heroIcon: { width: 54, height: 54, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: Miku.line, backgroundColor: Miku.card, marginBottom: 5 },
  title: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 21 },
  intro: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 16, lineHeight: 21 },
  steps: { gap: 0 },
  step: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 12 },
  number: { width: 32, height: 32, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: Miku.red },
  numberText: { color: Miku.redSoft, fontFamily: Miku.orbitronMedium, fontSize: 10 },
  stepText: { flex: 1, color: Miku.text, fontFamily: Miku.rajdhani, fontSize: 16, lineHeight: 20, paddingTop: 4 },
  safety: { flexDirection: "row", alignItems: "flex-start", gap: 9, borderColor: "#564220" },
  safetyText: { flex: 1, color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 14, lineHeight: 18 },
});
