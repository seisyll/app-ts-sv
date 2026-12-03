import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createTestDatabase, type TestDatabase } from '#lib/test/database.js'

// better-auth end to end on the app's database ( PGlite, real migrations ).
describe( 'auth', () => {
	let t : TestDatabase
	let auth : ReturnType<typeof import( './auth' ).createAuth>
	let closedAuth : typeof auth

	beforeAll( async() => {
		Object.assign( process.env, {
			BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-42',
			BETTER_AUTH_URL   : 'http://localhost:5173'
		} )

		t = await createTestDatabase()
		await t.asApp()

		const { createAuth } = await import( './auth' )

		process.env.AUTH_SIGNUP = 'true'
		auth = createAuth( { cookies: false } )
		process.env.AUTH_SIGNUP = 'false'
		closedAuth = createAuth( { cookies: false } )
	}, 60_000 )

	afterAll( async() => {
		await t?.close()
	} )

	const ada = { name: 'Ada', email: 'ada@example.test', password: 'correct horse battery' }

	// Sign in and return the Cookie header a browser would send back.
	async function signIn( email : string, password : string ) {
		const { headers } = await auth.api.signInEmail( { body: { email, password }, returnHeaders: true } )

		return headers.getSetCookie().map( ( cookie ) => cookie.split( ';' )[ 0 ] ).join( '; ' )
	}

	it( 'refuses sign-up unless it is turned on', async() => {
		await expect( closedAuth.api.signUpEmail( { body: ada } ) ).rejects.toThrow()
	} )

	// No mail server set up: verification emails land in the dev outbox.
	const outbox = () => import( './mail/outbox' )
	const linkIn = ( text : string ) => new URL( text.match( /http\S+verify-email\S+/ )![ 0 ] ).searchParams.get( 'token' )!

	it( 'signs a user up, with a hashed password and the default role', async() => {
		const { clearOutbox, listOutbox } = await outbox()

		clearOutbox()

		const result = await auth.api.signUpEmail( { body: ada } )
		const user = await t.db.user.findFirstOrThrow( { where: { email: ada.email }, include: { accounts: true } } )

		expect( user ).toMatchObject( { role: 'member', emailVerified: false } )
		expect( user.accounts[ 0 ].password ).not.toContain( ada.password )
		// No session until the email is verified; the link is on its way.
		expect( result.token ).toBeNull()
		await vi.waitFor( () => expect( listOutbox() ).toMatchObject( [ { to: ada.email, subject: 'Confirm your email for App' } ] ) )
	} )

	it( 'refuses to sign in until the email is verified, and sends a fresh link instead', async() => {
		const { listOutbox } = await outbox()

		await expect( signIn( ada.email, ada.password ) ).rejects.toMatchObject( { body: { code: 'EMAIL_NOT_VERIFIED' } } )
		await vi.waitFor( () => expect( listOutbox() ).toHaveLength( 2 ) )

		await auth.api.verifyEmail( { query: { token: linkIn( listOutbox()[ 0 ].text ) } } )

		expect( ( await t.db.user.findFirstOrThrow( { where: { email: ada.email } } ) ).emailVerified ).toBe( true )
	} )

	it( 'signs in with the right password only', async() => {
		expect( await signIn( ada.email, ada.password ) ).toMatch( /session_token=/ )
		await expect( signIn( ada.email, 'wrong password!!' ) ).rejects.toThrow()
	} )

	it( 'finds the session by its cookie', async() => {
		const headers = new Headers( { cookie: await signIn( ada.email, ada.password ) } )

		expect( ( await auth.api.getSession( { headers } ) )?.user.email ).toBe( ada.email )
	} )

	it( 'ends the session on sign-out', async() => {
		const headers = new Headers( { cookie: await signIn( ada.email, ada.password ) } )

		await auth.api.signOut( { headers } )

		expect( await auth.api.getSession( { headers } ) ).toBeNull()
	} )
} )
