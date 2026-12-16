import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Divider, Eyebrow, Miku, MikuCard, MikuScreen, StatusBadge } from "@/components/miku/ui";
import { MikuApiError, mikuApi, type MikuAuditEvent, type MikuUser } from "@/lib/miku-api/client";

const demoEvents = [
  { id: -1, action: "credits.grant", actorRole: "OWNER", result: "OK", targetType: "user", targetId: "LunaBot", createdAt: "2026-12-16T13:10:00.000Z" },
  { id: -2, action: "roles.assign_sub_admin", actorRole: "OWNER", result: "OK", targetType: "user", targetId: "LunaMod", createdAt: "2026-12-15T17:35:00.000Z" },
] as MikuAuditEvent[];

export default function OwnerAuditScreen() {
  const router = useRouter();
  const [user, setUser] = useState<MikuUser | null>(null);
  const [events, setEvents] = useState<MikuAuditEvent[]>([]);
  const [checked, setChecked] = useState(false);
  const [message, setMessage] = useState("");
  const isOwner = user?.role === "OWNER";
  const isDemo = checked && !user;

  useEffect(() => {
    let active = true;
    void mikuApi.restoreSession().then(async (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      setChecked(true);
      if (nextUser?.role !== "OWNER") return;
      try {
        const data = await mikuApi.listAdminAudit(100);
        if (active) setEvents(data);
      } catch (error) {
        if (active) setMessage(error instanceof MikuApiError ? error.message : "No se pudo consultar la auditoría.");
      }
    }).catch((error) => {
      if (!active) return;
      setChecked(true);
      setMessage(error instanceof MikuApiError ? error.message : "No se pudo verificar la sesión.");
    });
    return () => { active = false; };
  }, []);

  const displayed = isOwner ? events : isDemo ? demoEvents : [];
  return (
    <MikuScreen>
      <View style={styles.top}><Pressable onPress={() => router.back()} style={styles.back}><MaterialCommunityIcons name="arrow-left" size={20} color={Miku.green} /><Text style={styles.backText}>Owner</Text></Pressable><BrandMark size={32} /><StatusBadge label={isOwner ? "OWNER" : isDemo ? "DEMO" : "RESTRINGIDO"} tone={isOwner ? "success" : "warning"} /></View>
      <View style={styles.heading}><Eyebrow>TRAZABILIDAD</Eyebrow><Text style={styles.title}>Auditoría</Text><Text style={styles.subtitle}>{isOwner ? "Eventos recientes registrados en el backend." : isDemo ? "Eventos de muestra; no corresponden a operaciones reales." : "La auditoría requiere una sesión Owner."}</Text></View>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <MikuCard style={styles.list}>
        {!displayed.length ? <Text style={styles.empty}>{isOwner ? "Sin eventos en el rango consultado." : "Inicia sesión como OWNER para consultar eventos reales."}</Text> : displayed.map((event, index) => <View key={event.id}>
          {index ? <Divider /> : null}
          <View style={styles.row}><View style={[styles.icon, event.result === "OK" ? styles.iconOk : styles.iconDenied]}><MaterialCommunityIcons name={event.result === "OK" ? "check" : "alert-outline"} size={18} color={event.result === "OK" ? Miku.green : Miku.amber} /></View><View style={styles.copy}><Text style={styles.action}>{event.action}</Text><Text style={styles.target}>{event.actorRole ?? "—"} · {event.targetType ?? "registro"}{event.targetId ? ` · ${event.targetId}` : ""}</Text><Text style={styles.date}>{new Date(event.createdAt).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" })}</Text></View><StatusBadge label={event.result} tone={event.result === "OK" ? "success" : "warning"} /></View>
        </View>)}
      </MikuCard>
      <Text style={styles.footer}>La lista muestra metadatos operativos; no expone secretos, contraseñas, tokens ni códigos.</Text>
    </MikuScreen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 },
  backText: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  heading: { gap: 5 },
  title: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 22 },
  subtitle: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14, lineHeight: 18 },
  list: { gap: 0 },
  row: { minHeight: 76, flexDirection: "row", alignItems: "center", gap: 9 },
  icon: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  iconOk: { backgroundColor: "#12231A" },
  iconDenied: { backgroundColor: "#2B1A0B" },
  copy: { flex: 1, gap: 2 },
  action: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 15 },
  target: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12 },
  date: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 11 },
  message: { color: Miku.redSoft, fontFamily: Miku.rajdhani, fontSize: 13 },
  empty: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  footer: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13, textAlign: "center" },
});
