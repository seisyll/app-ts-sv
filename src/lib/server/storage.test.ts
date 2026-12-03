import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '#lib/test/database.js'

// The workspace's usage and limit ( PGlite, real migrations, as the app's role ).
describe( 'storage', () => {
	let t : TestDatabase
	let storage : typeof import( './storage' )

	beforeAll( async() => {
		t = await createTestDatabase()
		await t.db.media.create( { data: { kind: 'document', name: 'x.pdf', mime: 'application/pdf', size: 600 } } )
		await t.asApp()
		storage = await import( './storage' )
	}, 60_000 )

	afterAll( async() => {
		delete process.env.STORAGE_QUOTA
		await t?.close()
	} )

	const room = ( bytes : number ) => storage.ensureRoom( 'big.pdf', bytes ).then( () => 'fits', ( caught ) => caught.status )

	it( 'counts the stored files against STORAGE_QUOTA, or against no limit without one', async() => {
		process.env.STORAGE_QUOTA = '2K'
		expect( await storage.storageUsage() ).toEqual( { used: 600, quota: 2048 } )

		delete process.env.STORAGE_QUOTA
		expect( await storage.storageUsage() ).toEqual( { used: 600, quota: null } )
	} )

	it( 'refuses what wouldn\'t fit, and only that', async() => {
		process.env.STORAGE_QUOTA = '2K'
		expect( [ await room( 1448 ), await room( 1449 ) ] ).toEqual( [ 'fits', 413 ] )

		delete process.env.STORAGE_QUOTA
		expect( await room( 10 ** 12 ) ).toBe( 'fits' )
	} )
} )
