import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Miku, MikuButton, MikuCard, MikuScreen, StatusBadge } from "@/components/miku/ui";

const starterLogs = [
  { time: "10:38:21", level: "INFO", message: "Sesión iniciada en entorno de muestra" },
  { time: "10:38:19", level: "INFO", message: "Conexión local simulada" },
  { time: "10:38:16", level: "WARN", message: "Baileys no está instalado en este runtime" },
  { time: "10:38:14", level: "INFO", message: "Cargando configuración de ejemplo" },
  { time: "10:38:12", level: "INFO", message: "Proceso de bot no iniciado" },
];

export default function ConsoleScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [running, setRunning] = useState(false);
  const [command, setCommand] = useState("");
  const [sent, setSent] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const name = (id ?? "Bot").replaceAll("-", " ");
  const submitCommand = () => {
    const value = command.trim();
    if (!value) return;
    setSent((items) => [...items, value]);
    setCommand("");
    setNotice("Comando agregado a la muestra; no se ejecutó en el sistema.");
  };
  const doAction = (action: string) => {
    setNotice(`${action} simulado. No hay proceso de bot conectado.`);
    if (action === "Detener") setRunning(false);
    if (action === "Iniciar" || action === "Reiniciar") setRunning(true);
  };
  return (
    <MikuScreen contentStyle={styles.screen}>
      <View style={styles.header}><Pressable onPress={() => router.back()} style={styles.back}><MaterialCommunityIcons name="arrow-left" size={20} color={Miku.green} /></Pressable><BrandMark size={32} /><View style={styles.heading}><Text style={styles.title}>Consola</Text><Text style={styles.sub}>{name}</Text></View><StatusBadge label={running ? "DEMO ON" : "DEMO OFF"} tone={running ? "success" : "muted"} /></View>
      <MikuCard style={styles.demo}><MaterialCommunityIcons name="flask-outline" size={17} color={Miku.amber} /><Text style={styles.demoText}>Consola de muestra. No se conecta a Baileys ni ejecuta código.</Text></MikuCard>
      <View style={styles.terminal}><View style={styles.terminalBar}><View style={styles.terminalDots}><View style={styles.dotRed} /><View style={styles.dotYellow} /><View style={styles.dotGreen} /></View><Text style={styles.terminalLabel}>MIKU HOST / LOG STREAM</Text><MaterialCommunityIcons name="dots-horizontal" size={18} color={Miku.muted} /></View>
        <View style={styles.logs}>{starterLogs.map((line) => <View key={line.time} style={styles.logRow}><Text style={styles.time}>{line.time}</Text><Text style={[styles.level, line.level === "WARN" && styles.warn]}>{line.level}</Text><Text style={styles.logMessage}>{line.message}</Text></View>)}{sent.map((line, index) => <View key={`sent-${index}`} style={styles.logRow}><Text style={styles.time}>LOCAL</Text><Text style={styles.commandLevel}>CMD</Text><Text style={styles.logMessage}>&gt; {line}</Text></View>)}{running ? <View style={styles.logRow}><Text style={styles.time}>LOCAL</Text><Text style={styles.level}>INFO</Text><Text style={styles.logMessage}>Estado de demostración: en línea</Text></View> : null}</View>
        <View style={styles.commandRow}><Text style={styles.prompt}>$</Text><TextInput value={command} onChangeText={setCommand} placeholder="Escribe un comando" placeholderTextColor="#668A74" style={styles.commandInput} onSubmitEditing={submitCommand} accessibilityLabel="Comando local de demostración" /><Pressable onPress={submitCommand} style={styles.send}><MaterialCommunityIcons name="send" size={18} color={Miku.bg} /></Pressable></View>
      </View>
      <Text style={styles.onlineNote}>{notice || "El stream real estará disponible después de integrar el motor local."}</Text>
      <View style={styles.controls}><View style={{ flex: 1 }}><MikuButton label="Iniciar" icon="play" tone="outline" compact onPress={() => doAction("Iniciar")} /></View><View style={{ flex: 1 }}><MikuButton label="Detener" icon="stop" tone="quiet" compact onPress={() => doAction("Detener")} /></View><View style={{ flex: 1 }}><MikuButton label="Reiniciar" icon="restart" tone="quiet" compact onPress={() => doAction("Reiniciar")} /></View></View>
      <Pressable style={styles.startupLink} onPress={() => router.push(`/bots/${id}/startup` as never)}><MaterialCommunityIcons name="cog-outline" size={18} color={Miku.redSoft} /><Text style={styles.startupText}>Abrir configuración Startup</Text><MaterialCommunityIcons name="chevron-right" size={18} color={Miku.redSoft} /></Pressable>
    </MikuScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 9 },
  back: { minWidth: 40, minHeight: 44, justifyContent: "center" },
  heading: { flex: 1 },
  title: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 17 },
  sub: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13, textTransform: "capitalize" },
  demo: { flexDirection: "row", alignItems: "center", gap: 8, padding: 11, borderColor: "#564220" },
  demoText: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 13, flex: 1 },
  terminal: { flex: 1, minHeight: 360, backgroundColor: "#050506", borderWidth: 1, borderColor: Miku.line },
  terminalBar: { minHeight: 39, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 11, backgroundColor: "#14090D", borderBottomWidth: 1, borderColor: Miku.line },
  terminalDots: { flexDirection: "row", gap: 5 },
  dotRed: { width: 7, height: 7, borderRadius: 5, backgroundColor: Miku.red },
  dotYellow: { width: 7, height: 7, borderRadius: 5, backgroundColor: Miku.amber },
  dotGreen: { width: 7, height: 7, borderRadius: 5, backgroundColor: Miku.green },
  terminalLabel: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 8, letterSpacing: 0.5 },
  logs: { padding: 12, gap: 8, flex: 1 },
  logRow: { flexDirection: "row", gap: 7, alignItems: "flex-start" },
  time: { color: "#668A74", fontFamily: Miku.rajdhani, fontSize: 11 },
  level: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 8, minWidth: 29 },
  warn: { color: Miku.amber },
  commandLevel: { color: Miku.redSoft, fontFamily: Miku.orbitronMedium, fontSize: 8, minWidth: 29 },
  logMessage: { color: "#B9F6CA", fontFamily: "monospace", fontSize: 11, flex: 1 },
  commandRow: { minHeight: 49, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 11, borderTopWidth: 1, borderColor: Miku.line },
  prompt: { color: Miku.redSoft, fontFamily: "monospace", fontSize: 16 },
  commandInput: { flex: 1, minHeight: 44, color: Miku.green, fontFamily: "monospace", fontSize: 12, outlineStyle: "none" as never },
  send: { width: 38, height: 38, alignItems: "center", justifyContent: "center", backgroundColor: Miku.red },
  onlineNote: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13, textAlign: "center" },
  controls: { flexDirection: "row", gap: 7 },
  startupLink: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8 },
  startupText: { flex: 1, color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 15 },
});
