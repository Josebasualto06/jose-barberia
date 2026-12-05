/**
 * Modo oscuro / modo día, elegido por dispositivo. Va en una cookie (no en localStorage) para que el
 * servidor pinte el tema correcto desde el primer byte: sin parpadeo y sin script en el <head>.
 */
export const THEME_COOKIE = "tema";

export type Theme = "oscuro" | "dia";

/** El oscuro es la identidad de la marca: sin cookie, o con un valor desconocido, se usa ese. */
export const parseTheme = (value: string | undefined): Theme => (value === "dia" ? "dia" : "oscuro");

/** Color de la barra del navegador en el celular (= fondo de la página). */
export const THEME_COLOR: Record<Theme, string> = { oscuro: "#0f0f0f", dia: "#f6f2ea" };
