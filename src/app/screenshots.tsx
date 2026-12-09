import { useEffect, useRef } from "react";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSettings } from "@/contexts/SettingsContext";
import { useScanStatus } from "@/contexts/ScanStatusContext";
import { screenshotsEnabled } from "@/screenshots";
import { testResults } from "@/testdata";

export default function ScreenshotSetup() {
    const settings = useSettings();
    const scan = useScanStatus();
    const router = useRouter();
    const params = useLocalSearchParams();
    const started = useRef(false);
    useEffect(() => {
        if (!screenshotsEnabled || !settings.isReady || started.current) return;
        started.current = true;
        void (async () => {
            await settings.setLang(params.lang === "en" ? "en" : "fr");
            await settings.setColorSchemePref(params.theme === "dark" ? "dark" : "light");
            await settings.setHistoryEnabled(true);
            await settings.setAdvancedMode(false);
            await AsyncStorage.setItem("scanHistory", JSON.stringify(testResults.map((data, index) => ({
                timestamp: new Date(Date.UTC(2026, 8, 21, 9) - index * 3_600_000).toISOString(),
                pinned: false,
                data,
            }))));
            scan.setResult(null);
            scan.setStatus(null);
            // The scan tab shows the SPECIMEN card (or a paper document) instead of the camera feed.
            if (params.screen === "scan" || params.screen === "document") {
                router.replace({
                    pathname: "/",
                    params: { demo: params.screen === "scan" ? "card" : "document" },
                });
                return;
            }
            router.replace("/history");
            // Deep-link navigation for devices Maestro can't drive (iPhone Duo: second display).
            const screen = params.screen;
            if (screen === "settings") router.push("/settings");
            else if (screen && screen !== "history") {
                router.push({
                    pathname: "/result",
                    params: {
                        result: JSON.stringify(testResults[screen === "driving-record" ? 1 : 0]),
                        tab:
                            screen === "details" || screen === "match"
                                ? "details"
                                : "data",
                        scroll: screen === "match" ? "end" : "",
                        share: screen === "share" ? "1" : "",
                    },
                });
            }
        })();
    }, [settings, scan, router, params]);
    return screenshotsEnabled ? null : <Redirect href="/" />;
}
