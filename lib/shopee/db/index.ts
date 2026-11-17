import {drizzle} from 'drizzle-orm/node-postgres'
import {getCommercePool} from '../../db/pool'
import * as schema from './schema'
export function getShopeeDb(){return drizzle(getCommercePool(),{schema})}
export async function getShopeeDbReady(){return getShopeeDb()}
