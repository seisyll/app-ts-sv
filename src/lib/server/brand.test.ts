import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createTestDatabase, type TestDatabase } from '#lib/test/database.js'

// The workspace logo and favicon ( PGlite, real migrations, as the app's role ).
describe( 'brand', () => {
	let t : TestDatabase
	let brand : typeof import( './brand' )
	const ids : Record<string, string> = {}

	beforeAll( async() => {
		t = await createTestDatabase()

		const media = ( kind : 'image' | 'document' ) => t.db.media.create( { data: { kind, name: 'x', mime: 'image/webp', size: 1 } } ).then( ( row ) => row.id )

		ids.logo = await media( 'image' )
		ids.favicon = await media( 'image' )
		ids.pdf = await media( 'document' )
		// An id with no file behind it.
		ids.missing = crypto.randomUUID()
		await t.asApp()

		brand = await import( './brand' )
	}, 60_000 )

	afterAll( async() => {
		await t?.close()
	} )

	it( 'has none before anything is saved', async() => {
		expect( await brand.loadBrandSetting() ).toEqual( { logo: null, favicon: null } )
		expect( await brand.loadBrand() ).toEqual( { name: 'App', logo: null, favicon: null } )
	} )

	it( 'refuses what is not one of the library\'s images, writing nothing', async() => {
		expect( await brand.saveBrand( { logo: ids.missing, favicon: null } ) ).toBe( 'logo' )
		expect( await brand.saveBrand( { logo: ids.logo, favicon: ids.pdf } ) ).toBe( 'favicon' )
		expect( await brand.loadBrandSetting() ).toEqual( { logo: null, favicon: null } )
	} )

	it( 'saves both, makes them public, and hands pages their URLs', async() => {
		expect( await brand.saveBrand( { logo: ids.logo, favicon: ids.favicon } ) ).toBeNull()

		const shared = await t.db.media.findMany( { where: { public: true }, select: { id: true } } )

		expect( shared.map( ( row ) => row.id ).sort() ).toEqual( [ ids.logo, ids.favicon ].sort() )
		expect( await brand.loadBrand() ).toEqual( { name: 'App', logo: `/media/${ ids.logo }/thumb`, favicon: `/media/${ ids.favicon }/thumb` } )
	} )

	it( 'forgets a logo whose file is deleted', async() => {
		await t.db.media.delete( { where: { id: ids.logo } } )

		expect( await brand.loadBrandSetting() ).toEqual( { logo: null, favicon: ids.favicon } )
	} )

	it( 'takes the deployment\'s name from WORKSPACE_NAME', async() => {
		vi.stubEnv( 'WORKSPACE_NAME', 'Acme Inc' )

		try {
			expect( ( await brand.loadBrand() )?.name ).toBe( 'Acme Inc' )
		} finally {
			vi.unstubAllEnvs()
		}
	} )

	it( 'is "no brand", not an error, without a database', async() => {
		vi.spyOn( t.db.appearanceSetting, 'findFirst' ).mockRejectedValueOnce( new Error( 'down' ) )

		expect( await brand.loadBrand() ).toBeNull()
	} )
} )
