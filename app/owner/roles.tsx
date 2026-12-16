import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Divider, Eyebrow, Miku, MikuButton, MikuCard, MikuScreen, StatusBadge } from "@/components/miku/ui";
import { MikuApiError, mikuApi, type MikuSubAdmin, type MikuUser } from "@/lib/miku-api/client";

const permissionItems: { id: MikuSubAdmin["permissions"][number]; label: string; detail: string }[] = [
  { id: "GRANT_CREDITS", label: "Dar créditos MK", detail: "Sujeto al tope diario configurado" },
  { id: "VIEW_USERS", label: "Ver lista de usuarios", detail: "Datos básicos de cuenta" },
  { id: "SUSPEND_BOTS", label: "Suspender bots", detail: "Solo cuando el módulo de bots esté disponible" },
];

const demoAdmins = [{ id: "demo", username: "LunaMod", displayName: "LunaMod", permissions: ["VIEW_USERS"] as MikuSubAdmin["permissions"], dailyGrantCap: 200, createdAt: "" }];

export default function RolesScreen() {
  const router = useRouter();
  const [user, setUser] = useState<MikuUser | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [admins, setAdmins] = useState<MikuSubAdmin[]>([]);
  const [username, setUsername] = useState("");
  const [dailyGrantCap, setDailyGrantCap] = useState("200");
  const [selected, setSelected] = useState<MikuSubAdmin["permissions"]>(["VIEW_USERS"]);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const isOwner = user?.role === "OWNER";
  const isDemo = !user && sessionChecked;

  const loadAdmins = useCallback(async (isActive: () => boolean = () => true) => {
    try {
      const nextAdmins = await mikuApi.listSubAdmins();
      if (!isActive()) return;
      setAdmins(nextAdmins);
    } catch (error) {
      if (!isActive()) return;
      setMessage(error instanceof MikuApiError ? error.message : "No se pudo cargar el equipo.");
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
      if (nextUser?.role === "OWNER") await loadAdmins(() => active);
      else setLoading(false);
    }).catch((error) => {
      if (!active) return;
      setSessionChecked(true);
      setLoading(false);
      setMessage(error instanceof MikuApiError ? error.message : "No se pudo verificar la sesión.");
      setMessageError(true);
    });
    return () => { active = false; };
  }, [loadAdmins]);

  const toggle = (id: MikuSubAdmin["permissions"][number]) => {
    setSelected((items) => items.includes(id) ? items.filter((item) => item !== id) : [...items, id]);
  };

  const assign = async () => {
    if (!isOwner || saving) return;
    const cap = Number(dailyGrantCap);
    if (!username.trim() || !Number.isInteger(cap) || cap < 1 || cap > 50_000) {
      setMessage("Indica un usuario y un tope diario entero entre 1 y 50.000 MK.");
      setMessageError(true);
      return;
    }
    setSaving(true);
    setMessage("");
    setMessageError(false);
    try {
      await mikuApi.assignSubAdmin({ username: username.trim(), permissions: selected, dailyGrantCap: cap });
      setMessage(`Permisos actualizados para ${username.trim()}.`);
      setMessageError(false);
      setUsername("");
      await loadAdmins();
    } catch (error) {
      setMessage(error instanceof MikuApiError ? error.message : "No se pudo guardar el rol.");
      setMessageError(true);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (admin: MikuSubAdmin) => {
    if (!isOwner || saving || admin.id === "demo") return;
    setSaving(true);
    setMessage("");
    setMessageError(false);
    try {
      await mikuApi.removeSubAdmin(admin.id);
      setMessage(`Se revocó el rol de ${admin.username}.`);
      setConfirmingId(null);
      await loadAdmins();
    } catch (error) {
      setMessage(error instanceof MikuApiError ? error.message : "No se pudo revocar el rol.");
      setMessageError(true);
    } finally {
      setSaving(false);
    }
  };

  const displayedAdmins = isOwner ? admins : isDemo ? demoAdmins : [];

  return (
    <MikuScreen>
      <View style={styles.top}><Pressable onPress={() => router.back()} style={styles.back}><MaterialCommunityIcons name="arrow-left" size={20} color={Miku.green} /><Text style={styles.backText}>Owner</Text></Pressable><BrandMark size={32} /><StatusBadge label={isOwner ? "OWNER" : isDemo ? "DEMO" : "RESTRINGIDO"} tone={isOwner ? "success" : "warning"} /></View>
      <View style={styles.heading}><Eyebrow>CONTROL DE ACCESO</Eyebrow><Text style={styles.title}>Roles y admins</Text><Text style={styles.subtitle}>{isOwner ? "Equipo y permisos consultados desde el backend." : isDemo ? "Vista ilustrativa; no asigna ni revoca permisos." : "Esta función requiere rol OWNER. El servidor valida cada operación."}</Text></View>
      <View style={styles.roleRow}><RoleCard role="OWNER" description="Control total" tone="owner" /><RoleCard role="SUB_ADMIN" description="Permisos limitados" tone="admin" /><RoleCard role="USER" description="Recursos propios" tone="user" /></View>
      <MikuCard>
        <View style={styles.section}><MaterialCommunityIcons name="account-key-outline" size={20} color={Miku.redSoft} /><Text style={styles.sectionTitle}>Asignar sub-admin</Text></View>
        <Text style={styles.fieldLabel}>USUARIO EXISTENTE</Text>
        <TextInput value={username} onChangeText={setUsername} editable={isOwner && !saving} autoCapitalize="none" placeholder="Nombre de usuario" placeholderTextColor="#668A74" style={[styles.input, !isOwner && styles.disabled]} accessibilityLabel="Usuario existente" />
        <Text style={styles.fieldLabel}>TOPE DIARIO DE CONCESIÓN (MK)</Text>
        <TextInput value={dailyGrantCap} onChangeText={setDailyGrantCap} editable={isOwner && !saving} keyboardType="number-pad" style={[styles.input, !isOwner && styles.disabled]} accessibilityLabel="Tope diario de créditos" />
        <Text style={styles.permissionsLabel}>PERMISOS CONCEDIDOS</Text>
        {permissionItems.map((item) => <Pressable key={item.id} disabled={!isOwner || saving} onPress={() => toggle(item.id)} style={styles.permissionRow} accessibilityRole="checkbox" accessibilityState={{ checked: selected.includes(item.id), disabled: !isOwner }}><View style={[styles.checkbox, selected.includes(item.id) && styles.checked]}>{selected.includes(item.id) ? <MaterialCommunityIcons name="check" size={13} color={Miku.bg} /> : null}</View><View style={{ flex: 1 }}><Text style={styles.permissionTitle}>{item.label}</Text><Text style={styles.permissionDetail}>{item.detail}</Text></View></Pressable>)}
        <MikuButton label={saving ? "Guardando…" : isOwner ? "Guardar permisos" : "Solo OWNER"} icon="account-plus-outline" disabled={!isOwner || saving} onPress={() => void assign()} />
        {message ? <Text style={[styles.message, messageError && styles.error]}>{message}</Text> : null}
      </MikuCard>
      <MikuCard>
        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Equipo</Text><StatusBadge label={isOwner ? `${admins.length} SUB-ADMINS` : "DEMO"} tone={isOwner ? "success" : "muted"} /></View>
        {loading ? <Text style={styles.empty}>Actualizando equipo…</Text> : null}
        {!loading && displayedAdmins.length === 0 ? <Text style={styles.empty}>{isOwner ? "No hay sub-admins asignados." : "Inicia sesión como OWNER para consultar el equipo real."}</Text> : null}
        {displayedAdmins.map((admin, index) => <View key={admin.id}>
          {index ? <Divider /> : null}
          <View style={styles.member}><View style={styles.memberAvatar}><Text style={styles.initial}>{admin.username.slice(0, 2).toUpperCase()}</Text></View><View style={{ flex: 1 }}><Text style={styles.memberName}>{admin.displayName || admin.username}</Text><Text style={styles.memberSub}>{admin.permissions.length} permiso(s) · tope {admin.dailyGrantCap} MK/día</Text></View><StatusBadge label="SUB ADMIN" tone="credit" /></View>
          <View style={styles.permissionPills}>{admin.permissions.map((permission) => <View key={permission} style={styles.permissionPill}><Text style={styles.pillText}>{permission}</Text></View>)}</View>
          {isOwner ? confirmingId === admin.id ? <View style={styles.confirmRow}><Text style={styles.confirmText}>¿Quitar el rol a {admin.username}?</Text><Pressable style={styles.cancelButton} onPress={() => setConfirmingId(null)}><Text style={styles.cancelText}>Cancelar</Text></Pressable><Pressable style={styles.confirmButton} disabled={saving} onPress={() => void remove(admin)}><Text style={styles.removeText}>Confirmar</Text></Pressable></View> : <Pressable style={styles.removeButton} onPress={() => setConfirmingId(admin.id)}><MaterialCommunityIcons name="account-remove-outline" size={17} color={Miku.redSoft} /><Text style={styles.removeText}>Quitar acceso</Text></Pressable> : null}
        </View>)}
      </MikuCard>
      <Text style={styles.footer}>{isOwner ? "Las mutaciones se autorizan y auditan en el backend; ocultar botones no sustituye controles de servidor." : isDemo ? "La cuenta y el equipo de ejemplo no son usuarios ni roles reales." : "No se concedieron ni se modificaron permisos."}</Text>
    </MikuScreen>
  );
}

function RoleCard({ role, description, tone }: { role: string; description: string; tone: "owner" | "admin" | "user" }) {
  const color = tone === "owner" ? Miku.amber : tone === "admin" ? Miku.redSoft : Miku.green;
  return <View style={styles.roleCard}><Text style={[styles.role, { color }]}>{role}</Text><Text style={styles.roleDescription}>{description}</Text></View>;
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 },
  backText: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  heading: { gap: 5 },
  title: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 21 },
  subtitle: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14, lineHeight: 18 },
  roleRow: { flexDirection: "row", gap: 6 },
  roleCard: { flex: 1, minHeight: 68, justifyContent: "center", gap: 4, padding: 9, borderWidth: 1, borderColor: Miku.line, backgroundColor: Miku.card },
  role: { fontFamily: Miku.orbitronMedium, fontSize: 9 },
  roleDescription: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 11 },
  section: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 12 },
  fieldLabel: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 8, letterSpacing: 0.5 },
  input: { minHeight: 46, borderWidth: 1, borderColor: Miku.line, backgroundColor: "#11070A", paddingHorizontal: 12, color: Miku.text, fontFamily: Miku.rajdhani, fontSize: 15, outlineStyle: "none" as never },
  disabled: { opacity: 0.5 },
  permissionsLabel: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 8, letterSpacing: 0.5 },
  permissionRow: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10 },
  checkbox: { width: 19, height: 19, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: Miku.muted },
  checked: { backgroundColor: Miku.green, borderColor: Miku.green },
  permissionTitle: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 15 },
  permissionDetail: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12 },
  message: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 13, lineHeight: 18 },
  error: { color: Miku.redSoft },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  member: { flexDirection: "row", alignItems: "center", gap: 9, minHeight: 54 },
  memberAvatar: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 20, backgroundColor: "#2A1017" },
  initial: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 10 },
  memberName: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 16 },
  memberSub: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12 },
  permissionPills: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginLeft: 47 },
  permissionPill: { alignSelf: "flex-start", borderWidth: 1, borderColor: Miku.line, paddingHorizontal: 8, paddingVertical: 5 },
  pillText: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 8 },
  removeButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7 },
  removeText: { color: Miku.redSoft, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  confirmRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  confirmText: { flex: 1, minWidth: 150, color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 13 },
  cancelButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  cancelText: { color: Miku.muted, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  confirmButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10, backgroundColor: "#260C14" },
  empty: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  footer: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13, textAlign: "center" },
});
