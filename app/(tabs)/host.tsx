import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Href, useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BrandMark, Eyebrow, Miku, MikuButton, MikuCard, MikuScreen, ScreenTitle, SectionHeading, StatusBadge } from "@/components/miku/ui";
import { demoBalanceMk, demoBots } from "@/constants/miku-demo";

const catalog = [
  { id: "ventas-express", name: "Ventas Express", description: "Catálogo, pedidos y respuestas rápidas", users: "2.4k", cost: 12, icon: "cart-outline" as const, tag: "POPULAR" },
  { id: "miku-main", name: "Miku Assistant", description: "Asistente para grupos y mensajes", users: "1.8k", cost: 0, icon: "robot-happy-outline" as const, tag: "GRATIS" },
  { id: "soporte-247", name: "Soporte 24/7", description: "Flujos de atención configurables", users: "960", cost: 8, icon: "headset" as const, tag: "NUEVO" },
];

export default function HostScreen() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [claimed, setClaimed] = useState(false);
  const filtered = useMemo(() => catalog.filter((bot) => `${bot.name} ${bot.description}`.toLowerCase().includes(query.toLowerCase())), [query]);

  return (
    <MikuScreen>
      <View style={styles.top}><View style={styles.brand}><BrandMark /><View><Text style={styles.brandName}>MIKU HOST</Text><Text style={styles.brandCaption}>HOSTING DE BOTS</Text></View></View><StatusBadge label="DEMO" tone="warning" /></View>
      <ScreenTitle eyebrow="TU TELÉFONO, TU HOST" title="Despliega tu bot" subtitle="Prueba la experiencia de alojamiento local. Aún no ejecuta bots reales." />
      <MikuCard style={styles.introCard}><View style={styles.introMark}><MaterialCommunityIcons name="cellphone-link" size={25} color={Miku.redSoft} /></View><View style={{ flex: 1, gap: 4 }}><Text style={styles.introTitle}>Sin VPS, desde tu celular</Text><Text style={styles.introText}>El modo local necesita que el teléfono permanezca encendido y con WhatsApp conectado.</Text></View></MikuCard>

      <View style={styles.searchWrap}><MaterialCommunityIcons name="magnify" size={20} color={Miku.muted} /><TextInput value={query} onChangeText={setQuery} placeholder="Buscar bots populares" placeholderTextColor="#668A74" style={styles.search} accessibilityLabel="Buscar bots populares" /></View>
      <SectionHeading title="Populares" action={`${filtered.length} BOTS`} />
      {filtered.map((bot) => (
        <MikuCard key={bot.id} style={styles.botCard}>
          <View style={styles.botTop}><View style={styles.botIcon}><MaterialCommunityIcons name={bot.icon} size={23} color={Miku.redSoft} /></View><View style={styles.botInfo}><Text style={styles.botName}>{bot.name}</Text><Text style={styles.botDescription}>{bot.description}</Text><View style={styles.botMeta}><Text style={styles.metaText}><MaterialCommunityIcons name="account-group-outline" size={13} color={Miku.muted} /> {bot.users} activos</Text><Text style={styles.metaText}>{bot.cost === 0 ? "Gratis" : `${bot.cost} MK / día`}</Text></View></View><Text style={styles.tag}>{bot.tag}</Text></View>
          <View style={styles.botActions}><MikuButton label="Instalar" icon="download-outline" compact onPress={() => router.push(`/bots/${bot.id}/pair` as Href)} /><Pressable style={styles.moreButton} onPress={() => router.push(`/bots/${bot.id}/startup` as Href)}><Text style={styles.moreText}>CONFIGURAR</Text><MaterialCommunityIcons name="chevron-right" size={17} color={Miku.redSoft} /></Pressable></View>
        </MikuCard>
      ))}

      <MikuCard style={styles.githubCard}><View style={styles.githubHead}><MaterialCommunityIcons name="github" size={23} color={Miku.green} /><View style={{ flex: 1 }}><Text style={styles.githubTitle}>Tu código, tu bot</Text><Text style={styles.githubSubtitle}>Configura el repositorio y los comandos de inicio.</Text></View></View><MikuButton label="Desplegar desde GitHub" icon="source-repository" tone="outline" onPress={() => router.push("/bots/github/startup" as Href)} /></MikuCard>

      <MikuCard style={styles.rewardCard}><View style={styles.rewardHeader}><View><Eyebrow>RECOMPENSA DIARIA</Eyebrow><Text style={styles.rewardTitle}>Un impulso para tu host</Text><Text style={styles.rewardSub}>Saldo de muestra: {demoBalanceMk} MK</Text></View><View style={styles.rewardIcon}><MaterialCommunityIcons name="gift-outline" size={26} color={Miku.redSoft} /></View></View><MikuButton label={claimed ? "Recompensa reclamada" : "Reclamar +25 MK"} icon={claimed ? "check" : "lightning-bolt"} disabled={claimed} onPress={() => setClaimed(true)} /><Text style={styles.disclaimer}>{claimed ? "Solo cambió el estado visual de esta demostración." : "La recompensa no modifica el saldo real."}</Text></MikuCard>
      <Text style={styles.footerNote}>Bots instalados de ejemplo: {demoBots.length}. El despliegue real requiere el motor local.</Text>
    </MikuScreen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  brandName: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 14, letterSpacing: 0.7 },
  brandCaption: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12, letterSpacing: 1.2 },
  introCard: { flexDirection: "row", alignItems: "flex-start", padding: 14 },
  introMark: { width: 40, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: "#2A1017", borderWidth: 1, borderColor: Miku.line },
  introTitle: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 18 },
  introText: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14, lineHeight: 18 },
  searchWrap: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: Miku.card, borderWidth: 1, borderColor: Miku.line, paddingHorizontal: 13 },
  search: { flex: 1, color: Miku.text, fontFamily: Miku.rajdhani, fontSize: 16, outlineStyle: "none" as never },
  botCard: { padding: 14 },
  botTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  botIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: "#2A1017", borderWidth: 1, borderColor: Miku.line },
  botInfo: { flex: 1, gap: 3 },
  botName: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 19 },
  botDescription: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  botMeta: { flexDirection: "row", gap: 12, marginTop: 4, flexWrap: "wrap" },
  metaText: { color: Miku.green, fontFamily: Miku.rajdhani, fontSize: 13 },
  tag: { color: Miku.redSoft, fontFamily: Miku.orbitronMedium, fontSize: 8, letterSpacing: 0.6 },
  botActions: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 4 },
  moreButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8 },
  moreText: { color: Miku.redSoft, fontFamily: Miku.orbitronMedium, fontSize: 9 },
  githubCard: { borderColor: "#37513D" },
  githubHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  githubTitle: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 19 },
  githubSubtitle: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  rewardCard: { borderColor: "#54202A" },
  rewardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rewardTitle: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 19, marginTop: 5 },
  rewardSub: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14 },
  rewardIcon: { width: 48, height: 48, alignItems: "center", justifyContent: "center", backgroundColor: "#2A1017" },
  disclaimer: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12, textAlign: "center" },
  footerNote: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13, textAlign: "center" },
});
