import { useState } from "react";
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Divider, Eyebrow, Miku, MikuButton, MikuCard, MikuScreen, StatusBadge } from "@/components/miku/ui";

export default function StartupScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [repo, setRepo] = useState(id === "github" ? "" : "https://github.com/usuario/mi-bot");
  const [branch, setBranch] = useState("main");
  const [install, setInstall] = useState("npm install");
  const [start, setStart] = useState("npm start");
  const [nodeVersion, setNodeVersion] = useState("22 LTS");
  const [entry, setEntry] = useState("index.js");
  const [tokenVisible, setTokenVisible] = useState(false);
  const [token, setToken] = useState("");
  const [updateGit, setUpdateGit] = useState(false);
  const [restartOnCrash, setRestartOnCrash] = useState(true);
  const [secretVariable, setSecretVariable] = useState(true);
  const [notice, setNotice] = useState("");
  const [envs, setEnvs] = useState([{ key: "BOT_PREFIX", value: "!", secret: false }]);
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");
  const botName = (id ?? "Tu bot").replaceAll("-", " ");

  return (
    <MikuScreen>
      <View style={styles.top}><Pressable style={styles.back} onPress={() => router.back()}><MaterialCommunityIcons name="arrow-left" size={20} color={Miku.green} /><Text style={styles.backText}>Volver</Text></Pressable><View style={styles.brand}><BrandMark size={32} /><Eyebrow>STARTUP</Eyebrow></View><StatusBadge label="DEMO" tone="warning" /></View>
      <View style={styles.titleRow}><View style={{ flex: 1 }}><Text style={styles.title}>Configuración de inicio</Text><Text style={styles.subtitle}>{botName}</Text></View><MaterialCommunityIcons name="tune-variant" size={25} color={Miku.redSoft} /></View>
      <MikuCard style={styles.notice}><MaterialCommunityIcons name="information-outline" size={19} color={Miku.amber} /><Text style={styles.noticeText}>Los valores solo viven en esta pantalla. No se guardan ni se ejecutan comandos.</Text></MikuCard>
      <MikuCard>
        <Section icon="source-repository" title="Origen del código" />
        <Field label="URL DEL REPOSITORIO GITHUB" value={repo} onChangeText={setRepo} placeholder="https://github.com/usuario/repo" autoCapitalize="none" />
        <View style={styles.rowFields}><View style={{ flex: 1 }}><Field label="RAMA" value={branch} onChangeText={setBranch} /></View><View style={{ flex: 1 }}><Field label="VERSIÓN NODE.JS" value={nodeVersion} onChangeText={setNodeVersion} /></View></View>
        <Field label="TOKEN PERSONAL · OPCIONAL" value={token} onChangeText={setToken} placeholder="ghp_••••••••" secureTextEntry={!tokenVisible} autoCapitalize="none" rightIcon={tokenVisible ? "eye-off-outline" : "eye-outline"} onRight={() => setTokenVisible((value) => !value)} />
      </MikuCard>
      <MikuCard>
        <Section icon="console-line" title="Comandos de inicio" />
        <Field label="COMANDO DE INSTALACIÓN" value={install} onChangeText={setInstall} />
        <Field label="COMANDO DE ARRANQUE" value={start} onChangeText={setStart} />
        <Field label="ARCHIVO PRINCIPAL" value={entry} onChangeText={setEntry} />
        <Toggle label="Actualizar con git pull al iniciar" detail="Obtiene los últimos cambios de la rama" value={updateGit} onValueChange={setUpdateGit} />
      </MikuCard>
      <MikuCard>
        <Section icon="key-chain-variant" title="Variables de entorno" />
        {envs.map((env, index) => <View key={`${env.key}-${index}`}><View style={styles.envRow}><TextInput style={styles.envKeyInput} value={env.key} onChangeText={(value) => setEnvs((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, key: value } : item))} autoCapitalize="characters" accessibilityLabel="Clave de variable de entorno" /><Text style={styles.secretLabel}>BORRADOR</Text><Pressable style={styles.deleteVariable} onPress={() => setEnvs((items) => items.filter((_, itemIndex) => itemIndex !== index))} accessibilityRole="button" accessibilityLabel={`Eliminar variable ${env.key}`}><MaterialCommunityIcons name="delete-outline" size={18} color={Miku.muted} /></Pressable></View><TextInput style={styles.envValueInput} value={env.value} onChangeText={(value) => setEnvs((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, value } : item))} secureTextEntry={env.secret} accessibilityLabel={`Valor de ${env.key}`} /><Divider /></View>)}
        <Field label="NUEVA VARIABLE · CLAVE" value={newKey} onChangeText={setNewKey} placeholder="API_TOKEN" autoCapitalize="characters" />
        <Field label="VALOR · SOLO BORRADOR LOCAL" value={newValue} onChangeText={setNewValue} placeholder="Valor de ejemplo" secureTextEntry={secretVariable} rightIcon={secretVariable ? "eye-off-outline" : "eye-outline"} onRight={() => setSecretVariable((value) => !value)} />
        <MikuButton label="Agregar al borrador · demo" icon="plus" tone="outline" onPress={() => {
          const key = newKey.trim();
          if (!key) { setNotice("Escribe una clave para la variable."); return; }
          if (envs.some((env) => env.key.toLowerCase() === key.toLowerCase())) { setNotice("Esa clave ya existe en el borrador."); return; }
          setEnvs((items) => [...items, { key, value: newValue, secret: secretVariable }]);
          setNewKey(""); setNewValue(""); setNotice("Variable añadida solo al borrador de esta pantalla; no se guarda ni se ejecuta.");
        }} />
      </MikuCard>
      <MikuCard>
        <Section icon="memory" title="Recursos y recuperación" />
        <Toggle label="Reiniciar si el bot se cae" detail="Intenta recuperarlo tras un error" value={restartOnCrash} onValueChange={setRestartOnCrash} />
        <Divider />
        <View style={styles.resourceRow}><View style={{ flex: 1 }}><Text style={styles.label}>LÍMITE DE RAM</Text><Text style={styles.helper}>Control no disponible hasta contar con un runtime aislado.</Text></View><Text style={styles.ramText}>NO DISPONIBLE · DEMO</Text></View>
      </MikuCard>
      {notice ? <Text style={styles.noticeLine}>{notice}</Text> : null}
      <MikuButton label="Guardar configuración" icon="content-save-outline" onPress={() => setNotice("Configuración de muestra: no se guardó en el dispositivo ni en el backend.")} />
      <View style={styles.actionRow}><View style={{ flex: 1 }}><MikuButton label="Instalar / Actualizar" icon="download-outline" tone="outline" compact onPress={() => setNotice("La ejecución está bloqueada hasta instalar y aislar el runtime de bots.")} /></View><View style={{ flex: 1 }}><MikuButton label="Vincular" icon="link-variant" tone="quiet" compact onPress={() => router.push(`/bots/${id}/pair` as never)} /></View></View>
      <Text style={styles.footer}>Advertencia pendiente de aprobación explícita antes de desplegar cualquier repositorio nuevo.</Text>
    </MikuScreen>
  );
}

function Section({ icon, title }: { icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"]; title: string }) { return <View style={styles.section}><MaterialCommunityIcons name={icon} size={19} color={Miku.redSoft} /><Text style={styles.sectionTitle}>{title}</Text></View>; }
function Field({ label, value, onChangeText, placeholder, secureTextEntry, rightIcon, onRight, autoCapitalize }: { label: string; value: string; onChangeText: (value: string) => void; placeholder?: string; secureTextEntry?: boolean; rightIcon?: React.ComponentProps<typeof MaterialCommunityIcons>["name"]; onRight?: () => void; autoCapitalize?: "none" | "sentences" | "words" | "characters" }) { return <View style={styles.field}><Text style={styles.label}>{label}</Text><View style={styles.inputWrap}><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#668A74" secureTextEntry={secureTextEntry} autoCapitalize={autoCapitalize ?? "none"} style={styles.input} accessibilityLabel={label} />{rightIcon ? <Pressable onPress={onRight} style={styles.inputAction}><MaterialCommunityIcons name={rightIcon} size={19} color={Miku.muted} /></Pressable> : null}</View></View>; }
function Toggle({ label, detail, value, onValueChange }: { label: string; detail: string; value: boolean; onValueChange: (value: boolean) => void }) { return <View style={styles.toggle}><View style={{ flex: 1 }}><Text style={styles.toggleLabel}>{label}</Text><Text style={styles.helper}>{detail}</Text></View><Switch value={value} onValueChange={onValueChange} trackColor={{ false: Miku.line, true: "#486B51" }} thumbColor={value ? Miku.green : Miku.muted} accessibilityLabel={label} /></View>; }

const styles = StyleSheet.create({
  top: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 5, width: 70 },
  backText: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 15 },
  brand: { flexDirection: "row", alignItems: "center", gap: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 19 },
  subtitle: { color: Miku.muted, fontFamily: Miku.rajdhaniBold, fontSize: 15, textTransform: "capitalize", marginTop: 4 },
  notice: { flexDirection: "row", alignItems: "center", gap: 9, borderColor: "#564220", padding: 12 },
  noticeText: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 14, flex: 1 },
  section: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 12 },
  field: { gap: 5 },
  label: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 8, letterSpacing: 0.5 },
  inputWrap: { minHeight: 45, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: Miku.line, backgroundColor: "#11070A", paddingLeft: 10 },
  input: { minHeight: 43, flex: 1, color: Miku.text, fontFamily: Miku.rajdhani, fontSize: 15, outlineStyle: "none" as never },
  inputAction: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  rowFields: { flexDirection: "row", gap: 9 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52 },
  toggleLabel: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 15 },
  helper: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12 },
  envRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  envKeyInput: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 9, flex: 1, minHeight: 44 },
  envValueInput: { minHeight: 44, borderWidth: 1, borderColor: Miku.line, backgroundColor: "#11070A", color: Miku.text, fontFamily: Miku.rajdhani, fontSize: 14, paddingHorizontal: 10 },
  deleteVariable: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  secretLabel: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 7 },
  resourceRow: { flexDirection: "row", alignItems: "center" },
  ramText: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 8, textAlign: "right" },
  noticeLine: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 14, textAlign: "center" },
  actionRow: { flexDirection: "row", gap: 8 },
  footer: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13, textAlign: "center", lineHeight: 18 },
});
