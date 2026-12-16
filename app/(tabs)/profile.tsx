import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { Href, useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Divider, Miku, MikuButton, MikuCard, MikuScreen, SectionHeading, StatusBadge } from "@/components/miku/ui";
import { getLocalSetting, setLocalSetting } from "../../services/local-store";
import { MikuApiError, mikuApi, type MikuUser } from "@/lib/miku-api/client";

export default function ProfileScreen() {
  const router = useRouter();
  const [user, setUser] = useState<MikuUser | null>(null);
  const [wifiOnly, setWifiOnly] = useState(true);
  const [ignoreBattery, setIgnoreBattery] = useState(false);
  const [english, setEnglish] = useState(false);
  const [preferencesLoaded, setPreferencesLoaded] = useState(Platform.OS === "web");
  const [sessionMessage, setSessionMessage] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    void mikuApi.restoreSession().then((nextUser) => { if (active) setUser(nextUser); }).catch((error) => {
      if (active) setSessionMessage(error instanceof MikuApiError ? error.message : "No se pudo verificar la sesión.");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let active = true;
    void Promise.all([
      getLocalSetting<boolean>("wifi-only"),
      getLocalSetting<boolean>("ignore-battery-optimization"),
      getLocalSetting<boolean>("english-interface"),
    ]).then(([wifi, battery, language]) => {
      if (!active) return;
      if (typeof wifi === "boolean") setWifiOnly(wifi);
      if (typeof battery === "boolean") setIgnoreBattery(battery);
      if (typeof language === "boolean") setEnglish(language);
    }).catch(() => undefined).finally(() => { if (active) setPreferencesLoaded(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!preferencesLoaded || Platform.OS === "web") return;
    void Promise.all([
      setLocalSetting("wifi-only", wifiOnly),
      setLocalSetting("ignore-battery-optimization", ignoreBattery),
      setLocalSetting("english-interface", english),
    ]).catch(() => undefined);
  }, [english, ignoreBattery, preferencesLoaded, wifiOnly]);

  const logout = async () => {
    setLoggingOut(true);
    try { await mikuApi.logout(); } catch { /* clear local refresh credentials even if the server is offline */ }
    setUser(null);
    setLoggingOut(false);
    router.replace("/login" as Href);
  };

  const displayName = user?.displayName || user?.username || "SebasMD";
  const roleLabel = user ? user.role : "OWNER · DEMO";
  const showAdmin = !user || user.role === "OWNER" || user.role === "SUB_ADMIN";
  const balanceLabel = user?.balanceMk === undefined ? (user ? "—" : "2.4K · demo") : user.balanceMk.toLocaleString("es-ES");

  return (
    <MikuScreen>
      <View style={styles.cover}><View style={styles.coverStripe} /><View style={styles.avatar}><Text style={styles.avatarText}>{displayName.slice(0, 2).toUpperCase()}</Text></View><View style={styles.coverText}><BrandMark size={33} /><View><Text style={styles.profileName}>{displayName}</Text><Text style={styles.userName}>{user ? `@${user.username}` : "@sebasmd · perfil de muestra"}</Text></View></View><StatusBadge label={roleLabel} tone={user ? user.role === "OWNER" ? "warning" : "success" : "warning"} /></View>
      <View style={styles.stats}><Stat label="BOTS" value={user ? "—" : "03 · demo"} /><Stat label="DÍAS ACTIVO" value={user ? "—" : "14 · demo"} /><Stat label="MONEDAS MK" value={balanceLabel} /></View>
      <SectionHeading title="Insignias" />
      <View style={styles.badges}><Achievement icon="robot-outline" title="Primer bot" unlocked={!user} /><Achievement icon="calendar-star" title="7 días seguidos" unlocked={!user} /><Achievement icon="account-multiple-plus-outline" title="Referidor" /></View>
      <SectionHeading title="Cuenta" />
      <MikuCard style={styles.accountCard}><Row label="WhatsApp vinculado" value="No conectado · integración pendiente" icon="whatsapp" /><Divider /><Row label="Código de referido" value="No disponible" icon="account-plus-outline" /></MikuCard>
      <SectionHeading title="Preferencias" />
      <MikuCard style={styles.settingsCard}>
        <Preference icon="wifi" label="Solo con WiFi" detail="Preferencia local; ejecución real aún no activa" value={wifiOnly} onValueChange={setWifiOnly} />
        <Divider />
        <Preference icon="battery-heart-outline" label="Ignorar ahorro de batería" detail="Preferencia guardada; permiso Android pendiente" value={ignoreBattery} onValueChange={setIgnoreBattery} />
        <Divider />
        <Preference icon="translate" label="English / Español" detail="Preferencia local; traducción completa pendiente" value={english} onValueChange={setEnglish} />
        <Divider />
        <Row label="Tema" value="Oscuro · Miku" icon="theme-light-dark" />
        <Divider />
        <View style={styles.settingRow}><MaterialCommunityIcons name="backup-restore" size={19} color={Miku.redSoft} /><View style={{ flex: 1 }}><Text style={styles.settingLabel}>Respaldo y restauración · no disponible</Text><Text style={styles.settingDetail}>La sesión WhatsApp no se guarda ni se exporta todavía</Text></View></View>
      </MikuCard>
      {showAdmin ? <MikuCard style={styles.ownerCard}><View style={styles.ownerHeader}><MaterialCommunityIcons name="shield-crown-outline" size={23} color={Miku.amber} /><View style={{ flex: 1 }}><Text style={styles.ownerTitle}>{user ? "Administración" : "Panel de administración"}</Text><Text style={styles.ownerSub}>{user ? "El servidor vuelve a validar cada permiso." : "Vistas de muestra · acciones no ejecutadas"}</Text></View><StatusBadge label={user ? user.role : "DEMO"} tone="warning" /></View><Divider />{(!user || user.role === "OWNER") ? <><AdminLink icon="shield-account-outline" label="Panel Owner" onPress={() => router.push("/owner" as Href)} /><AdminLink icon="account-key-outline" label="Roles y permisos" onPress={() => router.push("/owner/roles" as Href)} /><AdminLink icon="server-network" label="Nodos VPS" onPress={() => router.push("/owner/nodes" as Href)} /></> : <Text style={styles.settingDetail}>El servidor limita las acciones según los permisos concedidos al sub-admin.</Text>}</MikuCard> : null}
      {sessionMessage ? <Text style={styles.footer}>{sessionMessage}</Text> : null}
      <MikuButton label={loggingOut ? "Cerrando sesión…" : user ? "Cerrar sesión" : "Ir a iniciar sesión"} icon="logout" tone="outline" disabled={loggingOut} onPress={() => user ? void logout() : router.push("/login" as Href)} />
      <Text style={styles.footer}>{user ? "Sesión autenticada. El acceso a administración depende del backend." : "No hay sesión autenticada; la identidad y estadísticas son de demostración."}</Text>
    </MikuScreen>
  );
}

function Stat({ label, value }: { label: string; value: string }) { return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>; }
function Achievement({ icon, title, unlocked = false }: { icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"]; title: string; unlocked?: boolean }) { return <View style={[styles.achievement, !unlocked && styles.achievementLocked]}><MaterialCommunityIcons name={icon} size={21} color={unlocked ? Miku.redSoft : Miku.muted} /><Text style={styles.achievementText}>{title}</Text></View>; }
function Row({ label, value, icon }: { label: string; value: string; icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"] }) { return <View style={styles.settingRow}><MaterialCommunityIcons name={icon} size={19} color={Miku.redSoft} /><View style={{ flex: 1 }}><Text style={styles.settingLabel}>{label}</Text><Text style={styles.settingDetail}>{value}</Text></View><MaterialCommunityIcons name="chevron-right" size={19} color={Miku.muted} /></View>; }
function Preference({ icon, label, detail, value, onValueChange }: { icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"]; label: string; detail: string; value: boolean; onValueChange: (value: boolean) => void }) {
  return (
    <View style={styles.settingRow}>
      <MaterialCommunityIcons name={icon} size={19} color={Miku.redSoft} />
      <View style={{ flex: 1 }}>
        <Text style={styles.settingLabel}>{label}</Text>
        <Text style={styles.settingDetail}>{detail}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: Miku.line, true: "#486B51" }}
        thumbColor={value ? Miku.green : Miku.muted}
        accessibilityLabel={label}
      />
    </View>
  );
}
function AdminLink({ icon, label, onPress }: { icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"]; label: string; onPress: () => void }) { return <Pressable style={styles.settingRow} onPress={onPress}><MaterialCommunityIcons name={icon} size={19} color={Miku.amber} /><Text style={[styles.settingLabel, { flex: 1 }]}>{label}</Text><MaterialCommunityIcons name="arrow-top-right" size={17} color={Miku.muted} /></Pressable>; }

const styles = StyleSheet.create({
  cover: { minHeight: 152, justifyContent: "flex-end", backgroundColor: "#220C14", borderWidth: 1, borderColor: Miku.line, padding: 15, gap: 10, overflow: "hidden" },
  coverStripe: { position: "absolute", top: -30, right: 35, height: 210, width: 52, backgroundColor: "#32111B", transform: [{ skewX: "-26deg" }] },
  avatar: { position: "absolute", top: 16, right: 16, width: 64, height: 64, backgroundColor: "#31121B", borderWidth: 2, borderColor: Miku.red, alignItems: "center", justifyContent: "center" },
  avatarText: { color: Miku.green, fontFamily: Miku.orbitron, fontSize: 16 },
  coverText: { flexDirection: "row", alignItems: "center", gap: 10 },
  profileName: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 16 },
  userName: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  stats: { flexDirection: "row", justifyContent: "space-between", padding: 14, backgroundColor: Miku.card, borderWidth: 1, borderColor: Miku.line },
  stat: { alignItems: "center", gap: 4, flex: 1 },
  statValue: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 13, textAlign: "center" },
  statLabel: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 8, textAlign: "center" },
  badges: { flexDirection: "row", gap: 7 },
  achievement: { flex: 1, minHeight: 75, alignItems: "center", justifyContent: "center", gap: 4, borderWidth: 1, borderColor: Miku.line, backgroundColor: Miku.card, paddingHorizontal: 4 },
  achievementLocked: { opacity: 0.5 },
  achievementText: { color: Miku.green, fontFamily: Miku.rajdhani, fontSize: 12, textAlign: "center" },
  accountCard: { gap: 0, paddingVertical: 2 },
  settingsCard: { gap: 0, paddingVertical: 2 },
  settingRow: { minHeight: 57, flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 7 },
  settingLabel: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 15 },
  settingDetail: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12 },
  ownerCard: { borderColor: "#564220", gap: 4 },
  ownerHeader: { flexDirection: "row", alignItems: "center", gap: 9, paddingBottom: 5 },
  ownerTitle: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 16 },
  ownerSub: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12 },
  footer: { textAlign: "center", color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12 },
});
