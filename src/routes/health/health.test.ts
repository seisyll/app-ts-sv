import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '#lib/test/database.js'

// What /health says ( PGlite, real migrations ).
describe( 'health endpoint', () => {
	let t : TestDatabase
	let health : () => Promise<{ status : number, body : unknown }>

	beforeAll( async() => {
		t = await createTestDatabase()
		await t.asApp()

		const healthCheck = await import( './+server' )

		health = async() => {
			const response = await ( healthCheck.GET as () => Promise<Response> )()

			return { status: response.status, body: await response.json() }
		}
	}, 60_000 )

	afterAll( async() => {
		await t?.close()
	} )

	it( 'is healthy while the database answers', async() => {
		expect( await health() ).toEqual( { status: 200, body: { status: 'ok', database: 'up', redis: process.env.REDIS_URL ? expect.any( String ) : 'off' } } )
	} )
} )
