import {drizzle} from 'drizzle-orm/node-postgres'
import {getCommercePool} from '../../db/pool'
import * as schema from './schema'
export function getDb(){return drizzle(getCommercePool(),{schema})}
export type DB=ReturnType<typeof getDb>
