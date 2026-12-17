import "@/global.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack, usePathname, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, Text, View, Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-reanimated";
import { useFonts as useOrbitron, Orbitron_500Medium, Orbitron_700Bold } from "@expo-google-fonts/orbitron";
import { useFonts as useRajdhani, Rajdhani_400Regular, Rajdhani_500Medium, Rajdhani_600SemiBold, Rajdhani_700Bold } from "@expo-google-fonts/rajdhani";
import "@/lib/_core/nativewind-pressable";
import { ThemeProvider } from "@/lib/theme-provider";
import {
  SafeAreaFrameContext,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  initialWindowMetrics,
} from "react-native-safe-area-context";
import type { EdgeInsets, Metrics, Rect } from "react-native-safe-area-context";

import { trpc, createTRPCClient } from "@/lib/trpc";
import { initManusRuntime, subscribeSafeAreaInsets } from "@/lib/_core/manus-runtime";
import { MikuApiError, mikuApi } from "@/lib/miku-api/client";
import { AppUpdateBanner } from "@/components/miku/AppUpdateBanner";
import { canAccessMikuRoute, isMikuOwnerRoute, isMikuPublicRoute, type MikuRouteAuthState } from "@/lib/miku-api/route-access";

const DEFAULT_WEB_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const DEFAULT_WEB_FRAME: Rect = { x: 0, y: 0, width: 0, height: 0 };
const BOOT_BACKGROUND = "#0A0507";

function RouteAccessGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>{children}</View>
      <RouteAccessCurtain key={pathname} pathname={pathname} />
    </View>
  );
}

function RouteAccessCurtain({ pathname }: { pathname: string }) {
  const router = useRouter();
  const [authState, setAuthState] = useState<MikuRouteAuthState>("unknown");
  const [validated, setValidated] = useState(isMikuPublicRoute(pathname));

  useEffect(() => {
    if (isMikuPublicRoute(pathname)) return;

    let active = true;
    void mikuApi.restoreSession().then((user) => {
      if (!active) return;
      if (!user) {
        setAuthState("guest");
        router.replace("/login" as Href);
        return;
      }
      setAuthState(user.role);
      if (isMikuOwnerRoute(pathname) && user.role !== "OWNER") {
        router.replace("/(tabs)" as Href);
        return;
      }
      setValidated(true);
    }).catch((error: unknown) => {
      if (!active) return;
      if (pathname === "/change-password" && error instanceof MikuApiError && error.code === "PASSWORD_CHANGE_REQUIRED") {
        setAuthState("password-change-required");
        setValidated(true);
        return;
      }
      setAuthState("guest");
      router.replace("/login" as Href);
    });

    return () => { active = false; };
  }, [pathname, router]);

  const allowed = isMikuPublicRoute(pathname)
    || (validated && canAccessMikuRoute(pathname, authState));

  if (allowed) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: BOOT_BACKGROUND, alignItems: "center", justifyContent: "center" }]} pointerEvents="auto" accessible accessibilityViewIsModal>
      <Text style={{ color: "#B9F6CA", fontSize: 16 }}>Verificando sesión…</Text>
    </View>
  );
}

export const unstable_settings = {
  anchor: "(tabs)",
};

export default function RootLayout() {
  const [orbitronReady, orbitronError] = useOrbitron({ Orbitron_500Medium, Orbitron_700Bold });
  const [rajdhaniReady, rajdhaniError] = useRajdhani({ Rajdhani_400Regular, Rajdhani_500Medium, Rajdhani_600SemiBold, Rajdhani_700Bold });
  const initialInsets = initialWindowMetrics?.insets ?? DEFAULT_WEB_INSETS;
  const initialFrame = initialWindowMetrics?.frame ?? DEFAULT_WEB_FRAME;

  const [insets, setInsets] = useState<EdgeInsets>(initialInsets);
  const [frame, setFrame] = useState<Rect>(initialFrame);

  useEffect(() => {
    initManusRuntime();
  }, []);

  const handleSafeAreaUpdate = useCallback((metrics: Metrics) => {
    setInsets(metrics.insets);
    setFrame(metrics.frame);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const unsubscribe = subscribeSafeAreaInsets(handleSafeAreaUpdate);
    return () => unsubscribe();
  }, [handleSafeAreaUpdate]);

  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } }),
  );
  const [trpcClient] = useState(() => createTRPCClient());

  const providerInitialMetrics = useMemo(() => {
    const metrics = initialWindowMetrics ?? { insets: initialInsets, frame: initialFrame };
    return {
      ...metrics,
      insets: { ...metrics.insets, top: Math.max(metrics.insets.top, 16), bottom: Math.max(metrics.insets.bottom, 12) },
    };
  }, [initialInsets, initialFrame]);

  if ((!orbitronReady && !orbitronError) || (!rajdhaniReady && !rajdhaniError)) {
    return <View style={{ flex: 1, backgroundColor: BOOT_BACKGROUND }} />;
  }

  const content = (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: BOOT_BACKGROUND }}>
      <trpc.Provider client={trpcClient} queryClient={queryClient}>
        <QueryClientProvider client={queryClient}>
          <RouteAccessGate>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="login" />
              <Stack.Screen name="oauth/callback" />
            </Stack>
          </RouteAccessGate>
          <AppUpdateBanner />
          <StatusBar style="light" />
        </QueryClientProvider>
      </trpc.Provider>
    </GestureHandlerRootView>
  );

  const shouldOverrideSafeArea = Platform.OS === "web";
  if (shouldOverrideSafeArea) {
    return (
      <ThemeProvider>
        <SafeAreaProvider initialMetrics={providerInitialMetrics}>
          <SafeAreaFrameContext.Provider value={frame}>
            <SafeAreaInsetsContext.Provider value={insets}>{content}</SafeAreaInsetsContext.Provider>
          </SafeAreaFrameContext.Provider>
        </SafeAreaProvider>
      </ThemeProvider>
    );
  }

  return <ThemeProvider><SafeAreaProvider initialMetrics={providerInitialMetrics}>{content}</SafeAreaProvider></ThemeProvider>;
}
