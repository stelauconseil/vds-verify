import React, { type ReactNode } from "react";
import { Linking, Text } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";

const label = {
    fr: {
        code: "fr",
        languageTag: "fr-FR",
        languageName: "Français",
        language: "Langue",
        about: "À propos",
        about_text: "VDS Verify est développé par Stelau.",
        close: "Fermer",
        privacypolicy: "Politique de confidentialité",
        faq: "FAQ",
        usepolicy: "Conditions d'utilisation",
        information: "Informations",
        scan: "Scanner",
        settings: "Paramètres",
        open_image_preview: "Ouvrir l’aperçu de l’image",
        close_image_preview: "Fermer l’aperçu de l’image",
        torch_on: "Allumer la lampe",
        torch_off: "Éteindre la lampe",
        document: "Document",
        scan_document: "Scanner ou importer un document",
        document_camera: "Scanner un document",
        document_photo: "Importer depuis la galerie",
        document_file: "Importer depuis les documents",
        error_no_code_in_document: "Aucun 2D-Doc trouvé sur le document",
        decoding: "Vérification du document en cours",
        error_file_locked: "Ce PDF est protégé par un mot de passe",
        error_file_unreadable: "Impossible de lire ce fichier",
        error_document_scanner_unavailable:
            "Le scanner de documents n’est pas disponible sur cet appareil",
        zoom: "Zoom",
        history_count: "{shown} résultats sur {total}",
        history_search: "Rechercher un document, un nom, une date…",
        history_filter_all: "Tous",
        history_filter_pinned: "Épinglés",
        history_filter_not_verified: "À vérifier",
        history_reset: "Réinitialiser",
        history_no_matches: "Aucun résultat pour cette recherche ou ce filtre.",
        history_review_help:
            "Documents dont la signature est invalide ou n’a pas pu être vérifiée.",
        appearance: "Apparence",
        advanced_options: "Options avancées",
        share_pdf_description:
            "Un document lisible, prêt à imprimer ou à transmettre.",
        share_json_description:
            "Les données structurées pour une utilisation technique.",
        result: "Résultat",
        security: "Détails",
        data: "Données",
        header: "En-tête",
        signer: "Signature",
        valid: "2D-Doc Valide",
        invalid: "2D-Doc Invalide",
        unsigned: "2D-Doc Non Signé",
        nonverifiable: "2D-Doc Non Vérifiable",
        sign_not_verified: "La signature n'a pas pu être vérifiée",
        sign_not_authentic: "La signature n'est pas authentique",
        cert_issuer: "Emetteur",
        cert_cn: "Nom Commun",
        cert_not_after: "Non valide après",
        cert_not_before: "Non valide avant",
        cert_o: "Organisation",
        cert_ou: "Unité d'Organisation",
        standard: "Norme",
        compliance: "Conformité",
        scanagain: "Scanner à nouveau",
        helpscan: "Présentez un 2D-Doc à scanner",
        error: "Erreur",
        error_invalid_qr: "Le QR code scanné n'est pas un 2D-Doc",
        error_integrity:
            "Impossible de vérifier l'authenticité de l'application",
        error_integrity_unavailable:
            "Service de vérification momentanément indisponible, réessayez plus tard",
        error_app_outdated:
            "Cette version de VDS Verify n'est plus supportée, veuillez la mettre à jour",
        update_title: "Mise à jour requise",
        update_app_store: "Mettre à jour sur l'App Store",
        update_play_store: "Mettre à jour sur Google Play",
        cameraerror: "VDS Verify a besoin d'accéder à votre caméra",
        camerapermission: "Demander l'accès",
        "Le CEV n'est pas authentique": "Le 2D-Doc n'est pas authentique",
        "Network request failed": "Erreur réseau",
        "Une erreur est survenue lors du décodage":
            "Le type de code n'est pas reconnu ou une erreur est survenue lors du décodage",
        certificate_reference: "Référence du certificat",
        iac: "Code de l'Agence émettrice",
        cin: "Numéro d'identification de l'entreprise",
        cf: "Code Format",
        manifest_ID: "ID du Manifeste",
        manifest_version: "Version du Manifeste",
        sign_datetime: "Date de Signature",
        testdata: "Données de Test",
        block_2ddoc: "2D-Doc",
        block_scanned: "Document scanné",
        // Short verdicts after "2D-Doc :" / "Document scanné :" in the PDF.
        short_valid: "valide",
        short_invalid: "invalide",
        short_unsigned: "non signé",
        short_nonverifiable: "non vérifiable",
        short_intact: "intègre",
        short_partial: "concordance partielle",
        short_mismatch: "non conforme",
        short_unverifiable: "non vérifiable",
        ocr_section: "Concordance avec le 2D-Doc",
        ocr_index: "Indice de confiance",
        ocr_intact: "Document intègre",
        ocr_partial: "Concordance partielle",
        ocr_mismatch: "Document non conforme",
        ocr_unverifiable: "Non vérifiable",
        ocr_found: "Retrouvé",
        ocr_missing: "Non retrouvé",
        ocr_maybe_unprinted: "Peut-être non imprimé, sans effet sur l'indice",
        ocr_unchecked: "Non vérifié (trop court ou non imprimable)",
        ocr_note:
            "Les champs du 2D-Doc sont recherchés dans le texte lu sur la page. Une erreur de lecture ou un champ non imprimé peut baisser l'indice : seule la signature atteste l'authenticité du 2D-Doc.",
        true: "oui",
        false: "non",
        // 2D-Doc header
        "Date d’émission du document": "Date d’émission du document",
        "Date de création de la signature": "Date de création de la signature",
        "Identifiant de l’autorité de certification":
            "Identifiant de l’autorité de certification",
        "Identifiant du certificat": "Identifiant du certificat",
        Version: "Version",
        "Type de document": "Type de document",
        Périmètre: "Périmètre",
        Pays: "Pays",
        historytoggle: "Conserver l'historique",
        history: "Historique",
        nohistory: "Pas d'historique",
        history_off:
            "L'historique est désactivé. Activez « Conserver l'historique » dans les Paramètres pour garder vos scans sur cet appareil.",
        open_settings: "Ouvrir les Paramètres",
        deleteHistory: "Supprimer l'historique",
        deleteHistoryMessage:
            "Etes-vous certain de vouloir supprimer toutes les entrées de l'historique ?",
        advancedmode: "Mode avancé",
        advancedmode_info:
            "Affiche les champs vides ou techniques dans le résultat",
        ok: "OK",
        cancel: "Annuler",
        delete: "Supprimer",
        share: "Partager",
        share_as_json: "Partager en JSON",
        share_as_pdf: "Partager en PDF",
        share_error: "Impossible de partager le résultat",
        theme: "Thème",
        theme_system: "Système",
        theme_light: "Clair",
        theme_dark: "Sombre",
        pin_entry: "Épingler l'entrée",
        unpin_entry: "Retirer l'épingle",
        show_pinned_only: "Afficher uniquement les entrées épinglées",
        show_all_entries: "Afficher toutes les entrées",
        encrypted_image: "Image chiffrée – ne peut pas être affichée",
        about_build: "Build",
        about_bundle_id: "Identifiant",
        about_package: "Package",
        about_developer: "Développeur",
        about_website: "Site web",
        about_copyright: "© {year} Stelau. Tous droits réservés.",
    },
    en: {
        code: "en",
        languageTag: "en-US",
        languageName: "English",
        language: "Language",
        about: "About",
        about_text: "VDS Verify is developed by Stelau.",
        close: "Close",
        privacypolicy: "Privacy policy",
        faq: "FAQ",
        usepolicy: "Terms of use",
        information: "Information",
        scan: "Scan",
        settings: "Settings",
        open_image_preview: "Open image preview",
        close_image_preview: "Close image preview",
        torch_on: "Turn flashlight on",
        torch_off: "Turn flashlight off",
        document: "Document",
        scan_document: "Scan or import a document",
        document_camera: "Scan a document",
        document_photo: "Import from the photo library",
        document_file: "Import from files",
        error_no_code_in_document: "No VDS found on the document",
        decoding: "Verifying the document",
        error_file_locked: "This PDF is password-protected",
        error_file_unreadable: "This file can’t be read",
        error_document_scanner_unavailable:
            "The document scanner is not available on this device",
        zoom: "Zoom",
        history_count: "{shown} results out of {total}",
        history_search: "Search documents, names, dates…",
        history_filter_all: "All",
        history_filter_pinned: "Pinned",
        history_filter_not_verified: "Not verified",
        history_reset: "Reset",
        history_no_matches: "No results for this search or filter.",
        history_review_help:
            "Documents with an invalid signature or a signature that could not be verified.",
        appearance: "Appearance",
        advanced_options: "Advanced options",
        share_pdf_description: "A readable document, ready to print or share.",
        share_json_description: "Structured data for technical use.",
        result: "Result",
        security: "Details",
        data: "Data",
        header: "Header",
        signer: "Signature",
        valid: "Valid VDS",
        invalid: "Invalid VDS",
        unsigned: "Unsigned VDS",
        nonverifiable: "Non-verifiable VDS",
        sign_not_verified: "The signature could not be verified",
        sign_not_authentic: "The signature is not authentic",
        cert_issuer: "Issuer",
        cert_cn: "Common Name",
        cert_not_after: "Not valid after",
        cert_not_before: "Not valid before",
        cert_o: "Organization",
        cert_ou: "Organizational Unit",
        standard: "Standard",
        compliance: "Compliance",
        scanagain: "Scan again",
        helpscan: "Present a VDS to scan",
        error: "Error",
        error_invalid_qr: "The scanned QR code is not a VDS",
        error_integrity: "Unable to verify the authenticity of the app",
        error_integrity_unavailable:
            "Verification service temporarily unavailable, please try again later",
        error_app_outdated:
            "This version of VDS Verify is no longer supported, please update it",
        update_title: "Update required",
        update_app_store: "Update on the App Store",
        update_play_store: "Update on Google Play",
        cameraerror: "VDS Verify needs access to your camera",
        camerapermission: "Request access",
        "Le CEV n'est pas authentique": "VDS is not authentic",
        "Network request failed": "Network error",
        "Une erreur est survenue lors du décodage":
            "Unknown QR code format or error during decoding",
        certificate_reference: "Certificate Reference",
        iac: "Issuing Agency Code",
        cin: "Company Identification Number",
        cf: "Code Format",
        manifest_ID: "Manifest ID",
        manifest_version: "Manifest Version",
        sign_datetime: "Signature Date",
        testdata: "Test Data",
        block_2ddoc: "2D-Doc",
        block_scanned: "Scanned document",
        short_valid: "valid",
        short_invalid: "invalid",
        short_unsigned: "unsigned",
        short_nonverifiable: "not verifiable",
        short_intact: "intact",
        short_partial: "partial match",
        short_mismatch: "does not match",
        short_unverifiable: "not verifiable",
        ocr_section: "Match with the 2D-Doc",
        ocr_index: "Confidence index",
        ocr_intact: "Document intact",
        ocr_partial: "Partial match",
        ocr_mismatch: "Document does not match",
        ocr_unverifiable: "Not verifiable",
        ocr_found: "Found",
        ocr_missing: "Not found",
        ocr_maybe_unprinted: "Possibly not printed, no effect on the index",
        ocr_unchecked: "Not checked (too short or not printable)",
        ocr_note:
            "The 2D-Doc fields are searched for in the text read on the page. A misread or an unprinted field can lower the index: only the signature proves the 2D-Doc is genuine.",
        true: "yes",
        false: "no",
        // 2D-Doc header
        "Date d’émission du document": "Document Issue Date",
        "Date de création de la signature": "Signature Creation Date",
        "Identifiant de l’autorité de certification":
            "Certification Authority Identifier",
        "Identifiant du certificat": "Certificate Identifier",
        Version: "Version",
        "Type de document": "Document Type",
        Périmètre: "Scope",
        Pays: "Country",
        historytoggle: "Save history",
        history: "History",
        nohistory: "No history",
        history_off:
            "History is off. Turn on “Save history” in Settings to keep your scans on this device.",
        open_settings: "Open Settings",
        deleteHistory: "Clear history",
        deleteHistoryMessage:
            "Do you really want to delete all history entries?",
        advancedmode: "Advanced mode",
        advancedmode_info: "Show empty or technical fields in the result",
        ok: "OK",
        cancel: "Cancel",
        delete: "Delete",
        share: "Share",
        share_as_json: "Share as JSON",
        share_as_pdf: "Share as PDF",
        share_error: "Unable to share the result",
        theme: "Theme",
        theme_system: "System",
        theme_light: "Light",
        theme_dark: "Dark",
        pin_entry: "Pin entry",
        unpin_entry: "Unpin entry",
        show_pinned_only: "Show pinned entries only",
        show_all_entries: "Show all entries",
        encrypted_image: "Encrypted image – cannot be displayed",
        about_build: "Build",
        about_bundle_id: "Bundle ID",
        about_package: "Package",
        about_developer: "Developer",
        about_website: "Website",
        about_copyright: "© {year} Stelau. All rights reserved.",
    },
};

const getLabel = (key: string, lang?: string): string => {
    if (lang && key in label[lang]) {
        return label[lang][key];
    } else if (key in label.en) {
        return label.en[key];
    }
    return key;
};

const SUPPORTED_LANGS = Object.keys(label);

const detectDeviceLang = (): string => {
    try {
        const locales = getLocales();
        for (const locale of locales) {
            const code = locale.languageCode ?? "";
            if (SUPPORTED_LANGS.includes(code)) {
                return code;
            }
        }
    } catch {
        // noop
    }
    return "en";
};

const getLang = async (): Promise<string> => {
    try {
        const value = await AsyncStorage.getItem("lang");
        if (value !== null && label[value]) {
            return value;
        }
        return detectDeviceLang();
    } catch {
        return detectDeviceLang();
    }
};

const saveLang = async (lang: string): Promise<void> => {
    try {
        await AsyncStorage.setItem("lang", lang);
    } catch (e) {
        console.error(e);
    }
};

const isBase64 = (value: string): boolean =>
    /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=|[A-Za-z0-9+/]{4})$/.test(
        value,
    );

const formatString = (data: string): ReactNode | string => {
    try {
        if (data.includes("http")) {
            return (
                <Text
                    selectable
                    accessibilityRole="link"
                    style={{
                        color: "#0069b4",
                        fontWeight: "bold",
                        marginBottom: 10,
                        fontSize: 16,
                        textDecorationLine: "underline",
                    }}
                    onPress={() => Linking.openURL(data)}
                >
                    {data}
                </Text>
            );
        } else {
            throw new Error("data is not a link");
        }
    } catch (error) {
        return data;
    }
};

const formatData = (data: any, lang?: string): ReactNode | string => {
    const languageTag = getLabel("languageTag", lang);
    try {
        if (Array.isArray(data)) {
            return data.join(" ").trim();
        } else if (typeof data === "boolean") {
            return data ? getLabel("true", lang) : getLabel("false", lang);
        } else if (typeof data === "string" && data.length != 10) {
            throw new Error("data is not a date");
        } else {
            const parsed = Date.parse(data);
            if (parsed > 1000) {
                const d = new Date(parsed);
                if (d.toString() !== "Invalid Date") {
                    const dateString = d.toLocaleDateString(languageTag, {
                        timeZone: "UTC",
                    });
                    if (!d.toUTCString().includes("00:00:00")) {
                        return `${dateString} ${d.toLocaleTimeString(
                            languageTag,
                            {
                                timeZone: "UTC",
                                timeZoneName: "short",
                            },
                        )}`;
                    }
                    return dateString;
                } else {
                    throw new Error("data is not a date");
                }
            } else {
                throw new Error("data is not a date");
            }
        }
    } catch {
        return formatString(data);
    }
};

export { getLang, saveLang, getLabel, formatData, isBase64 };
