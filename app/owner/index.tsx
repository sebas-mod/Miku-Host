import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Href, useRouter } from "expo-router";
import * as Crypto from "expo-crypto";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Divider, Eyebrow, Miku, MikuButton, MikuCard, MikuScreen, StatusBadge } from "@/components/miku/ui";
import { MikuApiError, mikuApi, type MikuAdminOverview, type MikuTransaction, type MikuUser } from "@/lib/miku-api/client";

const demoTransactions = [
  { user: "LunaBot", amount: "+100 MK", date: "Hoy · 10:10" },
  { user: "CarlosZ", amount: "+50 MK", date: "Hoy · 09:42" },
  { user: "NekoShop", amount: "+200 MK", date: "Ayer · 19:05" },
];

export default function OwnerScreen() {
  const router = useRouter();
  const [user, setUser] = useState<MikuUser | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [overview, setOverview] = useState<MikuAdminOverview | null>(null);
  const [recent, setRecent] = useState<MikuTransaction[]>([]);
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("50");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const pendingKey = useRef<string | null>(null);
  const isOwner = user?.role === "OWNER";
  const isDemo = !user && sessionChecked;

  const refreshOwnerData = useCallback(async (isActive: () => boolean = () => true) => {
    try {
      const [nextOverview, nextRecent] = await Promise.all([
        mikuApi.getAdminOverview(),
        mikuApi.listAdminTransactions({ kind: "ADMIN_GRANT", limit: 5 }),
      ]);
      if (!isActive()) return;
      setOverview(nextOverview);
      setRecent(nextRecent);
    } catch (error) {
      if (!isActive()) return;
      setMessage(error instanceof MikuApiError ? error.message : "No se pudieron cargar los datos Owner.");
      setMessageError(true);
    } finally {
      if (isActive()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void mikuApi.restoreSession().then(async (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      setSessionChecked(true);
      if (nextUser?.role === "OWNER") await refreshOwnerData(() => active);
      else setLoading(false);
    }).catch((error) => {
      if (!active) return;
      setSessionChecked(true);
      setMessage(error instanceof MikuApiError ? error.message : "No se pudo comprobar la sesión.");
      setMessageError(true);
    });
    return () => { active = false; };
  }, [refreshOwnerData]);

  const sendCredits = async () => {
    if (!isOwner || sending) return;
    const numericAmount = Number(amount);
    if (!recipient.trim() || !Number.isInteger(numericAmount) || numericAmount < 1 || numericAmount > 10_000) {
      setMessage("Indica un usuario existente y una cantidad entera entre 1 y 10.000 MK.");
      setMessageError(true);
      return;
    }
    setSending(true);
    setMessage("");
    setMessageError(false);
    const idempotencyKey = pendingKey.current ?? Crypto.randomUUID();
    pendingKey.current = idempotencyKey;
    try {
      const result = await mikuApi.grantCredits({ username: recipient.trim(), amount: numericAmount, ...(reason.trim() ? { reason: reason.trim() } : {}) }, idempotencyKey);
      pendingKey.current = null;
      setMessage(`${result.duplicate ? "La concesión ya se había aplicado." : "Concesión registrada."} ${result.amountMk} MK · saldo destino ${result.balanceMk} MK.`);
      setMessageError(false);
      await refreshOwnerData();
    } catch (error) {
      setMessage(error instanceof MikuApiError ? error.message : "No se pudieron conceder los créditos.");
      setMessageError(true);
    } finally {
      setSending(false);
    }
  };

  const transactionRows = isOwner
    ? recent.map((transaction) => {
        const recipientEntry = transaction.entries?.find((entry) => entry.accountType === "USER");
        const signedAmount = Number(recipientEntry?.amountMk ?? transaction.amountMk ?? 0);
        return {
          user: recipientEntry?.username ?? "Usuario",
          amount: `${signedAmount >= 0 ? "+" : ""}${signedAmount.toLocaleString("es-ES")} MK`,
          date: new Date(transaction.createdAt).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" }),
        };
      })
    : isDemo ? demoTransactions : [];

  return (
    <MikuScreen>
      <View style={styles.top}>
        <Pressable onPress={() => router.back()} style={styles.back}><MaterialCommunityIcons name="arrow-left" size={20} color={Miku.green} /><Text style={styles.backText}>Perfil</Text></Pressable>
        <BrandMark size={32} />
        <StatusBadge label={isOwner ? "SOLO OWNER" : isDemo ? "DEMO" : "ACCESO LIMITADO"} tone={isOwner ? "success" : "warning"} />
      </View>
      <View style={styles.titleBlock}>
        <Eyebrow>ADMINISTRACIÓN</Eyebrow>
        <Text style={styles.title}>Panel Owner</Text>
        <Text style={styles.subtitle}>{isOwner ? "Datos obtenidos del backend; cada operación vuelve a validar permisos." : isDemo ? "Vista de muestra. No se ejecutan acciones sin iniciar sesión como OWNER." : "Este panel requiere rol OWNER; la autorización definitiva la aplica el servidor."}</Text>
      </View>
      <MikuCard style={styles.metrics}>
        <View style={styles.metric}><MaterialCommunityIcons name="wallet-plus-outline" size={20} color={Miku.redSoft} /><Text style={styles.metricValue}>{isOwner ? `${(overview?.creditsGrantedTodayMk ?? 0).toLocaleString("es-ES")} MK` : isDemo ? "350 MK" : "—"}</Text><Text style={styles.metricLabel}>{isOwner ? "ENTREGADOS HOY" : "ENTREGADOS · DEMO"}</Text></View>
        <View style={styles.metric}><MaterialCommunityIcons name="account-group-outline" size={20} color={Miku.redSoft} /><Text style={styles.metricValue}>{isOwner ? (overview?.userCount ?? "—") : isDemo ? "128" : "—"}</Text><Text style={styles.metricLabel}>{isOwner ? "USUARIOS" : "USUARIOS · DEMO"}</Text></View>
      </MikuCard>
      {loading ? <Text style={styles.status}>Actualizando datos administrativos…</Text> : null}
      <MikuCard>
        <View style={styles.section}><MaterialCommunityIcons name="hand-coin-outline" size={20} color={Miku.redSoft} /><Text style={styles.sectionTitle}>Dar créditos MK</Text></View>
        <Field label="USUARIO DESTINO" value={recipient} onChangeText={(value) => { setRecipient(value); pendingKey.current = null; }} placeholder="Nombre de usuario" editable={isOwner && !sending} />
        <View style={styles.field}><Text style={styles.label}>CANTIDAD</Text><View style={styles.amountWrap}><TextInput value={amount} onChangeText={(value) => { setAmount(value); pendingKey.current = null; }} keyboardType="number-pad" editable={isOwner && !sending} style={[styles.amountInput, !isOwner && styles.disabledInput]} accessibilityLabel="Cantidad de créditos MK" /><Text style={styles.mk}>MK</Text></View></View>
        <View style={styles.shortcuts}>{[50, 100, 500].map((value) => <Pressable key={value} disabled={!isOwner || sending} style={[styles.shortcut, !isOwner && styles.disabledControl]} onPress={() => { setAmount(String(value)); pendingKey.current = null; }}><Text style={styles.shortcutText}>+{value}</Text></Pressable>)}</View>
        <Field label="MOTIVO · OPCIONAL" value={reason} onChangeText={(value) => { setReason(value); pendingKey.current = null; }} placeholder="Motivo del ajuste" editable={isOwner && !sending} />
        <MikuButton label={sending ? "Enviando…" : isOwner ? "Enviar créditos" : "Inicia sesión como OWNER"} icon={isOwner ? "send" : "login"} disabled={!isOwner || sending} onPress={() => void sendCredits()} />
        {message ? <Text style={[styles.notice, messageError && styles.error]}>{message}</Text> : null}
      </MikuCard>
      <MikuCard>
        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Últimos envíos</Text><StatusBadge label={isOwner ? "BACKEND" : "DEMO"} tone={isOwner ? "success" : "muted"} /></View>
        {transactionRows.length ? transactionRows.map((row, index) => <View key={`${row.user}-${row.date}-${index}`}>{index ? <Divider /> : null}<SendRow {...row} /></View>) : <Text style={styles.empty}>{isOwner ? "Aún no hay concesiones." : "Inicia sesión como OWNER para consultar el historial real."}</Text>}
      </MikuCard>
      <MikuCard style={styles.links}>
        <AdminLink icon="account-key-outline" label="Roles y administradores" onPress={() => router.push("/owner/roles" as Href)} />
        <Divider />
        <AdminLink icon="server-network" label="Nodos VPS" onPress={() => router.push("/owner/nodes" as Href)} />
        {isOwner ? <>
          <Divider />
          <AdminLink icon="robot-outline" label="Host Ai-miku" onPress={() => router.push("/owner/host" as Href)} />
        </> : null}
        <Divider />
        <AdminLink icon="clipboard-text-clock-outline" label="Auditoría de MK" onPress={() => router.push("/owner/audit" as Href)} />
      </MikuCard>
      {isDemo ? <MikuButton label="Iniciar sesión" icon="login" tone="outline" onPress={() => router.push("/login" as Href)} /> : null}
      <Text style={styles.footer}>{isOwner ? "Acceso administrativo autenticado. Si el backend no está configurado, no hay datos reales disponibles." : isDemo ? "Los valores con DEMO son ficticios y no representan permisos ni actividad real." : "Acceso denegado para esta pantalla. Los endpoints del servidor mantienen la protección."}</Text>
    </MikuScreen>
  );
}

function Field({ label, value, onChangeText, placeholder, editable }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; editable: boolean }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput value={value} onChangeText={onChangeText} editable={editable} placeholder={placeholder} placeholderTextColor="#668A74" style={[styles.input, !editable && styles.disabledInput]} accessibilityLabel={label} /></View>;
}

function SendRow({ user, amount, date }: { user: string; amount: string; date: string }) {
  return <View style={styles.sendRow}><View style={styles.userIcon}><MaterialCommunityIcons name="account-outline" size={19} color={Miku.redSoft} /></View><View style={{ flex: 1 }}><Text style={styles.userName}>{user}</Text><Text style={styles.date}>{date}</Text></View><Text style={styles.sendAmount}>{amount}</Text></View>;
}

function AdminLink({ icon, label, onPress }: { icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"]; label: string; onPress: () => void }) {
  return <Pressable style={styles.linkRow} onPress={onPress}><MaterialCommunityIcons name={icon} size={20} color={Miku.redSoft} /><Text style={styles.linkText}>{label}</Text><MaterialCommunityIcons name="chevron-right" size={18} color={Miku.muted} /></Pressable>;
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 },
  backText: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  titleBlock: { gap: 5 },
  title: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 22 },
  subtitle: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14, lineHeight: 18 },
  metrics: { flexDirection: "row", gap: 10, padding: 12 },
  metric: { flex: 1, gap: 5 },
  metricValue: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 17 },
  metricLabel: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 8, letterSpacing: 0.4 },
  section: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 12 },
  field: { gap: 5 },
  label: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 8, letterSpacing: 0.5 },
  input: { minHeight: 46, borderWidth: 1, borderColor: Miku.line, backgroundColor: "#11070A", paddingHorizontal: 12, color: Miku.text, fontFamily: Miku.rajdhani, fontSize: 15, outlineStyle: "none" as never },
  amountWrap: { minHeight: 46, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: Miku.line, backgroundColor: "#11070A", paddingHorizontal: 12 },
  amountInput: { flex: 1, color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 16, outlineStyle: "none" as never },
  disabledInput: { opacity: 0.55 },
  mk: { color: Miku.redSoft, fontFamily: Miku.orbitronMedium, fontSize: 12 },
  shortcuts: { flexDirection: "row", gap: 8 },
  shortcut: { minHeight: 44, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: Miku.line, paddingHorizontal: 14 },
  disabledControl: { opacity: 0.5 },
  shortcutText: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 15 },
  notice: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 13, lineHeight: 18 },
  error: { color: Miku.redSoft },
  status: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13 },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sendRow: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 9 },
  userIcon: { width: 36, height: 36, alignItems: "center", justifyContent: "center", backgroundColor: "#2A1017" },
  userName: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 15 },
  date: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12 },
  sendAmount: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 10 },
  empty: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  links: { gap: 0, paddingVertical: 3 },
  linkRow: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10 },
  linkText: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 15, flex: 1 },
  footer: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13, textAlign: "center" },
});
