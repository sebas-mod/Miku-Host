import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Eyebrow, Miku, MikuButton, MikuCard, MikuScreen, StatusBadge } from "@/components/miku/ui";
import { MikuApiError, mikuApi } from "@/lib/miku-api/client";
import type { MikuHostBotCredential, MikuHostBotEnrollment, MikuUser } from "@/lib/miku-api/client";

export default function HostScreen() {
  const router = useRouter();
  const [user, setUser] = useState<MikuUser | null>(null);
  const [credentials, setCredentials] = useState<MikuHostBotCredential[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("Ai-miku");
  const [enrollment, setEnrollment] = useState<MikuHostBotEnrollment | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const isOwner = user?.role === "OWNER";

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const current = await mikuApi.restoreSession();
        if (!active) return;
        setUser(current);
        if (current?.role === "OWNER") {
          const rows = await mikuApi.listHostBotCredentials();
          if (active) setCredentials(rows);
        }
      } catch (cause) {
        if (active) setError(errorMessage(cause, "No se pudieron cargar las credenciales Ai-miku."));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!enrollment) return;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((Date.parse(enrollment.expiresAt) - Date.now()) / 1000));
      setSecondsRemaining(remaining);
      if (remaining === 0) {
        setEnrollment(null);
        setNotice("El código expiró. Genera uno nuevo para enrolar Ai-miku.");
      }
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [enrollment]);

  const refresh = async () => {
    if (!isOwner) return;
    try { setCredentials(await mikuApi.listHostBotCredentials()); }
    catch (cause) { setError(errorMessage(cause, "No se pudieron actualizar las credenciales.")); }
  };

  const create = async () => {
    const safeName = name.trim();
    if (safeName.length < 2 || safeName.length > 80) {
      setError("El nombre debe tener entre 2 y 80 caracteres.");
      return;
    }
    setBusy(true); setError(""); setNotice(""); setEnrollment(null);
    try {
      const result = await mikuApi.createHostBotEnrollment(safeName);
      setEnrollment(result);
      setSecondsRemaining(Math.max(0, Math.ceil((Date.parse(result.expiresAt) - Date.now()) / 1000)));
      setNotice("Código creado. Se muestra una sola vez y vence en 10 minutos.");
    } catch (cause) { setError(errorMessage(cause, "No se pudo crear el código de enrolamiento.")); }
    finally { setBusy(false); }
  };

  const revoke = async (id: string) => {
    setBusy(true); setError(""); setNotice("");
    try {
      await mikuApi.revokeHostBotCredential(id);
      setRevokeId(null);
      setNotice("Credencial revocada; ya no podrá autenticarse.");
      await refresh();
    } catch (cause) { setError(errorMessage(cause, "No se pudo revocar la credencial.")); }
    finally { setBusy(false); }
  };

  return (
    <MikuScreen>
      <View style={styles.top}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver al panel Owner" onPress={() => router.back()} style={styles.back}>
          <MaterialCommunityIcons name="arrow-left" size={20} color={Miku.green} /><Text style={styles.backText}>Owner</Text>
        </Pressable>
        <BrandMark size={32} />
        <StatusBadge label={loading ? "CARGANDO" : isOwner ? "SOLO OWNER" : user ? "ACCESO LIMITADO" : "SIN SESIÓN"} tone={isOwner ? "success" : "warning"} />
      </View>
      <View style={styles.heading}>
        <Eyebrow>INTEGRACIÓN SEGURA · AI-MIKU</Eyebrow>
        <Text style={styles.title}>Host Ai-miku</Text>
        <Text style={styles.body}>El bot solo gestiona altas de usuarios y grants MK. No tiene acceso a terminal/shell ni a Baileys.</Text>
      </View>

      {loading ? <Text style={styles.body}>Comprobando sesión y credenciales…</Text> : null}
      {!loading && !isOwner ? (
        <MikuCard style={styles.safety}>
          <MaterialCommunityIcons name="shield-lock-outline" size={20} color={Miku.amber} />
          <View style={{ flex: 1 }}><Text style={styles.safetyTitle}>Acceso exclusivo del OWNER</Text><Text style={styles.body}>No se muestran credenciales ni datos de ejemplo. Inicia sesión con una cuenta OWNER para continuar.</Text></View>
        </MikuCard>
      ) : null}

      {isOwner ? <>
        <MikuCard style={styles.setup}>
          <Eyebrow>ENROLAMIENTO DE UN SOLO USO</Eyebrow>
          <Text style={styles.cardTitle}>Conectar bot host</Text>
          <Text style={styles.body}>El código se introduce en Termux mediante entrada oculta; no lo pegues como argumento de comando, repositorio o chat. El servidor conserva solo el hash.</Text>
          <Text style={styles.inputLabel}>Nombre</Text>
          <TextInput accessibilityLabel="Nombre del host bot" value={name} onChangeText={setName} placeholder="Ai-miku" placeholderTextColor="#6F8377" maxLength={80} autoCapitalize="none" editable={!busy} style={styles.input} />
          <MikuButton label={busy ? "Generando…" : "Crear código de enrolamiento"} icon="key-plus" disabled={busy || name.trim().length < 2} onPress={() => void create()} />
        </MikuCard>

        {enrollment ? <MikuCard style={styles.tokenCard}>
          <Eyebrow>CÓDIGO VISIBLE UNA SOLA VEZ · {formatDuration(secondsRemaining)} RESTANTES</Eyebrow>
          <Text selectable accessibilityLabel="Código de enrolamiento, seleccionable" style={styles.token}>{enrollment.enrollmentToken}</Text>
          <Text style={styles.body}>Cópialo de forma segura y escríbelo en Termux cuando el cliente lo solicite con entrada oculta. Si ocultas este código, no podrá volver a consultarse.</Text>
          <MikuButton label="Ocultar código" icon="eye-off" tone="outline" disabled={busy} onPress={() => { setEnrollment(null); setSecondsRemaining(0); }} />
        </MikuCard> : null}

        <View style={styles.listHead}>
          <Text style={styles.cardTitle}>Credenciales Ai-miku</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Actualizar credenciales" disabled={busy} onPress={() => void refresh()} style={styles.refresh}><MaterialCommunityIcons name="refresh" size={21} color={Miku.green} /></Pressable>
        </View>
        {credentials.length === 0 && !loading ? <MikuCard><Text style={styles.body}>No hay credenciales registradas.</Text></MikuCard> : null}
        {credentials.map((item) => <MikuCard key={item.id}>
          <View style={styles.credentialHead}><MaterialCommunityIcons name="robot-outline" size={22} color={Miku.green} /><Text style={styles.credentialName}>{item.name}</Text><StatusBadge label={credentialStatus(item).label} tone={credentialStatus(item).tone} /></View>
          <Text style={styles.meta}>Creada: {formatDate(item.createdAt)}</Text>
          <Text style={styles.meta}>Vence: {formatDate(item.expiresAt)}</Text>
          <Text style={styles.meta}>Último uso: {item.lastUsedAt ? formatDate(item.lastUsedAt) : "nunca"}</Text>
          {item.revokedAt ? <Text style={styles.meta}>Revocada: {formatDate(item.revokedAt)}</Text> : revokeId === item.id ? <View style={styles.confirmBox}>
            <Text style={styles.confirmText}>¿Revocar esta credencial de forma permanente? El bot dejará de autenticarse.</Text>
            <View style={styles.confirmActions}><MikuButton label="Cancelar" tone="outline" compact disabled={busy} onPress={() => setRevokeId(null)} /><MikuButton label={busy ? "Revocando…" : "Confirmar revocación"} icon="shield-off" compact disabled={busy} onPress={() => void revoke(item.id)} /></View>
          </View> : <MikuButton label="Revocar credencial" icon="shield-off" tone="quiet" compact disabled={busy} onPress={() => { setError(""); setNotice(""); setRevokeId(item.id); }} />}
        </MikuCard>)}
      </> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
    </MikuScreen>
  );
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof MikuApiError ? error.message : fallback;
}
function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "fecha no disponible" : date.toLocaleString("es-ES");
}
function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
function credentialStatus(item: MikuHostBotCredential): { label: string; tone: "muted" | "warning" | "success" } {
  if (item.revokedAt) return { label: "REVOCADA", tone: "muted" };
  if (Date.parse(item.expiresAt) <= Date.now()) return { label: "VENCIDA", tone: "warning" };
  return { label: "ACTIVA", tone: "success" };
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 },
  backText: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  heading: { gap: 5 },
  title: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 22 },
  body: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14, lineHeight: 19 },
  safety: { flexDirection: "row", alignItems: "flex-start", gap: 9, borderColor: "#564220" },
  safetyTitle: { color: Miku.amber, fontFamily: Miku.rajdhaniBold, fontSize: 16 },
  setup: { borderColor: "#564220" },
  cardTitle: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 17 },
  inputLabel: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  input: { minHeight: 48, paddingHorizontal: 12, color: Miku.text, backgroundColor: "#090609", borderWidth: 1, borderColor: Miku.line, fontFamily: Miku.rajdhani, fontSize: 16 },
  tokenCard: { borderColor: Miku.green },
  token: { padding: 12, color: Miku.green, backgroundColor: "#07100A", borderWidth: 1, borderColor: "#37513D", fontFamily: "monospace", fontSize: 14, letterSpacing: 0.2 },
  listHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  refresh: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  credentialHead: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 8 },
  credentialName: { flex: 1, color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 16 },
  meta: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13, lineHeight: 19 },
  confirmBox: { padding: 10, gap: 8, borderWidth: 1, borderColor: "#564220", backgroundColor: "#20160C" },
  confirmText: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 14, lineHeight: 18 },
  confirmActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  error: { color: Miku.redSoft, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  notice: { color: Miku.green, fontFamily: Miku.rajdhani, fontSize: 14 },
});
