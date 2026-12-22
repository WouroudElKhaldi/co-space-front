/** Stops a command that empties the database from ever reaching one that is not on this computer. */
export function onlyLocal(url: string) {
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "[::1]"].includes(host)) throw new Error(`Refusing to run on ${host}: this empties the database. It only runs on a local one.`);
}
