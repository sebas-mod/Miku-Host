import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Divider, Eyebrow, Miku, MikuButton, MikuCard, MikuScreen, ScreenTitle, SectionHeading } from "@/components/miku/ui";
import { demoBalanceMk, demoDailyRewardMk, demoTransactions, type DemoTransaction } from "@/constants/miku-demo";
import { MikuApiError, mikuApi, type MikuTransaction } from "@/lib/miku-api/client";

type WalletRow = { id: string; title: string; detail: string; date: string; amount: number };

export default function WalletScreen() {
  const [claimed, setClaimed] = useState(false);
  const [claimedAmount, setClaimedAmount] = useState<number | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [transactions, setTransactions] = useState<WalletRow[]>([]);
  const [live, setLive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const user = await mikuApi.restoreSession();
        if (!user) { if (active) { setLive(false); setLoading(false); } return; }
        const [nextBalance, nextTransactions] = await Promise.all([mikuApi.getBalance(), mikuApi.listTransactions(20, 0)]);
        if (!active) return;
        setLive(true);
        setBalance(nextBalance);
        setTransactions(nextTransactions.map(toWalletRow));
      } catch (error) {
        if (active) setMessage(error instanceof MikuApiError ? error.message : "No se pudo cargar la Wallet real.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  const claimReward = async () => {
    if (!live) { setClaimed(true); setMessage("Recompensa de demostración reclamada solo en esta pantalla; el saldo ficticio no cambia."); return; }
    setBusy(true);
    setMessage("");
    try {
      const result = await mikuApi.claimDailyReward() as { amountMk: number; balanceMk: number };
      setClaimed(true);
      setClaimedAmount(Number(result.amountMk));
      setBalance(Number(result.balanceMk));
      setTransactions((await mikuApi.listTransactions(20, 0)).map(toWalletRow));
      setMessage(`Recompensa real acreditada: +${result.amountMk} MK.`);
    } catch (error) {
      if (error instanceof MikuApiError && error.code === "REWARD_ALREADY_CLAIMED") setClaimed(true);
      setMessage(error instanceof MikuApiError ? error.message : "No se pudo reclamar la recompensa.");
    } finally {
      setBusy(false);
    }
  };

  const visibleBalance = live ? balance : loading ? null : demoBalanceMk;
  const visibleTransactions = live ? transactions : demoTransactions;
  return (
    <MikuScreen>
      <View style={styles.top}><View style={styles.topMark}><MaterialCommunityIcons name="wallet-outline" size={23} color={Miku.redSoft} /></View><Eyebrow>MIKU / WALLET</Eyebrow><View style={styles.topLine} /></View>
      <ScreenTitle title="Tu saldo MK" subtitle="Moneda interna de la plataforma. Sin pagos ni valor de retiro." />
      <MikuCard style={styles.balanceCard}><Text style={styles.balanceLabel}>{loading ? "CARGANDO CUENTA" : live ? "SALDO VERIFICADO · API MIKU" : "SALDO DISPONIBLE · DEMO"}</Text><View style={styles.balanceRow}><Text style={styles.balance}>{visibleBalance === null ? "—" : visibleBalance.toLocaleString("es-ES")}</Text><Text style={styles.mk}>MK</Text></View><Divider /><View style={styles.balanceFoot}><Text style={styles.footText}>{live ? "Recompensa reclamada hoy" : "Recompensa · DEMO"}</Text><Text style={styles.footValue}>+{claimedAmount ?? (claimed && !live ? demoDailyRewardMk : 0)} MK</Text></View></MikuCard>

      <MikuCard style={styles.rewardCard}><View style={styles.rewardRow}><View style={styles.rewardIcon}><MaterialCommunityIcons name="gift-open-outline" size={23} color={Miku.redSoft} /></View><View style={{ flex: 1 }}><Eyebrow>RECOMPENSA DIARIA</Eyebrow><Text style={styles.rewardTitle}>{live ? (claimedAmount === null ? "Según el servidor" : `+${claimedAmount} MK`) : `+${demoDailyRewardMk} MK`}</Text><Text style={styles.rewardSub}>{live ? "El backend decide el importe y evita reclamos duplicados." : "Bono visual de demostración; no modifica saldo."}</Text></View></View><MikuButton label={busy ? "Procesando…" : claimed ? "Ya reclamada" : live ? "Reclamar recompensa" : "Reclamar recompensa · DEMO"} disabled={loading || busy || claimed} icon={claimed ? "check" : "lightning-bolt"} onPress={() => void claimReward()} /><Text style={styles.note}>{live ? "La operación se valida y contabiliza en el ledger del servidor." : "Los datos mostrados son ficticios y solo existen en esta pantalla."}</Text></MikuCard>
      {message ? <Text style={styles.message} accessibilityRole="alert">{message}</Text> : null}

      <SectionHeading title="Movimientos" action={live ? "API" : "DEMO"} />
      <MikuCard style={styles.history}>
        {visibleTransactions.length ? visibleTransactions.map((item, index) => <View key={item.id}>{index > 0 ? <Divider /> : null}<TransactionRow transaction={item} /></View>) : <Text style={styles.empty}>Aún no hay movimientos.</Text>}
      </MikuCard>
      <View style={styles.ledgerNote}><MaterialCommunityIcons name="shield-check-outline" size={17} color={Miku.green} /><Text style={styles.ledgerText}>{live ? "Este historial proviene del backend y refleja el ledger inmutable." : "El backend real mantiene un ledger inmutable; esta vista muestra datos ficticios."}</Text></View>
    </MikuScreen>
  );
}

function toWalletRow(transaction: MikuTransaction): WalletRow {
  const titles: Record<string, string> = { ADMIN_GRANT: "Créditos recibidos", DAILY_REWARD: "Recompensa diaria", REFERRAL_BONUS: "Bono por referido", BOT_RENT: "Uso de bot", ADJUSTMENT: "Ajuste de saldo", REFUND: "Reembolso" };
  return {
    id: transaction.transactionId,
    title: titles[transaction.kind] ?? transaction.kind,
    detail: transaction.reason || transaction.actorUsername || "Movimiento registrado por el backend",
    date: new Date(transaction.createdAt).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" }),
    amount: Number(transaction.amountMk ?? 0),
  };
}

function TransactionRow({ transaction }: { transaction: WalletRow | DemoTransaction }) {
  const positive = transaction.amount > 0;
  const icon = positive ? "arrow-bottom-left" : "arrow-top-right";
  return (
    <View style={styles.txRow}>
      <View style={[styles.txIcon, positive && styles.txIconPositive]}><MaterialCommunityIcons name={icon} size={19} color={positive ? Miku.green : Miku.redSoft} /></View>
      <View style={styles.txInfo}><Text style={styles.txTitle}>{transaction.title}</Text><Text style={styles.txDetail}>{transaction.detail}</Text><Text style={styles.txDate}>{transaction.date}</Text></View>
      <Text style={[styles.txAmount, positive && styles.txPositive]}>{positive ? "+" : ""}{transaction.amount} MK</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 10 },
  topMark: { width: 42, height: 42, alignItems: "center", justifyContent: "center", backgroundColor: Miku.card, borderWidth: 1, borderColor: Miku.line },
  topLine: { height: 1, flex: 1, backgroundColor: Miku.line },
  balanceCard: { padding: 20, borderColor: "#57202A", gap: 14 },
  balanceLabel: { color: Miku.muted, fontFamily: Miku.orbitronMedium, fontSize: 9, letterSpacing: 1 },
  balanceRow: { flexDirection: "row", alignItems: "baseline", gap: 10 },
  balance: { color: Miku.green, fontFamily: Miku.orbitron, fontSize: 38 },
  mk: { color: Miku.redSoft, fontFamily: Miku.orbitron, fontSize: 18 },
  balanceFoot: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  footText: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 15 },
  footValue: { color: Miku.green, fontFamily: Miku.rajdhaniBold, fontSize: 16 },
  rewardCard: { borderColor: "#54202A" },
  rewardRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  rewardIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: "#2A1017" },
  rewardTitle: { color: Miku.text, fontFamily: Miku.orbitron, fontSize: 16, marginTop: 4 },
  rewardSub: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14, lineHeight: 18 },
  note: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 12, textAlign: "center" },
  history: { paddingVertical: 2, gap: 0 },
  txRow: { minHeight: 80, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  txIcon: { width: 38, height: 38, alignItems: "center", justifyContent: "center", backgroundColor: "#2A1017" },
  txIconPositive: { backgroundColor: "#12231A" },
  txInfo: { flex: 1, gap: 1 },
  txTitle: { color: Miku.text, fontFamily: Miku.rajdhaniBold, fontSize: 16 },
  txDetail: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 13 },
  txDate: { color: "#668A74", fontFamily: Miku.rajdhani, fontSize: 12 },
  txAmount: { color: Miku.redSoft, fontFamily: Miku.orbitronMedium, fontSize: 10 },
  txPositive: { color: Miku.green },
  ledgerNote: { flexDirection: "row", alignItems: "flex-start", gap: 8, paddingHorizontal: 2 },
  ledgerText: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14, flex: 1, lineHeight: 18 },
  message: { color: Miku.amber, fontFamily: Miku.rajdhani, fontSize: 13, lineHeight: 18 },
  empty: { color: Miku.muted, fontFamily: Miku.rajdhani, fontSize: 14, paddingVertical: 16, textAlign: "center" },
});
