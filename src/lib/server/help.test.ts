import { describe, expect, it } from 'vitest'
import { helpAvailable, helpEntry } from '#lib/help/index.js'
import { getLocale, overwriteGetLocale } from '#lib/paraglide/runtime.js'
import { helpArticle, helpList } from './help'

// The help centre, in a build that ships every module. No database: the build alone decides
// what's on.
describe( 'help', () => {
	it( 'lists what the workspace has on, with each article\'s title and opening words', async() => {
		const all = await helpList()

		expect( all.map( ( article ) => article.id ) ).toEqual( [ 'invite-people', 'email-setup', 'sign-in-protection' ] )
		expect( all[ 0 ] ).toMatchObject( { category: 'people', title: 'Adding people to your workspace' } )
		expect( all[ 0 ].summary ).toMatch( /^Admins add people from Users,/ )
	} )

	it( 'renders an article to HTML, in the reader\'s language', async() => {
		const english = getLocale

		const article = await helpArticle( 'email-setup' )

		overwriteGetLocale( () => 'id' )
		const indonesian = await helpArticle( 'email-setup' )
		overwriteGetLocale( english )

		expect( article?.title ).toBe( 'Setting up email' )
		expect( article?.html ).toContain( '<h2>Connect a mail server</h2>' )
		expect( indonesian?.title ).toBe( 'Menyiapkan email' )
	} )

	it( 'has nothing for an unknown article', async() => {
		expect( await helpArticle( 'nope' ) ).toBeNull()
	} )

	it( 'hides an article whose module is off', () => {
		expect( helpAvailable( helpEntry( 'email-setup' ), [ 'users', 'captcha' ] ) ).toBe( false )
		expect( helpAvailable( helpEntry( 'email-setup' ), [ 'mail' ] ) ).toBe( true )
		expect( helpAvailable( helpEntry( 'nope' ) ) ).toBe( false )
	} )
} )
