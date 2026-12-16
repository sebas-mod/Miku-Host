import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Eyebrow, Miku, MikuCard, MikuScreen, SectionHeading, StatusBadge } from "@/components/miku/ui";
import { demoAlerts } from "@/constants/miku-demo";

export default function AlertsScreen() {
  const [filter, setFilter] = useState<"TODO" | "NO LEÍDO">("TODO");
  const [readIds, setReadIds] = useState<string[]>([]);
  const unreadCount = demoAlerts.length - readIds.length;
  const alerts = useMemo(() => filter === "NO LEÍDO" ? demoAlerts.filter((item) => !readIds.includes(item.id)) : demoAlerts, [filter, readIds]);
  const markAll = () => setReadIds(demoAlerts.map((item) => item.id));
  return (
    <MikuScreen>
      <View style={styles.header}><View><Eyebrow>ACTIVIDAD DEL HOST</Eyebrow><Text style={styles.title}>Alertas</Text></View><View style={styles.counter}><MaterialCommunityIcons name="bell-badge-outline" size={19} color={Miku.redSoft} /><Text style={styles.counterText}>{unreadCount}</Text></View></View>
      <View style={styles.summary}><View style={styles.summaryLine} /><Text style={styles.summaryText}>{unreadCount ? `${unreadCount} avisos sin leer` : "Todo al día"}</Text><Pressable onPress={markAll} hitSlop={8} style={styles.markAllButton} accessibilityRole="button" accessibilityLabel="Marcar todas las alertas como leídas"><Text style={styles.markAll}>MARCAR TODO LEÍDO</Text></Pressable></View>
      <View style={styles.filters}>{(["TODO", "NO LEÍDO"] as const).map((value) => <Pressable key={value} onPress={() => setFilter(value)} style={[styles.filter, filter === value && styles.filterActive]} accessibilityRole="button" accessibilityState={{ selected: filter === value }}><Text style={[styles.filterText, filter === value && styles.filterTextActive]}>{value}</Text></Pressable>)}</View>
      <SectionHeading title="Recientes" action="HOY" />
      {alerts.length ? alerts.map((item) => {
        const tone = item.tone === "success" ? Miku.green : item.tone === "warning" ? Miku.amber : Miku.redSoft;
        const isRead = readIds.includes(item.id);
        return (
          <Pressable key={item.id} onPress={() => setReadIds((ids) => ids.includes(item.id) ? ids : [...ids, item.id])} accessibilityRole="button">
            <MikuCard style={[styles.alertCard, isRead && styles.readCard]}>
              <View style={[styles.alertIcon, { borderColor: `${tone}55` }]}><MaterialCommunityIcons name={item.icon as React.ComponentProps<typeof MaterialCommunityIcons>["name"]} size={22} color={tone} /></View>
              <View style={styles.alertBody}><View style={styles.alertHead}><Text style={styles.alertTitle}>{item.title}</Text>{!isRead ? <View style={styles.unreadDot} /> : null}</View><Text style={styles.alertDetail}>{item.detail}</Text><View style={styles.alertTags}><StatusBadge label={item.tone === "success" ? "HOST" : item.tone === "warning" ? "AVISO" : "WALLET"} tone={item.tone} /><Text style={styles.readHint}>{isRead ? "LEÍDA" : "TOCA PARA LEER"}</Text></View></View>
            </MikuCard>
          </Pressable>
        );
      }) : <MikuCard style={styles.empty}><MaterialCommunityIcons name="check-circle-outline" size={28} color={Miku.green} /><Text style={styles.emptyTitle}>Sin avisos nuevos</Text><Text style={styles.alertDetail}>Cuando ocurra algo en el host, aparecerá aquí.</Text></MikuCard>}
      <Text style={styles.footer}>Las alertas mostradas son datos de muestra y no provienen de un bot conectado.</Text>
    </MikuScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 25, marginTop: 4 },
  counter: { flexDirection: "row", gap: 6, alignItems: "center", padding: 10, borderWidth: 1, borderColor: Miku.line, backgroundColor: Miku.card },
  counterText: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 13 },
  summary: { flexDirection: "row", alignItems: "center", gap: 8 },
  summaryLine: { width: 18, height: 2, backgroundColor: Miku.red },
  summaryText: { flex: 1, color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 15 },
  markAll: { color: Miku.redSoft, fontFamily: Miku.orbitronMedium, fontSize: 8, letterSpacing: 0.4 },
  markAllButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 2 },
  filters: { flexDirection: "row", gap: 8 },
  filter: { minHeight: 44, justifyContent: "center", paddingHorizontal: 15, borderWidth: 1, borderColor: Miku.line },
  filterActive: { backgroundColor: "#2A1017", borderColor: Miku.red },
  filterText: { color: Miku.muted, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  filterTextActive: { color: Miku.green },
  alertCard: { flexDirection: "row", gap: 12, padding: 14 },
  readCard: { opacity: 0.62 },
  alertIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderWidth: 1, backgroundColor: "#201015" },
  alertBody: { flex: 1, gap: 5 },
  alertHead: { flexDirection: "row", alignItems: "center", gap: 7 },
  alertTitle: { flex: 1, color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 17 },
  unreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Miku.red },
  alertDetail: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  alertTags: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 3 },
  readHint: { color: "#668A74", fontFamily: Miku.orbitronMedium, fontSize: 8 },
  empty: { alignItems: "center", paddingVertical: 28 },
  emptyTitle: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 19 },
  footer: { color: Miku.muted, textAlign: "center", fontFamily: Miku.rajdhani, fontSize: 13 },
});
