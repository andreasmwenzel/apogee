// Only a server-confirmed system can choose a save namespace. Unscoped
// keys still belong to local play, including the standalone build.
export function localKey(key: string, system?: { id: string }) {
  return system ? 'apogee-system-' + system.id + ':' + key : key
}
