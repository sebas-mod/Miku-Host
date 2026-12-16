import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Platform, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { HapticTab } from "@/components/haptic-tab";
import { Miku } from "@/components/miku/ui";

function TabIcon({ name, focused }: { name: React.ComponentProps<typeof MaterialCommunityIcons>["name"]; focused: boolean }) {
  return (
    <View style={{ alignItems: "center", justifyContent: "center", minWidth: 30 }}>
      <View style={{ height: 2, width: 32, backgroundColor: focused ? Miku.red : "transparent", marginBottom: 4 }} />
      <MaterialCommunityIcons name={name} size={19} color={focused ? Miku.redSoft : Miku.muted} />
    </View>
  );
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const bottomPadding = Platform.OS === "web" ? 8 : Math.max(insets.bottom, 8);
  const tabBarHeight = 61 + bottomPadding;
  const tabs = [
    { name: "index", title: "Panel", icon: "view-dashboard-outline" as const },
    { name: "host", title: "Host", icon: "server-outline" as const },
    { name: "wallet", title: "Wallet", icon: "wallet-outline" as const },
    { name: "guides", title: "Guías", icon: "book-open-page-variant-outline" as const },
    { name: "alerts", title: "Alertas", icon: "bell-outline" as const },
    { name: "profile", title: "Perfil", icon: "account-circle-outline" as const },
  ];

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarButton: HapticTab,
        tabBarActiveTintColor: Miku.redSoft,
        tabBarInactiveTintColor: Miku.muted,
        tabBarStyle: {
          height: tabBarHeight,
          paddingTop: 0,
          paddingBottom: bottomPadding,
          backgroundColor: "#12080C",
          borderTopColor: Miku.line,
          borderTopWidth: 1,
        },
        tabBarItemStyle: { minHeight: 56, paddingTop: 3 },
        tabBarLabel: ({ focused, children }) => (
          <Text style={{ color: focused ? Miku.green : Miku.muted, fontFamily: Miku.rajdhaniBold, fontSize: 11, marginTop: 0 }} numberOfLines={1}>
            {children}
          </Text>
        ),
      }}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ focused }) => <TabIcon name={tab.icon} focused={focused} />,
          }}
        />
      ))}
    </Tabs>
  );
}
