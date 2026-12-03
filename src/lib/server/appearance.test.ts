import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_SETTING } from '#lib/appearance.js'
import { createTestDatabase, type TestDatabase } from '#lib/test/database.js'

// The workspace default and personal overrides ( PGlite, real migrations, as the app's role ).
describe( 'appearance', () => {
	let t : TestDatabase
	let ada : string
	let appearance : typeof import( './appearance' )

	beforeAll( async() => {
		t = await createTestDatabase()
		ada = ( await t.db.user.create( { data: { name: 'Ada', email: 'ada@example.test' } } ) ).id
		await t.asApp()

		appearance = await import( './appearance' )
	}, 60_000 )

	afterAll( async() => {
		await t?.close()
	} )

	it( 'answers the defaults before anything is saved', async() => {
		expect( await appearance.loadAppearance( ada ) ).toEqual( {
			setting : DEFAULT_SETTING,
			override: { palette: null, style: null, radius: null },
			resolved: { palette: 'neutral', style: 'vega', radius: 'medium' }
		} )
	} )

	it( 'saves the workspace default, and saving again updates the one row', async() => {
		await appearance.saveWorkspaceAppearance( { palette: 'blue', style: 'lyra', radius: 'large', allowUserOverride: true } )
		await appearance.saveWorkspaceAppearance( { palette: 'teal', style: 'lyra', radius: 'large', allowUserOverride: true } )

		const state = await appearance.loadAppearance( ada )

		// Stored as chosen; resolved with Lyra's square corners.
		expect( state.setting ).toEqual( { palette: 'teal', style: 'lyra', radius: 'large', allowUserOverride: true } )
		expect( state.resolved ).toEqual( { palette: 'teal', style: 'lyra', radius: 'none' } )
		expect( await t.db.appearanceSetting.count() ).toBe( 1 )
	} )

	it( 'keeps a person\'s overrides, and ignores them while the workspace forbids them', async() => {
		await appearance.saveUserAppearance( ada, { palette: 'rose', style: 'nova', radius: null } )
		expect( ( await appearance.loadAppearance( ada ) ).resolved ).toEqual( { palette: 'rose', style: 'nova', radius: 'large' } )

		await appearance.saveWorkspaceAppearance( { palette: 'teal', style: 'lyra', radius: 'large', allowUserOverride: false } )

		const state = await appearance.loadAppearance( ada )

		expect( state.override ).toEqual( { palette: 'rose', style: 'nova', radius: null } )
		expect( state.resolved ).toEqual( { palette: 'teal', style: 'lyra', radius: 'none' } )
	} )
} )
