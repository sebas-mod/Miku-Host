import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Eyebrow, Miku, MikuButton, MikuCard, MikuScreen, StatusBadge } from "@/components/miku/ui";
import { MikuApiError, mikuApi } from "@/lib/miku-api/client";
import type { MikuNode, MikuNodeEnrollment, MikuUser } from "@/lib/miku-api/client";

type EnrollmentDisplay = MikuNodeEnrollment & { nodeName: string };

export default function NodesScreen() {
  const router = useRouter();
  const [user, setUser] = useState<MikuUser | null>(null);
  const [nodes, setNodes] = useState<MikuNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showSetup, setShowSetup] = useState(false);
  const [nodeName, setNodeName] = useState("");
  const [enrollment, setEnrollment] = useState<EnrollmentDisplay | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [revokeId, setRevokeId] = useState<string | null>(null);

  const isOwner = user?.role === "OWNER";
  const connectedCount = useMemo(() => nodes.filter((node) => node.status === "CONNECTED").length, [nodes]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const current = await mikuApi.restoreSession();
        if (!active) return;
        setUser(current);
        if (current?.role === "OWNER") {
          const result = await mikuApi.listAdminNodes();
          if (active) setNodes(result);
        } else {
          setNodes([]);
        }
      } catch (cause) {
        if (active) setError(errorMessage(cause));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!enrollment) {
      return;
    }
    const updateExpiry = () => {
      const remaining = Math.max(0, Math.ceil((Date.parse(enrollment.expiresAt) - Date.now()) / 1000));
      setSecondsRemaining(remaining);
      if (remaining === 0) {
        setEnrollment(null);
        setNotice("El token de enrolamiento expiró. Genera uno nuevo para continuar.");
      }
    };
    const interval = setInterval(updateExpiry, 1000);
    return () => clearInterval(interval);
  }, [enrollment]);

  const refreshNodes = async () => {
    if (!isOwner) return;
    setError("");
    try {
      setNodes(await mikuApi.listAdminNodes());
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const createEnrollment = async () => {
    const safeName = nodeName.trim();
    if (safeName.length < 2 || safeName.length > 80) {
      setError("El nombre del nodo debe tener entre 2 y 80 caracteres.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await mikuApi.createNodeEnrollment(safeName);
      const nextEnrollment = { ...created, nodeName: safeName };
      setSecondsRemaining(Math.max(0, Math.ceil((Date.parse(nextEnrollment.expiresAt) - Date.now()) / 1000)));
      setEnrollment(nextEnrollment);
      setNodeName("");
      setShowSetup(false);
      setNotice("Token creado. Se muestra aquí una sola vez y expira en 10 minutos.");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const revokeNode = async (nodeId: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await mikuApi.revokeNode(nodeId);
      setRevokeId(null);
      setNotice("Nodo revocado. Sus credenciales ya no pueden autenticarse.");
      await refreshNodes();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <MikuScreen>
      <View style={styles.top}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver al panel Owner" onPress={() => router.back()} style={styles.back}>
          <MaterialCommunityIcons name="arrow-left" size={20} color={Miku.green} />
          <Text style={styles.backText}>Owner</Text>
        </Pressable>
        <BrandMark size={32} />
        <StatusBadge label={loading ? "CARGANDO" : isOwner ? "SOLO OWNER" : user ? "ACCESO LIMITADO" : "DEMO"} tone={isOwner ? "success" : "warning"} />
      </View>

      <View style={styles.heading}>
        <Eyebrow>COMPUTE REMOTO · CONTROL DE NODOS</Eyebrow>
        <Text style={styles.title}>Nodos VPS</Text>
        <Text style={styles.subtitle}>El registro usa enrolamiento de un solo uso y telemetría autenticada. Esta pantalla no ejecuta bots ni comandos.</Text>
      </View>

      {user && !isOwner ? (
        <MikuCard style={styles.safety}>
          <MaterialCommunityIcons name="shield-lock-outline" size={20} color={Miku.amber} />
          <View style={{ flex: 1 }}>
            <Text style={styles.safetyTitle}>Acceso exclusivo del OWNER</Text>
            <Text style={styles.safetyText}>El backend debe autorizar cada operación; esta vista no muestra nodos ni datos de muestra para otras cuentas.</Text>
          </View>
        </MikuCard>
      ) : null}

      {!user && !loading && !error ? (
        <MikuCard style={styles.demoCard}>
          <Eyebrow>DEMO · SIN SESIÓN</Eyebrow>
          <Text style={styles.emptyTitle}>Aún no hay nodos reales en esta vista</Text>
          <Text style={styles.body}>Inicia sesión con una cuenta OWNER y conecta el backend para consultar nodos. No se muestra estado de servidor ni uso de recursos ficticios.</Text>
        </MikuCard>
      ) : null}

      {isOwner ? (
        <>
          <MikuCard style={styles.summary}>
            <View style={styles.summaryIcon}><MaterialCommunityIcons name="server-network" size={24} color={Miku.redSoft} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.summaryTitle}>Red de nodos</Text>
              <Text style={styles.summaryText}>{nodes.length} registrados · {connectedCount} con heartbeat reciente</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Actualizar nodos" onPress={() => void refreshNodes()} style={styles.refresh}>
              <MaterialCommunityIcons name="refresh" size={21} color={Miku.green} />
            </Pressable>
          </MikuCard>

          {loading ? <Text style={styles.body}>Consultando el backend…</Text> : null}
          {!loading && nodes.length === 0 ? (
            <MikuCard style={styles.emptyCard}>
              <MaterialCommunityIcons name="server-off" size={25} color={Miku.muted} />
              <Text style={styles.emptyTitle}>No hay nodos registrados</Text>
              <Text style={styles.body}>Genera un token de enrolamiento y úsalo en un agente instalado en tu servidor.</Text>
            </MikuCard>
          ) : null}

          {nodes.map((node) => (
            <NodeCard key={node.id} node={node} confirm={revokeId === node.id} busy={busy}
              onRequestRevoke={() => setRevokeId(node.id)} onCancelRevoke={() => setRevokeId(null)}
              onConfirmRevoke={() => void revokeNode(node.id)} />
          ))}

          <MikuButton label={showSetup ? "Cancelar alta" : "Agregar nodo"} icon={showSetup ? "close" : "plus"} tone="outline" disabled={busy} onPress={() => { setShowSetup((value) => !value); setError(""); setNotice(""); }} />
          {showSetup ? (
            <MikuCard style={styles.setup}>
              <Eyebrow>ALTA SEGURA · TOKEN DE UN SOLO USO</Eyebrow>
              <Text style={styles.setupTitle}>Preparar enrolamiento</Text>
              <Text style={styles.body}>El token expira en 10 minutos. El servidor guarda solo su hash. No lo pegues en un comando, repositorio ni chat.</Text>
              <Text style={styles.inputLabel}>Nombre del servidor</Text>
              <TextInput accessibilityLabel="Nombre del servidor" value={nodeName} onChangeText={setNodeName} placeholder="p. ej. VPS principal" placeholderTextColor="#6F8377" maxLength={80} autoCapitalize="words" style={styles.input} />
              <MikuButton label={busy ? "Generando…" : "Generar token de enrolamiento"} icon="key-plus" disabled={busy || nodeName.trim().length < 2} onPress={() => void createEnrollment()} />
            </MikuCard>
          ) : null}

          {enrollment ? (
            <MikuCard style={styles.tokenCard}>
              <Eyebrow>TOKEN VISIBLE UNA SOLA VEZ · {formatDuration(secondsRemaining)} RESTANTES</Eyebrow>
              <Text style={styles.setupTitle}>{enrollment.nodeName}</Text>
              <Text selectable style={styles.token}>{enrollment.enrollmentToken}</Text>
              <Text style={styles.body}>Cópialo ahora y entrégalo al agente por un canal protegido. El agente disponible solo se enrola y envía heartbeats; aún no ejecuta bots. Al salir de esta pantalla, este valor se pierde.</Text>
              <MikuButton label="Ocultar token" icon="eye-off" tone="outline" onPress={() => { setEnrollment(null); setSecondsRemaining(0); }} />
            </MikuCard>
          ) : null}
        </>
      ) : null}

      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <MikuCard style={styles.safety}>
        <MaterialCommunityIcons name="shield-lock-outline" size={20} color={Miku.amber} />
        <View style={{ flex: 1 }}>
          <Text style={styles.safetyTitle}>Ejecución de bots bloqueada</Text>
          <Text style={styles.safetyText}>No hay RemoteRunner operativo, cola de tareas ni aislamiento verificado por bot. El agente de control no acepta órdenes de shell ni instala repositorios.</Text>
        </View>
      </MikuCard>
    </MikuScreen>
  );
}

function NodeCard({ node, confirm, busy, onRequestRevoke, onCancelRevoke, onConfirmRevoke }: {
  node: MikuNode;
  confirm: boolean;
  busy: boolean;
  onRequestRevoke: () => void;
  onCancelRevoke: () => void;
  onConfirmRevoke: () => void;
}) {
  const status = statusPresentation(node.status);
  const cpu = node.cpuPercent;
  const memoryPercent = node.memoryTotalMb && node.memoryTotalMb > 0 && node.memoryUsedMb !== null
    ? Math.min(100, Math.max(0, node.memoryUsedMb / node.memoryTotalMb * 100)) : null;
  const memoryText = node.memoryUsedMb !== null && node.memoryTotalMb !== null
    ? `${formatMb(node.memoryUsedMb)} / ${formatMb(node.memoryTotalMb)}` : "Sin telemetría";
  return (
    <MikuCard>
      <View style={styles.nodeHeader}>
        <View style={styles.nodeIcon}><MaterialCommunityIcons name="server" size={22} color={Miku.green} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.nodeName}>{node.name}</Text>
          <Text style={styles.nodeSub}>Agente {node.agentVersion ?? "sin versión"}</Text>
        </View>
        <StatusBadge label={status.label} tone={status.tone} />
      </View>
      <View style={styles.metrics}>
        <Usage label="CPU" value={cpu} text={cpu === null ? "Sin telemetría" : `${cpu.toFixed(1)}%`} />
        <Usage label="RAM" value={memoryPercent} text={memoryText} />
      </View>
      <Text style={styles.caption}>Último heartbeat: {node.lastHeartbeatAt ? formatDate(node.lastHeartbeatAt) : "nunca"}</Text>
      {node.status !== "REVOKED" ? confirm ? (
        <View style={styles.confirmBox}>
          <Text style={styles.confirmText}>Revocar este nodo de forma permanente? Sus credenciales dejarán de funcionar.</Text>
          <View style={styles.confirmActions}>
            <MikuButton label="Cancelar" tone="outline" compact disabled={busy} onPress={onCancelRevoke} />
            <MikuButton label="Revocar" icon="shield-off" compact disabled={busy} onPress={onConfirmRevoke} />
          </View>
        </View>
      ) : <MikuButton label="Revocar credencial" icon="shield-off" tone="quiet" compact disabled={busy} onPress={onRequestRevoke} /> : null}
    </MikuCard>
  );
}

function Usage({ label, value, text }: { label: string; value: number | null; text: string }) {
  const width = value === null ? "0%" : `${Math.min(100, Math.max(0, value))}%`;
  return (
    <View style={styles.usage}>
      <View style={styles.usageHead}><Text style={styles.usageLabel}>{label}</Text><Text style={styles.usageValue}>{text}</Text></View>
      <View style={styles.track}><View style={[styles.fill, { width }]} /></View>
    </View>
  );
}

function statusPresentation(status: MikuNode["status"]) {
  switch (status) {
    case "CONNECTED": return { label: "CONECTADO", tone: "success" as const };
    case "DISCONNECTED": return { label: "DESCONECTADO", tone: "warning" as const };
    case "REVOKED": return { label: "REVOCADO", tone: "muted" as const };
    default: return { label: "PENDIENTE", tone: "warning" as const };
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof MikuApiError) return error.message;
  return "No se pudo completar la operación del nodo. Revisa la conexión e inténtalo de nuevo.";
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "fecha no disponible" : date.toLocaleString();
}

function formatMb(value: number): string {
  return value >= 1024 ? `${(value / 1024).toFixed(1)} GB` : `${Math.round(value)} MB`;
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 },
  backText: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  heading: { gap: 5 },
  title: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 22 },
  subtitle: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14, lineHeight: 19 },
  summary: { flexDirection: "row", alignItems: "center", gap: 10, padding: 13 },
  summaryIcon: { width: 43, height: 43, alignItems: "center", justifyContent: "center", backgroundColor: "#2A1017" },
  summaryTitle: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 16 },
  summaryText: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12 },
  refresh: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  nodeHeader: { flexDirection: "row", alignItems: "center", gap: 9 },
  nodeIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", backgroundColor: "#12231A" },
  nodeName: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 17 },
  nodeSub: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13 },
  metrics: { gap: 12, marginTop: 5 },
  usage: { gap: 6 },
  usageHead: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  usageLabel: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 8 },
  usageValue: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 9, flexShrink: 1, textAlign: "right" },
  track: { height: 6, backgroundColor: "#2A1017" },
  fill: { height: 6, backgroundColor: Miku.red },
  caption: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12 },
  body: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14, lineHeight: 19 },
  emptyCard: { alignItems: "flex-start" },
  emptyTitle: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 18 },
  demoCard: { borderColor: "#564220" },
  safety: { flexDirection: "row", alignItems: "flex-start", gap: 9, borderColor: "#564220" },
  safetyTitle: { color: Miku.amber, fontFamily: Miku.rajdhaniBold, fontSize: 16 },
  safetyText: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13, lineHeight: 18 },
  setup: { borderColor: "#564220" },
  setupTitle: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 18 },
  inputLabel: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  input: { minHeight: 48, paddingHorizontal: 12, color: Miku.text, backgroundColor: "#090609", borderWidth: 1, borderColor: Miku.line, fontFamily: Miku.rajdhani, fontSize: 16 },
  tokenCard: { borderColor: Miku.green },
  token: { padding: 12, color: Miku.green, backgroundColor: "#07100A", borderWidth: 1, borderColor: "#37513D", fontFamily: "monospace", fontSize: 14, letterSpacing: 0.2 },
  confirmBox: { padding: 10, gap: 8, borderWidth: 1, borderColor: "#564220", backgroundColor: "#20160C" },
  confirmText: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 14, lineHeight: 18 },
  confirmActions: { flexDirection: "row", gap: 8 },
  error: { color: Miku.redSoft, fontFamily: Miku.rajdhaniBold, fontSize: 14 },
  notice: { color: Miku.green, fontFamily: Miku.rajdhani, fontSize: 14 },
});
