import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Divider, Eyebrow, Miku, MikuButton, MikuCard, MikuScreen, StatusBadge } from "@/components/miku/ui";

const steps = ["Preparar", "Vincular", "Listo"];

export default function PairBotScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [step, setStep] = useState(0);
  const [phone, setPhone] = useState("");
  const [notice, setNotice] = useState("");
  const title = id === "github" ? "Bot de GitHub" : (id ?? "Tu bot").replaceAll("-", " ");
  const continuePair = () => {
    if (step === 0 && phone.replace(/\D/g, "").length < 8) { setNotice("Ingresa el número con código de país para continuar."); return; }
    setNotice("");
    setStep((current) => Math.min(current + 1, 2));
  };
  return (
    <MikuScreen>
      <View style={styles.top}><Pressable onPress={() => router.back()} style={styles.back}><MaterialCommunityIcons name="arrow-left" size={20} color={Miku.green} /><Text style={styles.backText}>Volver</Text></Pressable><BrandMark size={34} /><View style={{ width: 65 }} /></View>
      <View style={styles.centerTitle}><Eyebrow>ASISTENTE DE CONFIGURACIÓN</Eyebrow><Text style={styles.title}>Vincular bot</Text><Text style={styles.subtitle}>{title}</Text></View>
      <View style={styles.progress}>{steps.map((item, index) => <View key={item} style={styles.progressItem}><View style={[styles.stepCircle, index <= step && styles.stepCircleActive]}><Text style={[styles.stepNumber, index <= step && styles.stepNumberActive]}>{index < step ? "✓" : index + 1}</Text></View><Text style={[styles.stepLabel, index === step && styles.stepLabelActive]}>{item}</Text>{index < steps.length - 1 ? <View style={[styles.stepLine, index < step && styles.stepLineDone]} /> : null}</View>)}</View>
      <MikuCard style={styles.deviceCard}><View style={styles.deviceRow}><View style={styles.deviceIcon}><MaterialCommunityIcons name="cellphone-link" size={25} color={Miku.redSoft} /></View><View style={{ flex: 1 }}><Text style={styles.deviceTitle}>Conexión local</Text><Text style={styles.deviceSub}>El motor Android todavía no está conectado.</Text></View><StatusBadge label="DEMO" tone="warning" /></View><Divider /><View style={styles.netRow}><MaterialCommunityIcons name="wifi" size={17} color={Miku.green} /><Text style={styles.netText}>Teléfono · WiFi o datos según Perfil</Text></View></MikuCard>
      {step === 0 ? <MikuCard><Eyebrow>PASO 01 · TU NÚMERO</Eyebrow><Text style={styles.instructionTitle}>¿Qué número vincularás?</Text><Text style={styles.instruction}>Incluye el código de país. Por ejemplo: +52, +34 o +1.</Text><Text style={styles.fieldLabel}>NÚMERO DE WHATSAPP</Text><TextInput value={phone} onChangeText={(value) => { setPhone(value); setNotice(""); }} placeholder="+52 555 000 0000" placeholderTextColor="#668A74" keyboardType="phone-pad" style={styles.input} accessibilityLabel="Número de WhatsApp con código de país" />{notice ? <Text style={styles.error}>{notice}</Text> : null}<MikuButton label="Continuar" icon="arrow-right" onPress={continuePair} /></MikuCard> : null}
      {step === 1 ? <MikuCard style={styles.codeCard}><Eyebrow>PASO 02 · VINCULA WHATSAPP</Eyebrow><Text style={styles.instructionTitle}>Código de demostración</Text><Text style={styles.instruction}>En WhatsApp abre Dispositivos vinculados y elige Vincular con número de teléfono.</Text><View style={styles.codeBox}><Text style={styles.code}>MH7K4P2Q</Text><View style={styles.copyButton}><MaterialCommunityIcons name="information-outline" size={18} color={Miku.redSoft} /><Text style={styles.copyText}>MUESTRA</Text></View></View><Text style={styles.warning}>Código ilustrativo. Para seguridad, no lo uses en una cuenta real.</Text>{notice ? <Text style={styles.error}>{notice}</Text> : null}<MikuButton label="Ya ingresé el código" icon="check" onPress={continuePair} /></MikuCard> : null}
      {step === 2 ? <MikuCard style={styles.doneCard}><View style={styles.doneIcon}><MaterialCommunityIcons name="check" size={29} color={Miku.bg} /></View><Text style={styles.instructionTitle}>Recorrido completado</Text><Text style={styles.instruction}>El flujo terminó en modo de muestra. No se solicitó ni guardó un código de WhatsApp.</Text><MikuButton label="Ir a Startup" icon="cog-outline" onPress={() => router.replace(`/bots/${id}/startup` as never)} /><MikuButton label="Volver a Host" tone="outline" onPress={() => router.replace("/(tabs)/host" as never)} /></MikuCard> : null}
      <Text style={styles.footer}>La vinculación real requiere Baileys y el servicio Android en primer plano.</Text>
    </MikuScreen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4, width: 70 },
  backText: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 15 },
  centerTitle: { alignItems: "center", gap: 5, paddingVertical: 5 },
  title: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 21 },
  subtitle: { color: Miku.muted, fontFamily: Miku.rajdhaniBold, fontSize: 16, textTransform: "capitalize" },
  progress: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginVertical: 5 },
  progressItem: { flexDirection: "row", alignItems: "center" },
  stepCircle: { width: 27, height: 27, borderRadius: 20, borderWidth: 1, borderColor: Miku.line, alignItems: "center", justifyContent: "center" },
  stepCircleActive: { borderColor: Miku.red, backgroundColor: "#35101A" },
  stepNumber: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 10 },
  stepNumberActive: { color: Miku.green },
  stepLabel: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12, marginLeft: 5 },
  stepLabelActive: { color: Miku.green },
  stepLine: { width: 22, height: 1, backgroundColor: Miku.line, marginHorizontal: 7 },
  stepLineDone: { backgroundColor: Miku.red },
  deviceCard: { gap: 10, padding: 13 },
  deviceRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  deviceIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", backgroundColor: "#2A1017" },
  deviceTitle: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 16 },
  deviceSub: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12 },
  netRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  netText: { color: Miku.green, fontFamily: Miku.rajdhani, fontSize: 13 },
  instructionTitle: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 21 },
  instruction: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 15, lineHeight: 19 },
  fieldLabel: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 9, letterSpacing: 0.8 },
  input: { minHeight: 48, borderWidth: 1, borderColor: Miku.line, backgroundColor: "#11070A", paddingHorizontal: 13, color: Miku.text, fontFamily: Miku.rajdhani, fontSize: 16, outlineStyle: "none" as never },
  error: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 13 },
  codeCard: { gap: 12 },
  codeBox: { minHeight: 78, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, backgroundColor: "#11070A", borderWidth: 1, borderColor: Miku.red },
  code: { color: Miku.green, fontFamily: Miku.orbitron, fontSize: 22, letterSpacing: 1.8 },
  copyButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 5 },
  copyText: { color: Miku.redSoft, fontFamily: Miku.orbitronMedium, fontSize: 8 },
  warning: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 13 },
  doneCard: { alignItems: "center", paddingVertical: 25 },
  doneIcon: { width: 58, height: 58, borderRadius: 35, alignItems: "center", justifyContent: "center", backgroundColor: Miku.green },
  footer: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13, textAlign: "center" },
});
