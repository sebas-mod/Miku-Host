export type BotStatus = "ONLINE" | "PAUSED" | "LINKING";

export type DemoBot = {
  id: string;
  name: string;
  description: string;
  status: BotStatus;
  mode: "LOCAL" | "VPS";
  messagesToday: number;
  uptime: string;
  ram: string;
  rateMk: number;
  icon: string;
};

export type DemoTransaction = {
  id: string;
  title: string;
  detail: string;
  amount: number;
  date: string;
  kind: "REWARD" | "GRANT" | "BOT_RENT" | "REFUND";
};

export const demoBots: DemoBot[] = [
  {
    id: "miku-main",
    name: "Miku Main",
    description: "Asistente personal · local",
    status: "ONLINE",
    mode: "LOCAL",
    messagesToday: 184,
    uptime: "2 d 14 h",
    ram: "128 MB",
    rateMk: 0,
    icon: "robot-happy-outline",
  },
  {
    id: "ventas",
    name: "Ventas Express",
    description: "Catálogo y pedidos",
    status: "ONLINE",
    mode: "LOCAL",
    messagesToday: 96,
    uptime: "8 h 32 m",
    ram: "96 MB",
    rateMk: 12,
    icon: "cart-outline",
  },
  {
    id: "soporte",
    name: "Soporte 24/7",
    description: "Atención al cliente",
    status: "PAUSED",
    mode: "LOCAL",
    messagesToday: 0,
    uptime: "—",
    ram: "—",
    rateMk: 8,
    icon: "headset",
  },
];

export const demoTransactions: DemoTransaction[] = [
  { id: "tx-01", title: "Recompensa diaria", detail: "Bono de actividad", amount: 25, date: "Hoy · 09:12", kind: "REWARD" },
  { id: "tx-02", title: "Ventas Express", detail: "Costo de alojamiento · 1 día", amount: -12, date: "Hoy · 08:00", kind: "BOT_RENT" },
  { id: "tx-03", title: "Créditos recibidos", detail: "Concesión del OWNER", amount: 100, date: "Ayer · 18:41", kind: "GRANT" },
  { id: "tx-04", title: "Soporte 24/7", detail: "Reembolso por pausa", amount: 8, date: "Ayer · 15:20", kind: "REFUND" },
  { id: "tx-05", title: "Miku Main", detail: "Costo de alojamiento · 1 día", amount: 0, date: "15 dic · 08:00", kind: "BOT_RENT" },
];

export const demoAlerts = [
  { id: "al-1", title: "Miku Main está en línea", detail: "Sesión local activa · hace 4 min", icon: "check-circle-outline", tone: "success" as const },
  { id: "al-2", title: "Créditos recibidos", detail: "+100 MK · ayer a las 18:41", icon: "wallet-plus-outline", tone: "credit" as const },
  { id: "al-3", title: "Soporte 24/7 pausado", detail: "Toca para revisar el bot · ayer", icon: "pause-circle-outline", tone: "warning" as const },
];

export const demoGuides = [
  { id: "pair", number: "01", title: "Vincular WhatsApp", detail: "Conecta tu cuenta con código o QR.", time: "3 min", icon: "link-variant" },
  { id: "battery", number: "02", title: "Mantener el host activo", detail: "Permite la actividad en segundo plano.", time: "2 min", icon: "battery-charging-outline" },
  { id: "github", number: "03", title: "Configurar desde GitHub", detail: "Repositorio, rama y comando de inicio.", time: "5 min", icon: "github" },
  { id: "custom", number: "04", title: "Subir un bot propio", detail: "Prepara un proyecto Node.js compatible.", time: "4 min", icon: "folder-zip-outline" },
];

export const demoBalanceMk = 2_450;
export const demoDailyRewardMk = 25;
