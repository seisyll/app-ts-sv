import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RichText } from '#lib/editor/schema.js'
import type { SiteSettingsInput } from '#lib/site.js'
import { createTestDatabase, type TestDatabase } from '#lib/test/database.js'

const doc = ( text : string, src ?: string ) : RichText => ( {
	type   : 'doc',
	content: [ { type: 'paragraph', content: [ { type: 'text', text } ] }, ...( src ? [ { type: 'image', attrs: { src } } ] : [] ) ]
} )

const blank = { x: '', facebook: '', instagram: '', linkedin: '', youtube: '', whatsapp: '', github: '' }

// The public site's details and pages ( PGlite, real migrations, as the app's role ).
describe( 'site', () => {
	let t : TestDatabase
	let site : typeof import( './site' )
	let pages : typeof import( './site-pages' )
	// The runtime site.ts sees: the test database resets the module registry.
	let runtime : typeof import( '#lib/paraglide/runtime.js' )
	let image : string

	beforeAll( async() => {
		t = await createTestDatabase()
		image = ( await t.db.media.create( { data: { kind: 'image', name: 'x', mime: 'image/webp', size: 1 } } ) ).id
		await t.asApp()

		site = await import( './site' )
		pages = await import( './site-pages' )
		runtime = await import( '#lib/paraglide/runtime.js' )
	}, 60_000 )

	afterAll( async() => {
		await t?.close()
	} )

	it( 'saves the footer\'s details with blanks as nothing', async() => {
		const input : SiteSettingsInput = { tagline: 'Tools for makers', email: 'hi@acme.test', phone: '', links: { ...blank, github: 'https://github.com/acme' } }

		await site.saveSiteSetting( input )

		expect( await site.loadSiteSetting() ).toEqual( input )
		expect( await t.db.siteSetting.findFirst( { select: { phone: true, links: true } } ) ).toEqual( { phone: null, links: { github: 'https://github.com/acme' } } )
	} )

	it( 'publishes a page, its images with it', async() => {
		const body = doc( 'We keep your data safe.', `/media/${ image }` )

		expect( await pages.saveSitePage( 'privacy', body ) ).toBe( 'saved' )
		expect( await pages.saveSitePage( 'terms', doc( 'Be nice.', `/media/${ image }/thumb` ) ) ).toBe( 'saved' )

		const shared = await t.db.media.findMany( { where: { public: true }, select: { id: true } } )

		expect( shared.map( ( row ) => row.id ) ).toEqual( [ image ] )
		expect( await pages.loadSitePage( 'privacy' ) ).toMatchObject( body )
	} )

	it( 'reads a page in the visitor\'s language, else another one', async() => {
		const english = runtime.getLocale

		runtime.overwriteGetLocale( () => 'id' )
		await pages.saveSitePage( 'privacy', doc( 'Data Anda aman.' ) )
		runtime.overwriteGetLocale( english )

		// Stored documents come back normalised ( every attribute spelled out ), hence toMatchObject.
		expect( await pages.loadSitePage( 'privacy', 'id' ) ).toMatchObject( doc( 'Data Anda aman.' ) )
		expect( await pages.loadSitePage( 'privacy', 'en' ) ).toMatchObject( doc( 'We keep your data safe.', `/media/${ image }` ) )
		expect( await pages.loadSitePage( 'terms', 'id' ) ).toMatchObject( doc( 'Be nice.', `/media/${ image }/thumb` ) )
		expect( await pages.loadSitePageDraft( 'terms' ) ).not.toBeNull()
	} )

	it( 'takes a page down when it is saved empty', async() => {
		expect( await pages.saveSitePage( 'terms', { type: 'doc', content: [ { type: 'paragraph' } ] } ) ).toBe( 'removed' )
		expect( await site.writtenSitePages() ).toEqual( [ 'privacy' ] )
	} )

	it( 'hands the public site its details and pages, or null without a database', async() => {
		expect( await site.loadPublicSite() ).toEqual( {
			tagline: 'Tools for makers',
			email  : 'hi@acme.test',
			phone  : null,
			social : [ { network: 'github', label: 'GitHub', href: 'https://github.com/acme' } ],
			pages  : [ 'privacy' ]
		} )

		vi.spyOn( t.db.siteSetting, 'findFirst' ).mockRejectedValueOnce( new Error( 'down' ) )
		expect( await site.loadPublicSite() ).toBeNull()
	} )
} )
