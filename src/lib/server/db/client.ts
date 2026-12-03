import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/client'

/* ―― » The database. The app connects as app_rls — never the owner, never a superuser — so it
        holds only the rights its migrations grant it, table by table: it reads and writes
        rows, the audit log stays append-only, and the schema can't change under it ( see the
        init migration ).

        Read env through process.env, not $env: seed scripts import this outside SvelteKit. */

// Test knob: the PGlite harness pins one connection so its SET ROLE covers every query.
const poolMax = process.env.DATABASE_POOL_MAX ? Number( process.env.DATABASE_POOL_MAX ) : undefined

const adapter = new PrismaPg( {
	connectionString: process.env.DATABASE_URL,
	...( poolMax ? { max: poolMax, idleTimeoutMillis: 0 } : {} )
} )

const client = new PrismaClient( { adapter } )

// The settings tables ( appearance, mail, captcha, site ) hold one row: this one.
export const ONE_ROW = { id: 1 } as const

// The owner or a superuser holds every right, whatever was granted; so does a role that may
// write every table ( pg_write_all_data, GRANT … ON ALL TABLES ). TRUNCATE on users and
// UPDATE or DELETE on the audit log are rights the app is never granted: holding one means
// DATABASE_URL names the wrong role. Refuse to run as one.
export async function assertAppRole() : Promise<void> {
	const [ role ] = await client.$queryRaw<{ unsafe : boolean }[]>`
		SELECT has_table_privilege( 'users', 'TRUNCATE' )
			OR has_table_privilege( 'audit_logs', 'UPDATE' )
			OR has_table_privilege( 'audit_logs', 'DELETE' ) AS unsafe`

	if ( !role || role.unsafe )
		throw new Error( 'Unsafe database role: the app must connect as app_rls ( not the owner, a superuser or a role that may write every table ), or its grants mean nothing. Check DATABASE_URL.' )
}

// Checked once, before the first query ( retried if the database wasn't up yet ).
let roleCheck : Promise<void> | undefined

function ensureAppRole() : Promise<void> {
	roleCheck ??= assertAppRole().catch( ( reason : unknown ) => {
		roleCheck = undefined
		throw reason
	} )

	return roleCheck
}

// Every query, model or raw, waits for the role check. Not under Vitest: its PGlite harness
// makes fixtures as the owner on purpose ( src/lib/test/database.ts; grants.test.ts turns
// the check back on to prove it ).
export const db = client.$extends( {
	query: {
		async $allOperations( { args, query } ) {
			if ( !process.env.VITEST )
				await ensureAppRole()

			return query( args )
		}
	}
} )
