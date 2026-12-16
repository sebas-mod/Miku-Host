import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";

export const Miku = {
  bg: "#0A0507",
  card: "#1A0B0F",
  red: "#E11D48",
  redBright: "#FF3B4E",
  redSoft: "#FF6B7A",
  text: "#D1FAE5",
  green: "#B9F6CA",
  muted: "#86B79A",
  line: "#3A1018",
  amber: "#F4B860",
  blue: "#7DD3FC",
  orbitron: "Orbitron_700Bold",
  orbitronMedium: "Orbitron_500Medium",
  rajdhani: "Rajdhani_500Medium",
  rajdhaniBold: "Rajdhani_700Bold",
};

type ScreenProps = {
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  scroll?: boolean;
};

export function MikuScreen({ children, contentStyle, scroll = true }: ScreenProps) {
  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <StatusBar style="light" />
      {scroll ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, contentStyle]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, contentStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function BrandMark({ size = 38 }: { size?: number }) {
  return (
    <View style={[styles.brandMark, { width: size, height: size }]}>
      <Text style={[styles.brandMarkText, { fontSize: size * 0.42 }]}>MH</Text>
      <View style={styles.brandSlash} />
    </View>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <Text style={styles.eyebrow}>{children}</Text>;
}

export function ScreenTitle({ title, subtitle, eyebrow }: { title: string; subtitle?: string; eyebrow?: string }) {
  return (
    <View style={styles.titleBlock}>
      {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
      <Text style={styles.screenTitle}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

export function SectionHeading({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action ? <Pressable onPress={onAction} hitSlop={8}><Text style={styles.actionText}>{action}</Text></Pressable> : null}
    </View>
  );
}

export function MikuCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.card, style]}>
      <View pointerEvents="none" style={styles.cardCut} />
      {children}
    </View>
  );
}

export function MikuButton({
  label,
  onPress,
  icon,
  tone = "primary",
  disabled = false,
  compact = false,
}: {
  label: string;
  onPress?: () => void;
  icon?: React.ComponentProps<typeof MaterialCommunityIcons>["name"];
  tone?: "primary" | "outline" | "quiet";
  disabled?: boolean;
  compact?: boolean;
}) {
  const buttonStyle = tone === "primary" ? styles.buttonPrimary : tone === "outline" ? styles.buttonOutline : styles.buttonQuiet;
  const labelStyle = tone === "primary" ? styles.buttonPrimaryText : styles.buttonSecondaryText;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, compact && styles.buttonCompact, buttonStyle, disabled && styles.buttonDisabled, pressed && !disabled && styles.pressed]}
    >
      {icon ? <MaterialCommunityIcons name={icon} size={18} color={tone === "primary" ? Miku.bg : Miku.green} /> : null}
      <Text style={labelStyle}>{label}</Text>
      <View pointerEvents="none" style={styles.buttonCut} />
    </Pressable>
  );
}

export function StatusBadge({ label, tone = "success" }: { label: string; tone?: "success" | "warning" | "muted" | "credit" }) {
  const color = tone === "success" ? Miku.green : tone === "warning" ? Miku.amber : tone === "credit" ? Miku.redSoft : Miku.muted;
  return (
    <View style={[styles.badge, { borderColor: `${color}55`, backgroundColor: `${color}14` }]}>
      <View style={[styles.badgeDot, { backgroundColor: color }]} />
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

export function Divider() {
  return <View style={styles.divider} />;
}

export function InlineIcon({ name, color = Miku.muted, size = 20 }: { name: React.ComponentProps<typeof MaterialCommunityIcons>["name"]; color?: string; size?: number }) {
  return <MaterialCommunityIcons name={name} color={color} size={size} />;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Miku.bg },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 30, gap: 20 },
  brandMark: { alignItems: "center", justifyContent: "center", backgroundColor: Miku.red, overflow: "hidden" },
  brandMarkText: { color: Miku.bg, fontFamily: Miku.orbitron, letterSpacing: -2 },
  brandSlash: { position: "absolute", right: -1, top: 0, width: 6, height: "100%", backgroundColor: Miku.redBright, transform: [{ skewX: "-16deg" }] },
  eyebrow: { color: Miku.redSoft, fontSize: 11, letterSpacing: 2, fontFamily: Miku.orbitronMedium },
  titleBlock: { gap: 6 },
  screenTitle: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 24, letterSpacing: 0.5 },
  subtitle: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 17, lineHeight: 22 },
  sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 2 },
  sectionTitle: { color: Miku.green, fontFamily: Miku.orbitronMedium, fontSize: 13, letterSpacing: 0.7 },
  actionText: { color: Miku.redSoft, fontFamily: Miku.rajdhaniBold, fontSize: 16 },
  card: { position: "relative", overflow: "hidden", backgroundColor: Miku.card, borderWidth: 1, borderColor: Miku.line, padding: 16, gap: 12 },
  cardCut: { position: "absolute", top: -8, right: -8, width: 16, height: 16, backgroundColor: Miku.bg, transform: [{ rotate: "45deg" }] },
  button: { position: "relative", overflow: "hidden", minHeight: 46, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9 },
  buttonCut: { position: "absolute", top: -7, right: -7, width: 14, height: 14, backgroundColor: Miku.bg, transform: [{ rotate: "45deg" }] },
  buttonCompact: { minHeight: 44, paddingHorizontal: 13 },
  buttonPrimary: { backgroundColor: Miku.red },
  buttonOutline: { backgroundColor: "transparent", borderWidth: 1, borderColor: Miku.green },
  buttonQuiet: { backgroundColor: "#260C14", borderWidth: 1, borderColor: Miku.line },
  buttonPrimaryText: { color: Miku.bg, fontFamily: Miku.orbitronMedium, fontSize: 11, letterSpacing: 0.7 },
  buttonSecondaryText: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 16, letterSpacing: 0.3 },
  buttonDisabled: { opacity: 0.45 },
  pressed: { opacity: 0.74, transform: [{ scale: 0.985 }] },
  badge: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 5 },
  badgeDot: { width: 6, height: 6, borderRadius: 5 },
  badgeText: { fontFamily: Miku.orbitronMedium, fontSize: 9, letterSpacing: 0.6 },
  divider: { height: 1, backgroundColor: Miku.line, width: "100%" },
});
