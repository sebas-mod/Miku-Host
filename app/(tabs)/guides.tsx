import { useRouter, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Eyebrow, Miku, MikuCard, MikuScreen, SectionHeading, StatusBadge } from "@/components/miku/ui";
import { demoGuides } from "@/constants/miku-demo";

export default function GuidesScreen() {
  const router = useRouter();
  return (
    <MikuScreen>
      <View style={styles.hero}><View style={styles.heroIcon}><MaterialCommunityIcons name="book-open-page-variant-outline" size={25} color={Miku.redSoft} /></View><View style={{ flex: 1 }}><Eyebrow>MIKU FIELD NOTES</Eyebrow><Text style={styles.heroTitle}>Guías de campo</Text><Text style={styles.heroSub}>Pasos claros para preparar tu host local.</Text></View></View>
      <MikuCard style={styles.feature}><View style={styles.featureTop}><StatusBadge label="ANTES DE EMPEZAR" tone="warning" /><MaterialCommunityIcons name="cellphone-lock" size={23} color={Miku.redSoft} /></View><Text style={styles.featureTitle}>Tu teléfono debe permanecer activo</Text><Text style={styles.featureText}>El modo local depende de Android y de la conexión de red del dispositivo. Revisa los permisos de batería y mantén el celular encendido para que un bot pueda seguir conectado.</Text></MikuCard>
      <SectionHeading title="Centro de ayuda" action={`${demoGuides.length} GUÍAS`} />
      {demoGuides.map((guide) => (
        <Pressable key={guide.id} onPress={() => router.push(`/guides/${guide.id}` as Href)} accessibilityRole="button">
        <MikuCard style={styles.guideCard}>
          <View style={styles.number}><Text style={styles.numberText}>{guide.number}</Text></View>
          <View style={styles.guideBody}><View style={styles.guideHeading}><Text style={styles.guideTitle}>{guide.title}</Text><Text style={styles.guideTime}>{guide.time}</Text></View><Text style={styles.guideDescription}>{guide.detail}</Text>
            <View style={styles.guideFooter}><MaterialCommunityIcons name={guide.icon as React.ComponentProps<typeof MaterialCommunityIcons>["name"]} size={16} color={Miku.redSoft} /><Text style={styles.openText}>ABRIR GUÍA</Text><MaterialCommunityIcons name="arrow-right" size={15} color={Miku.redSoft} /></View>
          </View>
        </MikuCard>
        </Pressable>
      ))}
      <MikuCard style={styles.tip}><MaterialCommunityIcons name="wifi" size={20} color={Miku.green} /><View style={{ flex: 1 }}><Eyebrow>RECOMENDACIÓN</Eyebrow><Text style={styles.tipText}>Una red estable ayuda a reducir reconexiones. En Perfil podrás elegir WiFi o WiFi + datos.</Text></View></MikuCard>
      <Text style={styles.footer}>Las opciones de ahorro de batería y reconexión se activarán cuando el motor Android esté integrado.</Text>
    </MikuScreen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "center", gap: 13, paddingVertical: 5 },
  heroIcon: { width: 54, height: 54, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: Miku.line, backgroundColor: Miku.card },
  heroTitle: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 21, marginTop: 4 },
  heroSub: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 15 },
  feature: { borderLeftWidth: 3, borderLeftColor: Miku.red, gap: 9 },
  featureTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  featureTitle: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 20 },
  featureText: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 15, lineHeight: 20 },
  guideCard: { flexDirection: "row", gap: 13, padding: 14 },
  number: { width: 34, height: 38, justifyContent: "center", borderBottomWidth: 2, borderColor: Miku.red },
  numberText: { color: Miku.redSoft, fontFamily: Miku.orbitron, fontSize: 13 },
  guideBody: { flex: 1, gap: 4 },
  guideHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 },
  guideTitle: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 17, flex: 1 },
  guideTime: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12 },
  guideDescription: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  guideFooter: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  openText: { color: Miku.redSoft, fontFamily: Miku.orbitronMedium, fontSize: 9, flex: 1, letterSpacing: 0.7 },
  tip: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  tipText: { color: Miku.text, fontFamily: Miku.rajdhani, fontSize: 14, lineHeight: 18, marginTop: 4 },
  footer: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13, textAlign: "center", lineHeight: 18 },
});
