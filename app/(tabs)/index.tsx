import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Href, useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Divider, Eyebrow, Miku, MikuButton, MikuCard, MikuScreen, SectionHeading, StatusBadge } from "@/components/miku/ui";
import { demoBots, demoBalanceMk } from "@/constants/miku-demo";

const hourly = [22, 35, 27, 50, 39, 68, 46, 82, 58, 72, 49, 91];

export default function DashboardScreen() {
  const router = useRouter();
  const [lastAction, setLastAction] = useState("");
  const bot = demoBots[0]!;
  const today = new Intl.DateTimeFormat("es", { weekday: "long", day: "numeric", month: "long" }).format(new Date());

  return (
    <MikuScreen>
      <View style={styles.top}>
        <View style={styles.brandRow}><BrandMark /><View><Text style={styles.brandName}>MIKU HOST</Text><Text style={styles.brandCaption}>CONTROL DE HOST</Text></View></View>
        <Pressable style={styles.balance} onPress={() => router.push("/(tabs)/wallet" as Href)} accessibilityRole="button" accessibilityLabel={`${demoBalanceMk} MK, abrir Wallet`}>
          <MaterialCommunityIcons name="lightning-bolt" size={15} color={Miku.redSoft} /><Text style={styles.balanceText}>{demoBalanceMk} MK</Text>
        </Pressable>
      </View>
      <View style={styles.demoBanner}><MaterialCommunityIcons name="flask-outline" size={15} color={Miku.amber} /><Text style={styles.demoText}>MUESTRA · Datos de ejemplo, sin bots activos en el teléfono</Text></View>

      <View style={styles.hero}>
        <View style={styles.ring}><View style={styles.ringInner}><Text style={styles.uptime}>—</Text><Text style={styles.uptimeCaption}>UPTIME · DEMO</Text></View></View>
        <View style={styles.heroCopy}><Eyebrow>{today.toUpperCase()}</Eyebrow><Text style={styles.heroTitle}>Tu host,</Text><Text style={[styles.heroTitle, styles.heroAccent]}>en control.</Text><Text style={styles.heroSub}>Sin conexiones reales · datos de muestra</Text></View>
      </View>

      <MikuCard>
        <View style={styles.botTop}><View style={styles.botIcon}><MaterialCommunityIcons name="robot-happy-outline" size={24} color={Miku.redSoft} /></View><View style={styles.botInfo}><Text style={styles.botName}>{bot.name}</Text><Text style={styles.botSub}>WhatsApp · {bot.mode === "LOCAL" ? "Este dispositivo" : "VPS"} · MUESTRA</Text></View><StatusBadge label="DEMO" tone="warning" /></View>
        <Divider />
        <View style={styles.botFacts}><View><Text style={styles.factLabel}>UPTIME · DEMO</Text><Text style={styles.factValue}>{bot.uptime}</Text></View><View><Text style={styles.factLabel}>MODO · DEMO</Text><Text style={styles.factValue}>LOCAL</Text></View><View><Text style={styles.factLabel}>COSTO · DEMO</Text><Text style={styles.factValue}>—</Text></View></View>
        <View style={styles.botButtons}>
          <MikuButton label="Reiniciar · demo" icon="restart" tone="outline" compact onPress={() => setLastAction("Modo DEMO: no se ejecutó ningún reinicio.")} />
          <MikuButton label="Detener · demo" icon="stop" tone="quiet" compact onPress={() => setLastAction("Modo DEMO: no se detuvo ningún proceso.")} />
        </View>
        {lastAction ? <Text style={styles.actionNote}>{lastAction}</Text> : null}
      </MikuCard>

      <View style={styles.metricsGrid}>
        <Metric label="MENSAJES · DEMO" value="184" icon="message-text-outline" />
        <Metric label="UPTIME · DEMO" value="02 d 14 h" icon="clock-outline" />
        <Metric label="RAM · DEMO" value="128 MB" icon="memory" />
        <Metric label="BATERÍA/H · DEMO" value="~2.4%" icon="battery-medium" />
      </View>

      <MikuCard>
        <SectionHeading title="Mensajes por hora" action="HOY" />
        <View style={styles.chart}>
          {hourly.map((height, index) => <View key={index} style={styles.barColumn}><View style={[styles.bar, { height: `${height}%`, opacity: index > 8 ? 1 : 0.58 }]} /><Text style={styles.barLabel}>{index % 3 === 0 ? `${String(index + 8).padStart(2, "0")}` : ""}</Text></View>)}
        </View>
        <Text style={styles.chartFoot}>Actividad de ejemplo · hora local</Text>
      </MikuCard>

      <MikuCard>
        <SectionHeading title="Consola reciente" action="ABRIR" onAction={() => router.push(`/bots/${bot.id}/console` as Href)} />
        <LogLine time="10:38:21" tone="success" message="Conexión de ejemplo establecida" />
        <LogLine time="10:36:05" tone="muted" message="Iniciando sesión de demostración" />
        <LogLine time="10:35:48" tone="warning" message="Los logs reales requieren el motor local" />
        <MikuButton label="Ver consola completa" icon="console" tone="quiet" compact onPress={() => router.push(`/bots/${bot.id}/console` as Href)} />
      </MikuCard>
    </MikuScreen>
  );
}

function Metric({ label, value, icon }: { label: string; value: string; icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"] }) {
  return <MikuCard style={styles.metric}><MaterialCommunityIcons name={icon} size={18} color={Miku.redSoft} /><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></MikuCard>;
}

function LogLine({ time, tone, message }: { time: string; tone: "success" | "muted" | "warning"; message: string }) {
  const color = tone === "success" ? Miku.green : tone === "warning" ? Miku.amber : Miku.muted;
  return <View style={styles.logLine}><Text style={styles.logTime}>{time}</Text><View style={[styles.logDot, { backgroundColor: color }]} /><Text style={styles.logText}>{message}</Text></View>;
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  brandName: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 15, letterSpacing: 0.8 },
  brandCaption: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12, letterSpacing: 1.4 },
  balance: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderColor: Miku.line, paddingHorizontal: 10, backgroundColor: Miku.card },
  balanceText: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 11 },
  demoBanner: { flexDirection: "row", gap: 8, alignItems: "center", backgroundColor: "#21170B", padding: 10, borderLeftWidth: 2, borderColor: Miku.amber },
  demoText: { color: Miku.amber, fontFamily: Miku.rajdhaniBold, fontSize: 13, flexShrink: 1 },
  hero: { flexDirection: "row", alignItems: "center", gap: 20, paddingVertical: 8 },
  ring: { width: 116, height: 116, borderRadius: 64, borderWidth: 3, borderColor: Miku.red, alignItems: "center", justifyContent: "center", shadowColor: Miku.red, shadowOpacity: 0.3, shadowRadius: 16, elevation: 5 },
  ringInner: { width: 98, height: 98, borderRadius: 54, borderWidth: 1, borderColor: Miku.line, alignItems: "center", justifyContent: "center", backgroundColor: Miku.card },
  uptime: { color: Miku.green, fontFamily: Miku.orbitron, fontSize: 24 },
  uptimeCaption: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 9, letterSpacing: 1.3, marginTop: 2 },
  heroCopy: { flex: 1, gap: 1 },
  heroTitle: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 22, lineHeight: 28 },
  heroAccent: { color: Miku.redSoft },
  heroSub: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 16, marginTop: 6 },
  botTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  botIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", backgroundColor: "#2A1017", borderWidth: 1, borderColor: Miku.line },
  botInfo: { flex: 1, gap: 2 },
  botName: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 19 },
  botSub: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  botFacts: { flexDirection: "row", justifyContent: "space-between" },
  factLabel: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 8, letterSpacing: 0.6 },
  factValue: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 15, marginTop: 3 },
  botButtons: { flexDirection: "row", gap: 9 },
  actionNote: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13 },
  metricsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { width: "48.2%", minHeight: 108, justifyContent: "space-between", padding: 13 },
  metricValue: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 17 },
  metricLabel: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 8, letterSpacing: 0.6 },
  chart: { height: 110, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 6, paddingTop: 8 },
  barColumn: { flex: 1, height: "100%", alignItems: "center", justifyContent: "flex-end", gap: 4 },
  bar: { width: "100%", minHeight: 8, backgroundColor: Miku.red, borderTopRightRadius: 4 },
  barLabel: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 9, height: 12 },
  chartFoot: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13 },
  logLine: { flexDirection: "row", gap: 8, alignItems: "center" },
  logTime: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12 },
  logDot: { width: 5, height: 5, borderRadius: 4 },
  logText: { color: Miku.green, fontFamily: Miku.rajdhani, fontSize: 14, flex: 1 },
});
