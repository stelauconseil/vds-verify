import { useState, useEffect, useCallback, useRef } from "react";
import {
    AccessibilityInfo,
    AppState,
    View,
    StyleSheet,
    Text,
    Pressable,
    ActivityIndicator,
    type GestureResponderEvent,
    type LayoutRectangle,
    type ViewStyle,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter, useLocalSearchParams, usePathname } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Linking from "expo-linking";
import { Buffer } from "buffer";
import { decodeDataMatrixCodewords } from "@/datamatrix";
import { theme } from "@/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import {
    ReservedRegionsProvider,
    useReservedRegions,
} from "react-native-reserved-regions";

import {
    useEffectiveColorScheme,
    useSettings,
} from "@/contexts/SettingsContext";
import ScannerView from "@/screens/ScannerView";
import ScanDemo from "@/screens/ScanDemo";
import { screenshotsEnabled, takeLaunchTarget } from "@/screenshots";
import { useScanStatus } from "@/contexts/ScanStatusContext";
import { getLabel } from "@/components/Label";
import {
    useDocumentSourceSheet,
    type DocumentSource,
} from "@/components/DocumentSourceSheet";
import { normalizeVdsResult, type VdsResult } from "@/types/vds";
import { integrityFetch } from "@/integrity";
import { matchPageText } from "@/ocr-match";
import {
    importDocumentAsync,
    importPhotoAsync,
    scanDocumentAsync,
    toScannedCode,
    type ScannedCode,
} from "../../../modules/document-scan";

// Server integrity rejections (APP_INTEGRITY_PLAN.md), keyed by HTTP status.
const INTEGRITY_ERRORS: Record<number, string> = {
    401: "error_integrity", // invalid proof; unknown iOS key is retried in integrityFetch
    503: "error_integrity_unavailable",
};

// The "Document" tab: scan a paper document with the camera, or import a photo or a file.
const DOCUMENT_SOURCES: Record<
    DocumentSource,
    () => Promise<ScannedCode[] | null>
> = {
    camera: scanDocumentAsync,
    photo: importPhotoAsync,
    file: importDocumentAsync,
};

// iPhone Duo shows its inner camera while the camera is active, and safe areas don't cover it:
// push the overlay control below any occlusion it overlaps. Must render directly in the provider.
function ClearOfOcclusions({
    style,
    children,
}: {
    style: ViewStyle;
    children: React.ReactNode;
}) {
    const regions = useReservedRegions();
    const [frame, setFrame] = useState<LayoutRectangle | null>(null);
    const hit =
        frame &&
        regions.find(
            ({ kind, frame: r }) =>
                kind === "occlusion" &&
                r.x < frame.x + frame.width &&
                frame.x < r.x + r.width &&
                r.y < frame.y + frame.height &&
                frame.y < r.y + r.height,
        );
    const shift = hit ? hit.frame.y + hit.frame.height + 8 - frame.y : 0;
    return (
        <View
            onLayout={(event) => setFrame(event.nativeEvent.layout)}
            style={[style, { transform: [{ translateY: shift }] }]}
        >
            {children}
        </View>
    );
}

export default function ScanRoute() {
    const router = useRouter();
    const pathname = usePathname();
    const params = useLocalSearchParams();
    const { lang } = useSettings();
    const isFocused = pathname === "/" || pathname === "/index";
    // Screenshot build: the first screen hands launch arguments to the capture route.
    useEffect(() => {
        const target = takeLaunchTarget();
        if (target)
            router.replace({ pathname: "/screenshots", params: target });
    }, [router]);
    const [appState, setAppState] = useState(AppState.currentState);
    const appStateRef = useRef(AppState.currentState);
    const decodedRef = useRef(false);
    const [result, setResult] = useState<VdsResult | null>(null);
    const [scanned, setScanned] = useState<boolean>(false);
    const [zoomLevel, setZoomLevel] = useState<number>(0.1);
    const [torchEnabled, setTorchEnabled] = useState<boolean>(false);
    // The system document scanner needs the camera: release the live preview meanwhile.
    // "choosing": source sheet or scanner/picker open; "decoding": reading the codes, then the API
    const [documentScanning, setDocumentScanning] = useState<
        false | "choosing" | "decoding"
    >(false);
    const colorScheme = useEffectiveColorScheme();
    const [permission, requestPermission, getCameraPermission] =
        useCameraPermissions();
    const insets = useSafeAreaInsets();
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // Modal state unused after switching to sheet-based VDS
    const [url, setUrl] = useState<string | null>(null);
    const {
        setStatus,
        setResult: setContextResult,
        result: contextResult,
    } = useScanStatus();
    // Prevent double navigation / double processing
    const presentedRef = useRef(false);
    const processingRef = useRef(false);
    // Set on 426: stops the camera re-scanning the same code while /update opens.
    const outdatedRef = useRef(false);
    const pinchStartDistanceRef = useRef<number | null>(null);
    const pinchStartZoomRef = useRef<number>(0.1);

    useEffect(() => {
        const subscription = AppState.addEventListener(
            "change",
            (nextState) => {
                appStateRef.current = nextState;
                setAppState(nextState);
                if (nextState !== "active") {
                    setTorchEnabled(false);
                    pinchStartDistanceRef.current = null;
                } else {
                    // Refreshes the permission panel below; it also covers the denied case.
                    void getCameraPermission().catch(() => {});
                }
            },
        );
        return () => {
            subscription.remove();
            if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
        };
    }, [getCameraPermission]);

    // Screenshots: simctl can no longer pre-grant the camera on iOS 27 simulators, so the capture
    // app never asks; only the demo (no real camera) stands in for the feed.
    const cameraGranted = screenshotsEnabled
        ? params.demo === "card" || params.demo === "document"
        : !!permission?.granted;
    const cameraActive =
        isFocused &&
        appState === "active" &&
        cameraGranted &&
        !documentScanning &&
        // Arriving from the "Document" tab: don't start the live camera only to stop it.
        !params.scanDocument;
    useEffect(() => {
        if (!cameraActive) {
            setTorchEnabled(false);
            pinchStartDistanceRef.current = null;
        }
    }, [cameraActive]);

    const clampZoom = (value: number): number => {
        return Math.max(0, Math.min(1, value));
    };

    const getTouchDistance = (event: GestureResponderEvent): number | null => {
        const touches = event.nativeEvent.touches;
        if (!touches || touches.length < 2) return null;
        const [first, second] = touches;
        const dx = first.pageX - second.pageX;
        const dy = first.pageY - second.pageY;
        return Math.sqrt(dx * dx + dy * dy);
    };

    const handleTouchStart = (event: GestureResponderEvent) => {
        const distance = getTouchDistance(event);
        if (distance === null) return;
        pinchStartDistanceRef.current = distance;
        pinchStartZoomRef.current = zoomLevel;
    };

    const handleTouchMove = (event: GestureResponderEvent) => {
        const distance = getTouchDistance(event);
        if (distance === null || pinchStartDistanceRef.current === null) {
            return;
        }
        const scale = distance / pinchStartDistanceRef.current;
        const sensitivity = 0.7;
        const nextZoom = clampZoom(
            pinchStartZoomRef.current + (scale - 1) * sensitivity,
        );
        setZoomLevel(nextZoom);
    };

    const handleTouchEnd = () => {
        pinchStartDistanceRef.current = null;
        pinchStartZoomRef.current = zoomLevel;
    };

    const parseData = useCallback((data: string): string | null => {
        if (data?.startsWith("http")) {
            const lastIndex = data.lastIndexOf("/vds#");
            if (lastIndex === -1 || lastIndex === data.length - 1) return null;
            return Buffer.from(data.substring(lastIndex + 5)).toString(
                "base64",
            );
        } else if (data.startsWith("vds")) {
            return Buffer.from(data.substring(6)).toString("base64");
        } else if (data.charCodeAt(0) === 0xdc) {
            // Binary ICAO 9303-13 seal (0xDC magic): the scanner hands its bytes
            // back as a Latin-1 string; UTF-8 would turn 0xDC into C3 9C.
            return Buffer.from(data, "latin1").toString("base64");
        } else {
            return Buffer.from(data).toString("base64");
        }
    }, []);

    const normalizeErrorMessage = useCallback(
        (message?: string | null): string => {
            if (!message) return "error";
            if (
                message === "Une erreur est survenue lors du décodage" ||
                message === "Unknown QR code format or error during decoding" ||
                message === "error_invalid_qr"
            ) {
                return "error_invalid_qr";
            }
            return message;
        },
        [],
    );

    const showError = useCallback(
        (message?: string | null) => {
            const normalized = normalizeErrorMessage(message);
            const localized = getLabel(normalized, lang) || normalized;
            setErrorMessage(localized);
            // The toast is visual and auto-dismisses; VoiceOver users need it spoken.
            AccessibilityInfo.announceForAccessibility(
                `${getLabel("error", lang)}: ${localized}`,
            );
            if (errorTimerRef.current) {
                clearTimeout(errorTimerRef.current);
            }
            errorTimerRef.current = setTimeout(
                () => setErrorMessage(null),
                3000,
            );
        },
        [lang, normalizeErrorMessage],
    );

    const processResult = useCallback(
        // Data Matrix: exact content alongside the text (see modules/document-scan ScannedCode)
        async ({
            data,
            dataMatrixCodewords,
            messageBytes,
            pageText,
        }: ScannedCode) => {
            if (
                processingRef.current ||
                decodedRef.current ||
                outdatedRef.current
            )
                return;
            processingRef.current = true;
            try {
                const apiUrl = process.env.EXPO_PUBLIC_VDS_API_URL as string;
                setScanned(true);
                // The text loses binary content (cut at 0x00 on iOS); the exact bytes don't.
                const raw = messageBytes
                    ? Buffer.from(messageBytes, "base64")
                    : dataMatrixCodewords &&
                      decodeDataMatrixCodewords(
                          Buffer.from(dataMatrixCodewords, "base64"),
                      );
                const b64encodedvds =
                    raw && !/^(http|vds)/.test(data ?? "")
                        ? Buffer.from(raw).toString("base64")
                        : parseData(data ?? "");
                if (b64encodedvds === null) {
                    showError("error_invalid_qr");
                    return;
                }
                try {
                    const response = await integrityFetch(
                        apiUrl,
                        "/api/v1/decode",
                        JSON.stringify({ vds: b64encodedvds }),
                    );
                    const { success, message, vds } = await response
                        .json()
                        .catch(() => ({}));
                    if (success === true) {
                        const normalized = normalizeVdsResult(vds);
                        if (!normalized) {
                            showError("error_invalid_qr");
                            return;
                        }
                        if (pageText)
                            normalized.ocrMatch = matchPageText(
                                normalized.data,
                                pageText,
                            );
                        try {
                            await Haptics.impactAsync(
                                Haptics.ImpactFeedbackStyle.Light,
                            );
                        } catch {
                            // Ignore haptics errors (e.g., unsupported device)
                        }
                        const historyEnabled =
                            (await AsyncStorage.getItem("historyEnabled")) !==
                            "false";
                        if (historyEnabled) {
                            const history = JSON.parse(
                                (await AsyncStorage.getItem("scanHistory")) ||
                                    "[]",
                            );
                            const newEntry = {
                                timestamp: new Date().toISOString(),
                                data: normalized,
                                pinned: false,
                            };
                            history.unshift(newEntry);
                            await AsyncStorage.setItem(
                                "scanHistory",
                                JSON.stringify(history),
                            );
                        }
                        decodedRef.current = true;
                        setResult(normalized);
                    } else if (response.status === 426) {
                        outdatedRef.current = true;
                        router.push("/update");
                    } else {
                        showError(INTEGRITY_ERRORS[response.status] ?? message);
                    }
                } catch (error: any) {
                    showError(error?.message ?? "error");
                }
            } finally {
                processingRef.current = false;
            }
        },
        [parseData, showError, router],
    );

    const processCodes = useCallback(
        async (codes: ScannedCode[] | null) => {
            if (!codes) return; // cancelled
            if (codes.length === 0) return showError("error_no_code_in_document");
            // ponytail: first code wins; add a picker if documents with several 2D-Docs show up.
            await processResult(codes[0]);
        },
        [processResult, showError],
    );

    const documentSourceSheet = useDocumentSourceSheet(lang);
    const chooseDocumentSource = documentSourceSheet.choose;
    const scanDocument = useCallback(async () => {
        if (processingRef.current || decodedRef.current) return;
        setDocumentScanning("choosing"); // also keeps the live camera off while choosing
        try {
            const source = await chooseDocumentSource();
            if (!source) return;
            // Shown once the scanner or picker closes, instead of the black stopped camera.
            setDocumentScanning("decoding");
            await processCodes(await DOCUMENT_SOURCES[source]());
        } catch (error: any) {
            showError(error?.message ?? "error");
        } finally {
            // Decoded: stay off until the result closes, or the viewfinder flashes before it opens.
            if (!decodedRef.current) setDocumentScanning(false);
        }
    }, [processCodes, showError, chooseDocumentSource]);

    // Set by the "Document" tab (src/app/(tabs)/document.tsx); a timestamp so each press counts.
    useEffect(() => {
        if (!params.scanDocument) return;
        router.setParams({ scanDocument: undefined });
        void scanDocument();
    }, [params.scanDocument, router, scanDocument]);

    // A refusal shows the permission panel, which goes away once access is granted.
    useEffect(() => {
        if (!screenshotsEnabled) void requestPermission().catch(() => {});
    }, [requestPermission]);

    useEffect(() => {
        Linking.getInitialURL().then((u) => setUrl(u as string | null));
    }, []);

    useEffect(() => {
        const subscription: any = Linking.addEventListener(
            "url",
            (event: { url: string }) => {
                setUrl(event.url);
            },
        );
        return () => subscription.remove();
    }, []);

    // Update scan status based on local result and present sheet once
    useEffect(() => {
        if (
            result &&
            scanned &&
            appState === "active" &&
            isFocused &&
            !presentedRef.current
        ) {
            // Sync the context only when presenting. Re-syncing on refocus would
            // undo the result screen's unmount cleanup after a swipe-down dismissal
            // (both land in the same commit), leaving the scanner locked.
            presentedRef.current = true;
            setContextResult(result);
            if (result.sign_is_valid && result.signer) {
                setStatus("valid");
            } else if (result.signer) {
                setStatus("invalid");
            } else {
                setStatus("unsigned");
            }
            router.push("/result");
        } else if (!result) {
            setStatus(null);
            setContextResult(null);
            presentedRef.current = false;
        }
    }, [
        result,
        scanned,
        setStatus,
        setContextResult,
        router,
        pathname,
        appState,
        isFocused,
    ]);

    useEffect(() => {
        if (isFocused) outdatedRef.current = false;
    }, [isFocused]);

    // When context result is cleared (e.g., user closes the result sheet), remount camera
    useEffect(() => {
        if (!contextResult) {
            decodedRef.current = false;
            setDocumentScanning(false);
            setScanned(false);
            setResult(null);
            setTorchEnabled(false);
            presentedRef.current = false;
        }
    }, [contextResult]);

    useEffect(() => {
        // Only web links carry a VDS; the app's own vdsverify:// links are navigation.
        if (url?.startsWith("http")) {
            processResult({ data: url });
            setUrl(null);
        }
    }, [processResult, url]);

    // Remove auto-clear on pathname to avoid instant closing of the result sheet

    // Handle deep link result from history
    useEffect(() => {
        if (params.result && typeof params.result === "string") {
            try {
                const parsedResult = JSON.parse(params.result as string);
                const normalized = normalizeVdsResult(parsedResult);
                if (normalized) {
                    setResult(normalized);
                    setScanned(true);
                }
                // Clear the param so the camera route no longer treats this as an active result
                router.setParams({ result: undefined });
            } catch {
                // Invalid result param
            }
        }
    }, [params.result, router]);

    const frameBox = {
        top: insets.top + 56,
        bottom: insets.bottom + 112,
        left: insets.left + 16,
        right: insets.right + 16,
    };
    const demo =
        screenshotsEnabled &&
        (params.demo === "card" || params.demo === "document")
            ? params.demo
            : null;

    return (
        <View style={styles.container}>
            <ReservedRegionsProvider style={{ flex: 1 }}>
                {/* Keep the live preview through decoding; navigation releases the camera. */}
                {cameraActive ? (
                    <>
                        {demo ? (
                            <ScanDemo frameBox={frameBox} variant={demo} />
                        ) : (
                            <CameraView
                                zoom={zoomLevel}
                                enableTorch={torchEnabled}
                                barcodeScannerSettings={{
                                    barcodeTypes: ["qr", "datamatrix"],
                                }}
                                onMountError={() => showError("cameraerror")}
                                onBarcodeScanned={(event) => {
                                    // A decoded barcode already proves the camera is ready.
                                    // Do not depend on ordering with onCameraReady/AppState events.
                                    if (
                                        appStateRef.current === "active" &&
                                        isFocused
                                    ) {
                                        void processResult(
                                            toScannedCode(event),
                                        );
                                    }
                                }}
                                style={StyleSheet.absoluteFill}
                            />
                        )}
                        <View
                            style={StyleSheet.absoluteFill}
                            onStartShouldSetResponder={(event) =>
                                event.nativeEvent.touches?.length === 2
                            }
                            onMoveShouldSetResponder={(event) =>
                                event.nativeEvent.touches?.length >= 2
                            }
                            onStartShouldSetResponderCapture={(event) =>
                                event.nativeEvent.touches?.length === 2
                            }
                            onMoveShouldSetResponderCapture={(event) =>
                                event.nativeEvent.touches?.length >= 2
                            }
                            onResponderStart={handleTouchStart}
                            onResponderMove={handleTouchMove}
                            onResponderRelease={handleTouchEnd}
                            onResponderTerminate={handleTouchEnd}
                        />
                        {/* Pinch is unavailable to VoiceOver/TalkBack: the badge doubles as an adjustable zoom control (swipe up/down). */}
                        <ClearOfOcclusions
                            style={{
                                position: "absolute",
                                top: Math.max(insets.top, 8) + 8,
                                right: insets.right + 12,
                            }}
                        >
                            <View
                                accessible
                                accessibilityRole="adjustable"
                                accessibilityLabel={getLabel("zoom", lang)}
                                accessibilityValue={{
                                    min: 0,
                                    max: 100,
                                    now: Math.round(zoomLevel * 100),
                                    text: `${Math.round(zoomLevel * 100)}%`,
                                }}
                                accessibilityActions={[
                                    { name: "increment" },
                                    { name: "decrement" },
                                ]}
                                onAccessibilityAction={(event) => {
                                    const step =
                                        event.nativeEvent.actionName ===
                                        "increment"
                                            ? 0.1
                                            : -0.1;
                                    setZoomLevel((z) => clampZoom(z + step));
                                }}
                                style={styles.zoomBadge}
                            >
                                <Text style={styles.zoomBadgeText}>
                                    {getLabel("zoom", lang)}{" "}
                                    {Math.round(zoomLevel * 100)}%
                                </Text>
                            </View>
                        </ClearOfOcclusions>
                        <ClearOfOcclusions
                            style={{
                                position: "absolute",
                                top: Math.max(insets.top, 8) + 8,
                                left: insets.left + 12,
                            }}
                        >
                            <Pressable
                                onPress={() => setTorchEnabled((v) => !v)}
                                style={[
                                    styles.torchButton,
                                    torchEnabled && styles.torchButtonActive,
                                ]}
                                accessibilityLabel={getLabel(
                                    torchEnabled ? "torch_off" : "torch_on",
                                    lang,
                                )}
                                accessibilityState={{ selected: torchEnabled }}
                                accessibilityRole="button"
                            >
                                <Ionicons
                                    name={
                                        torchEnabled ? "flash" : "flash-outline"
                                    }
                                    size={20}
                                    // Black on the yellow "on" fill (~13:1); white is ~1.6:1 there.
                                    color={torchEnabled ? "#000" : "#fff"}
                                />
                            </Pressable>
                        </ClearOfOcclusions>
                        {/* The document demo shows a whole page, not a code to frame. */}
                        {demo !== "document" && (
                            <>
                            <View
                                style={[
                                    styles.helpTextWrapper,
                                    {
                                        bottom: Math.max(insets.bottom, 8) + 40,
                                        left: insets.left,
                                        right: insets.right,
                                    },
                                ]}
                            >
                                <Text style={styles.helpText}>
                                    {getLabel("helpscan", lang)}
                                </Text>
                            </View>
                            <View
                                pointerEvents="none"
                                style={[styles.content, frameBox]}
                            >
                                <ScannerView scanned={!!result} />
                            </View>
                            </>
                        )}
                    </>
                ) : documentScanning === "decoding" ? (
                    <View
                        style={[
                            styles.decoding,
                            {
                                backgroundColor:
                                    theme.color.background[colorScheme],
                            },
                        ]}
                    >
                        {/* Plain background behind the result modal: the camera stays off until it closes. */}
                        {!result && (
                            <>
                                <ActivityIndicator
                                    size="large"
                                    color={theme.color.text[colorScheme]}
                                />
                                <Text
                                    style={[
                                        styles.decodingText,
                                        { color: theme.color.text[colorScheme] },
                                    ]}
                                >
                                    {getLabel("decoding", lang)}…
                                </Text>
                            </>
                        )}
                    </View>
                ) : null}
            </ReservedRegionsProvider>
            {!screenshotsEnabled && isFocused && permission && !permission.granted && (
                <View
                    style={[
                        styles.permissionPanel,
                        {
                            paddingTop: insets.top + 24,
                            paddingBottom: insets.bottom + 24,
                            paddingLeft: insets.left + 24,
                            paddingRight: insets.right + 24,
                        },
                    ]}
                >
                    <Text style={styles.helpText}>
                        {getLabel("cameraerror", lang)}
                    </Text>
                    <Pressable
                        accessibilityRole="button"
                        testID="camera-permission"
                        style={styles.permissionButton}
                        onPress={() => {
                            if (permission.canAskAgain)
                                void requestPermission();
                            else void Linking.openSettings();
                        }}
                    >
                        <Text style={styles.helpText}>
                            {getLabel(
                                permission.canAskAgain
                                    ? "camerapermission"
                                    : "open_settings",
                                lang,
                            )}
                        </Text>
                    </Pressable>
                </View>
            )}
            {/* Transient error message toast above camera */}
            {!!errorMessage && (
                <View
                    style={[
                        styles.errorToast,
                        {
                            top: insets.top + 12,
                            left: insets.left + 16,
                            right: insets.right + 16,
                        },
                    ]}
                >
                    <Text style={styles.errorToastTitle}>
                        {getLabel("error", lang)}
                    </Text>
                    <Text style={styles.errorToastText}>
                        {getLabel(errorMessage, lang) || errorMessage}
                    </Text>
                </View>
            )}
            {documentSourceSheet.sheet}
        </View>
    );
}

const styles = StyleSheet.create({
    permissionPanel: {
        ...StyleSheet.absoluteFill,
        justifyContent: "center",
        alignItems: "center",
        gap: 16,
    },
    permissionButton: {
        minHeight: 48,
        padding: 12,
        borderRadius: 12,
        backgroundColor: "#0069b4",
    },
    container: {
        flex: 1,
        backgroundColor: "#000",
    },
    decoding: {
        ...StyleSheet.absoluteFill,
        justifyContent: "center",
        alignItems: "center",
        gap: 16,
    },
    decodingText: {
        fontSize: 16,
        textAlign: "center",
    },
    content: {
        ...StyleSheet.absoluteFill,
        justifyContent: "center",
        alignItems: "center",
    },
    helpTextWrapper: {
        position: "absolute",
        bottom: 0,
        left: 0,
        right: 0,
        padding: 15,
        alignItems: "center",
        backgroundColor: "rgba(0,0,0,0.6)",
    },
    helpText: {
        color: "#ffffff",
    },
    errorToast: {
        position: "absolute",
        left: 16,
        right: 16,
        borderRadius: 12,
        paddingVertical: 8,
        paddingHorizontal: 12,
        // Opaque #B91C1C: white text at 6.5:1 (was ~3.8:1 on translucent #EF4444)
        backgroundColor: "#B91C1C",
    },
    errorToastTitle: {
        color: "#fff",
        fontWeight: "700",
        marginBottom: 2,
        fontSize: 14,
        textAlign: "center",
    },
    errorToastText: {
        color: "#fff",
        fontSize: 13,
        textAlign: "center",
    },
    zoomBadge: {
        borderRadius: 10,
        paddingVertical: 6,
        paddingHorizontal: 10,
        backgroundColor: "rgba(0,0,0,0.55)",
    },
    zoomBadgeText: {
        color: "#fff",
        fontSize: 12,
        fontWeight: "600",
    },
    torchButton: {
        minWidth: 48,
        minHeight: 48,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 10,
        paddingVertical: 6,
        paddingHorizontal: 10,
        backgroundColor: "rgba(0,0,0,0.55)",
    },
    torchButtonActive: {
        backgroundColor: "rgba(255,200,0,0.75)",
    },
});
