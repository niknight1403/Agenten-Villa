import { eq } from "drizzle-orm";
import { watchdogSettings } from "../drizzle/schema";
import { getDb } from "./db";

export function watchdogPreference(service: string) {
  async function database() {
    const db = await getDb();
    if (!db) throw new Error("Watchdog database unavailable");
    return db;
  }
  return {
    async read() {
      const db = await database();
      const [row] = await db.select().from(watchdogSettings)
        .where(eq(watchdogSettings.service, service)).limit(1);
      return row?.enabled === true;
    },
    async write(enabled: boolean) {
      const db = await database();
      await db.insert(watchdogSettings).values({ service, enabled })
        .onConflictDoUpdate({ target: watchdogSettings.service, set: { enabled } });
    },
  };
}
