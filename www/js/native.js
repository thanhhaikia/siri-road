// Access to Capacitor native plugins inside the Android app; returns null in a normal browser.
const cache = {};
export const isNative = () => Boolean(window.Capacitor?.isNativePlatform?.());
export function plugin(name) {
  if (!isNative() || !window.capacitorExports) return null;
  return (cache[name] ??= window.capacitorExports.registerPlugin(name));
}
