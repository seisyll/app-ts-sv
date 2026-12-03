import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '#lib/test/database.js'

// Where the app holds less than read and write, by design. Adding to this list, or taking a
// table off it, is a security decision.
const LIMITED : Record<string, string[]> = {
	// Append-only: the trail can't be rewritten by the app it records.
	audit_logs: [ 'SELECT', 'INSERT' ],
	// The scheduled jobs' last runs: recorded, never removed.
	job_runs  : [ 'SELECT', 'INSERT', 'UPDATE' ]
}
const FULL = [ 'SELECT', 'INSERT', 'UPDATE', 'DELETE' ]

/* ―― » The tripwire for the app's rights ( granted table by table, in the migration that
        creates each table ). A table never granted is "permission denied" for every page
        that needs it — this fails first, and says which GRANT is missing. */
describe( 'database grants', () => {
	let t : TestDatabase

	beforeAll( async() => {
		t = await createTestDatabase()
	}, 60_000 )

	afterAll( async() => {
		await t?.close()
	} )

	it( 'lets the app read and write every table, less only where listed, and nothing more', async() => {
		await t.asOwner()

		const tables = await t.db.$queryRaw<{ name : string, held : string[] }[]>`
			SELECT c.relname AS name,
				ARRAY(
					SELECT r.privilege FROM unnest( ARRAY[ 'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER' ] ) WITH ORDINALITY AS r( privilege, i )
					WHERE has_table_privilege( 'app_rls', c.oid, r.privilege ) ORDER BY r.i
				) AS held
			FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
			WHERE ns.nspname = 'public' AND c.relkind = 'r'
			ORDER BY 1`

		expect( tables.length ).toBeGreaterThan( 1 )

		for ( const { name, held } of tables ) {
			const rights = LIMITED[ name ] ?? FULL

			expect( held, `${ name }: GRANT ${ rights.join( ', ' ) } ON ${ name } TO app_rls, in its migration` ).toEqual( rights )
		}
	} )

	it( 'never lets the app change the schema', async() => {
		await t.asOwner()

		const [ { create } ] = await t.db.$queryRaw<{ create : boolean }[]>`SELECT has_schema_privilege( 'app_rls', 'public', 'CREATE' ) AS create`

		expect( create ).toBe( false )
	} )

	it( 'refuses to run as a role that holds every right', async() => {
		await t.asApp()
		await expect( t.assertAppRole() ).resolves.toBeUndefined()

		await t.asOwner()
		await expect( t.assertAppRole() ).rejects.toThrow( /Unsafe database role/ )
	} )
} )
