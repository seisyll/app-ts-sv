import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { definePreset } from '#config/define.js'
import { MODULE_IDS, moduleDefinition, routeOwner, type ModuleId } from '#config/modules.js'
import { full } from '#config/presets/full.js'
import { resolveClient } from '#config/resolve.js'
import { modules, routeStub } from '#config/vite.js'

const THEMES = [ 'aurora', 'plain' ]

describe( 'the registry', () => {
	it( 'requires only modules it has', () => {
		for ( const id of MODULE_IDS )
			expect( MODULE_IDS ).toEqual( expect.arrayContaining( [ ...moduleDefinition( id ).requires ?? [] ] ) )
	} )

	it( 'lists every route once', () => {
		const routes = MODULE_IDS.flatMap( ( id ) => moduleDefinition( id ).routes )

		expect( new Set( routes ).size ).toBe( routes.length )
		expect( routes.every( ( route ) => route.startsWith( '/' ) && !route.endsWith( '/' ) ) ).toBe( true )
	} )

	it.each( [
		[ '/app/media', 'media' ],
		[ '/media/[id]/[[variant]]', 'media' ],
		[ '/(auth)/reset-password', 'mail' ],
		[ '/(site)', 'site' ],
		[ '/(dev)/hello/notifications', 'notifications' ],
		[ '/app/settings', undefined ],
		[ '/app/mediathek', undefined ],
		[ null, undefined ]
	] )( 'knows who owns %s', ( routeId, owner ) => {
		expect( routeOwner( routeId ) ).toBe( owner )
	} )
} )

describe( 'resolveClient', () => {
	it( 'applies presets in order, then the client, and leaves the rest off', () => {
		const media = definePreset( { modules: { media: true, users: true }, theme: 'plain' } )
		const client = resolveClient( 'acme', { extends: [ full, media ], modules: { users: false } }, THEMES )

		expect( client ).toMatchObject( { name: 'acme', theme: 'plain', modules: { media: true, users: false, site: true } } )
		expect( resolveClient( 'bare', {}, THEMES ).modules ).toEqual( Object.fromEntries( MODULE_IDS.map( ( id ) => [ id, false ] ) ) )
	} )

	it( 'refuses an unknown module, a missing requirement and a theme that isn\'t there, all at once', () => {
		expect( () => resolveClient( 'acme', { modules: { mail: true, chat: true } as unknown as Record<ModuleId, boolean>, theme: 'neon' }, THEMES ) )
			.toThrow( /unknown module "chat".*mail needs editor/ )
		expect( () => resolveClient( 'acme', { modules: { site: true }, theme: 'neon' }, THEMES ) ).toThrow( 'theme "neon"' )
	} )

	it( 'doesn\'t care about the theme without the public site', () => {
		expect( resolveClient( 'acme', { modules: { users: true }, theme: 'neon' }, THEMES ).modules.site ).toBe( false )
	} )
} )

describe( 'routeStub', () => {
	it( 'turns pages, layouts and endpoints into 404s, components into nothing', () => {
		expect( routeStub( '/x/src/routes/app/media/+page.svelte' ) ).toBe( '' )
		expect( routeStub( '/x/src/routes/app/media/+page.server.ts' ) ).toContain( 'export const load = off' )
		expect( routeStub( '/x/src/routes/api/media/+server.ts' ) ).toMatch( /error\( 404 \)[\s\S]*export const POST = off/ )
		expect( routeStub( '/x/src/routes/app/media/columns.ts' ) ).toBe( 'export {}' )
	} )

	it( 'sends people to whenOff instead', () => {
		expect( routeStub( '/x/src/routes/(site)/+layout.server.ts', '/app' ) ).toContain( 'redirect( 307, "/app" )' )
	} )

	// The site's pages are the editor's too: a site-only build must carry no TipTap.
	it( 'stubs a route inside another module\'s unless the build has both', () => {
		const load = ( on : Partial<Record<ModuleId, boolean>>, file : string ) =>
			( modules( resolveClient( 'acme', { modules: on }, THEMES ) ).load as unknown as ( id : string ) => string | undefined )( path.resolve( 'src/routes', file ) )

		expect( load( { site: true }, '(site)/[page=site_page]/+page.server.ts' ) ).toContain( 'error( 404 )' )
		expect( load( { site: true }, '(site)/+layout.server.ts' ) ).toBeUndefined()
		expect( load( { site: true, editor: true }, '(site)/[page=site_page]/+page.server.ts' ) ).toBeUndefined()
	} )
} )

// No database needed: the build decides.
describe( 'the deployment\'s modules', () => {
	it( 'are the build\'s', async() => {
		const { activeModules, moduleActive, requireModule } = await import( '#lib/server/modules.js' )

		expect( await activeModules() ).toEqual( MODULE_IDS )
		expect( await moduleActive( 'media' ) ).toBe( true )
		await expect( requireModule( 'media' ) ).resolves.toBeUndefined()
	} )

	it( 'close the routes of a module the build leaves out: 404, or its whenOff', async() => {
		vi.resetModules()
		vi.doMock( '#lib/modules.js', async( original ) => ( { ...await original<object>(), isBuilt: ( id : string ) => id !== 'media' && id !== 'site' && id !== 'notifications' } ) )

		const { handleModules } = await import( '#lib/server/modules.js' )
		const resolve = vi.fn( async() => new Response( 'ok' ) )
		const request = ( id : string ) => handleModules( { event: { route: { id } }, resolve } as never )

		try {
			await expect( request( '/app/media' ) ).rejects.toMatchObject( { status: 404 } )
			// A page component alone: its stub would render an empty page.
			await expect( request( '/app/notifications' ) ).rejects.toMatchObject( { status: 404 } )
			await expect( request( '/(site)' ) ).rejects.toMatchObject( { status: 307, location: '/app' } )
			// The playground goes by the build's stubs alone.
			expect( await ( await request( '/(dev)/hello/media' ) ).text() ).toBe( 'ok' )
			expect( await ( await request( '/app/users' ) ).text() ).toBe( 'ok' )
			expect( resolve ).toHaveBeenCalledTimes( 2 )
		} finally {
			vi.doUnmock( '#lib/modules.js' )
			vi.resetModules()
		}
	} )
} )
