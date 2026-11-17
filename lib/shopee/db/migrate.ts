import {sql} from 'drizzle-orm'
import {getShopeeDb} from '.'
// DDL is applied and verified by the offline migration, with an admin connection.
export async function ensureShopeeeTables(){await getShopeeDb().execute(sql`SELECT id FROM shopee_daily LIMIT 0`)}
