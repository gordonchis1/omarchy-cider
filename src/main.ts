import { defineCustomElement, watch } from "vue";
import { definePluginContext, subscribeEvent, useCider } from "@ciderapp/pluginkit";
import MySettings from "./components/MySettings.vue";
import PluginConfig from "./plugin.config";

async function ensureThemeFileWatcher() {
    try {
        const status = await fetch("/themes/file-watcher").then((r) => r.json());
        if (!status.enabled) {
            await fetch("/themes/file-watcher", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ enabled: true }),
            });
        }
    } catch (error) {
        console.warn("[omarchy-cider] No se pudo activar /themes/file-watcher", error);
    }
}

type CiderConfig = {
    getValue: (path: string) => unknown;
    setValue: (path: string, value: string | boolean) => void;
};

function getCiderConfig(): CiderConfig | undefined {
    const cider = useCider() as unknown as { config?: CiderConfig } | undefined;
    return cider?.config;
}

async function syncAppearance() {
    try {
        const res = await fetch("/themes/omarchy/omarchy.json", { cache: "no-store" });
        if (!res.ok) return;

        const data = (await res.json()) as { mode?: unknown };
        const mode = data.mode;
        if (mode !== "light" && mode !== "dark") return;

        const config = getCiderConfig();
        if (!config) return;

        if (config.getValue("visual.appearance") !== mode) {
            config.setValue("visual.appearance", mode);
        }
    } catch (error) {
        console.warn("[omarchy-cider] No se pudo sincronizar visual.appearance", error);
    }
}

const OMARCHY_WALLPAPER_PREFIX = "user-omarchy-";
const WALLPAPER_DB = "wallpaper-store";
const WALLPAPER_STORE = "wallpapers";
const WALLPAPER_METADATA_STORE = "metadata";

function openWallpaperDb(version?: number): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request =
            version === undefined
                ? indexedDB.open(WALLPAPER_DB)
                : indexedDB.open(WALLPAPER_DB, version);

        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(WALLPAPER_STORE)) {
                db.createObjectStore(WALLPAPER_STORE);
            }
            if (!db.objectStoreNames.contains(WALLPAPER_METADATA_STORE)) {
                db.createObjectStore(WALLPAPER_METADATA_STORE);
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
            reject(request.error ?? new Error("No se pudo abrir wallpaper-store"));
    });
}

async function openWallpaperDatabase(): Promise<IDBDatabase> {
    try {
        return await openWallpaperDb(2);
    } catch (error) {
        // Si Cider usa una versión más nueva de la base, abrir sin versión fija.
        if ((error as { name?: string } | null)?.name !== "VersionError") throw error;
        return await openWallpaperDb();
    }
}

function idbResult<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("Error de IndexedDB"));
    });
}

function idbDone(transaction: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () =>
            reject(transaction.error ?? new Error("Transacción de IndexedDB fallida"));
        transaction.onabort = () =>
            reject(transaction.error ?? new Error("Transacción de IndexedDB abortada"));
    });
}

function hashBytesToHex(buffer: ArrayBuffer): string {
    return Array.from(new Uint8Array(buffer))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
}

async function wallpaperKeyFor(blob: Blob): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return `${OMARCHY_WALLPAPER_PREFIX}${hashBytesToHex(digest).slice(0, 16)}`;
}

async function storeOmarchyWallpaper(blob: Blob, key: string): Promise<void> {
    const db = await openWallpaperDatabase();
    try {
        const wallpaperKeys = await idbResult(
            db.transaction(WALLPAPER_STORE, "readonly").objectStore(WALLPAPER_STORE).getAllKeys()
        );
        const metadataKeys = await idbResult(
            db
                .transaction(WALLPAPER_METADATA_STORE, "readonly")
                .objectStore(WALLPAPER_METADATA_STORE)
                .getAllKeys()
        );

        const transaction = db.transaction(
            [WALLPAPER_STORE, WALLPAPER_METADATA_STORE],
            "readwrite"
        );
        const wallpapers = transaction.objectStore(WALLPAPER_STORE);
        const metadata = transaction.objectStore(WALLPAPER_METADATA_STORE);

        wallpapers.put(blob, key);
        metadata.put(
            { id: key, type: "user", name: "Omarchy", timestamp: Date.now() },
            key
        );

        // Limpia fondos anteriores de Omarchy para no acumular entradas en el selector.
        for (const oldKey of wallpaperKeys) {
            if (
                typeof oldKey === "string" &&
                oldKey.startsWith(OMARCHY_WALLPAPER_PREFIX) &&
                oldKey !== key
            ) {
                wallpapers.delete(oldKey);
            }
        }
        for (const oldKey of metadataKeys) {
            if (
                typeof oldKey === "string" &&
                oldKey.startsWith(OMARCHY_WALLPAPER_PREFIX) &&
                oldKey !== key
            ) {
                metadata.delete(oldKey);
            }
        }

        await idbDone(transaction);
    } finally {
        db.close();
    }
}

function isManagedWallpaperUrl(raw: unknown): raw is string {
    return typeof raw === "string" && raw.startsWith(OMARCHY_WALLPAPER_PREFIX);
}

async function removeManagedWallpapers(): Promise<void> {
    const db = await openWallpaperDatabase();
    try {
        const wallpaperKeys = await idbResult(
            db.transaction(WALLPAPER_STORE, "readonly").objectStore(WALLPAPER_STORE).getAllKeys()
        );
        const metadataKeys = await idbResult(
            db
                .transaction(WALLPAPER_METADATA_STORE, "readonly")
                .objectStore(WALLPAPER_METADATA_STORE)
                .getAllKeys()
        );

        const transaction = db.transaction(
            [WALLPAPER_STORE, WALLPAPER_METADATA_STORE],
            "readwrite"
        );
        const wallpapers = transaction.objectStore(WALLPAPER_STORE);
        const metadata = transaction.objectStore(WALLPAPER_METADATA_STORE);

        for (const key of wallpaperKeys) {
            if (isManagedWallpaperUrl(key)) wallpapers.delete(key);
        }
        for (const key of metadataKeys) {
            if (isManagedWallpaperUrl(key)) metadata.delete(key);
        }

        await idbDone(transaction);
    } finally {
        db.close();
    }
}

async function clearManagedWallpaper() {
    try {
        const config = getCiderConfig();
        if (!config) return;

        if (!isManagedWallpaperUrl(config.getValue("appleMusic.home.artwork.url"))) {
            return;
        }

        // Desactiva primero el fondo y luego limpia la URL para que Cider
        // vuelva a su fondo por defecto sin intentar cargar la entrada borrada.
        config.setValue("appleMusic.home.artwork.enabled", false);
        config.setValue("appleMusic.home.artwork.video", false);
        config.setValue("appleMusic.home.artwork.url", "");

        try {
            await removeManagedWallpapers();
        } catch (error) {
            console.warn("[omarchy-cider] No se pudo limpiar el fondo de IndexedDB", error);
        }
    } catch (error) {
        console.warn("[omarchy-cider] No se pudo quitar el fondo de Omarchy", error);
    }
}

async function syncWallpaper() {
    if (!cfg.value.homeWallpaper) return;

    try {
        const config = getCiderConfig();
        if (!config) return;

        const rawUrl = config.getValue("appleMusic.home.artwork.url");
        const url = typeof rawUrl === "string" ? rawUrl : "";
        const enabled = config.getValue("appleMusic.home.artwork.enabled") === true;
        const managed = isManagedWallpaperUrl(url);

        // Solo se aplica si Cider no tiene fondo (primer uso) o si ya es el de
        // Omarchy y Home Wallpaper sigue activo. Un fondo elegido o desactivado
        // manualmente en Cider se respeta.
        if (url !== "" && !(managed && enabled)) return;

        const manifestRes = await fetch("/themes/omarchy/background.json", {
            cache: "no-store",
        });
        if (!manifestRes.ok) return;

        const manifest = (await manifestRes.json()) as { file?: unknown };
        const file = typeof manifest.file === "string" ? manifest.file : "";
        if (!/^background\.[a-z0-9]+$/.test(file)) return;

        const backgroundRes = await fetch(`/themes/omarchy/${file}`, { cache: "no-store" });
        if (!backgroundRes.ok) return;

        const blob = await backgroundRes.blob();
        if (blob.size === 0) return;

        const key = await wallpaperKeyFor(blob);
        const video = config.getValue("appleMusic.home.artwork.video") === true;

        if (url === key && enabled && !video) return;

        await storeOmarchyWallpaper(blob, key);
        config.setValue("appleMusic.home.artwork.url", key);
        config.setValue("appleMusic.home.artwork.video", false);
        config.setValue("appleMusic.home.artwork.enabled", true);
    } catch (error) {
        console.warn("[omarchy-cider] No se pudo sincronizar el fondo de Omarchy", error);
    }
}

const { plugin, setupConfig, customElementName } = definePluginContext({
    ...PluginConfig,
    setup() {
        const syncAll = () => {
            void syncAppearance();
            if (cfg.value.homeWallpaper) {
                void syncWallpaper();
            } else {
                void clearManagedWallpaper();
            }
        };

        void ensureThemeFileWatcher();
        syncAll();

        subscribeEvent("app:ready", syncAll);

        const electronAPI = (
            window as unknown as {
                electronAPI?: { on: (channel: string, cb: () => void) => void };
            }
        ).electronAPI;
        electronAPI?.on("themes-update", syncAll);

        watch(
            () => cfg.value.homeWallpaper,
            (enabled) => {
                if (enabled) {
                    void syncWallpaper();
                } else {
                    void clearManagedWallpaper();
                }
            }
        );

        customElements.define(
            customElementName("settings"),
            defineCustomElement(MySettings, {
                shadowRoot: false,
            })
        );

        this.SettingsElement = customElementName("settings");
    },
});

export const cfg = setupConfig({
    homeWallpaper: <boolean>true,
});

export function useConfig() {
    return cfg.value;
}

/**
 * Exporting the plugin, Cider will use this to load the plugin
 */
export default plugin;
