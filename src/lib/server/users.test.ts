import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { PageQuery } from '#lib/components/data-table/index.js'
import { createTestDatabase, type TestDatabase } from '#lib/test/database.js'

// The SMTP boundary, for an invite that can't be sent.
const smtp = vi.hoisted( () => ( { fail: null as Error | null } ) )

vi.mock( 'nodemailer', () => ( {
	default: {
		createTransport: () => ( {
			sendMail: async() => {
				if ( smtp.fail )
					throw smtp.fail
			}
		} )
	}
} ) )

// User administration on the database ( PGlite, real migrations ), through better-auth's
// admin API as a signed-in admin.
describe( 'users', () => {
	let t : TestDatabase
	let auth : ReturnType<typeof import( './auth' ).createAuth>
	let users : typeof import( './users' )
	let admin : { id : string, headers : Headers }
	let member : { id : string, headers : Headers }

	const query = ( overrides : Partial<PageQuery> = {} ) : PageQuery => ( { skip: 0, take: 10, search: '', searchBy: 'all', filters: {}, ...overrides } )

	const password = 'correct horse battery'

	// The Cookie header a browser would send back after signing in.
	async function signIn( email : string ) {
		const { headers } = await auth.api.signInEmail( { body: { email, password }, returnHeaders: true } )

		return new Headers( { cookie: headers.getSetCookie().map( ( cookie ) => cookie.split( ';' )[ 0 ] ).join( '; ' ) } )
	}

	async function signUp( name : string, role = 'member' ) {
		const email = `${ name.toLowerCase() }@example.test`

		await auth.api.signUpEmail( { body: { name, email, password } } )
		await t.asOwner()
		// Sign-up is on, so better-auth wants the email verified before a sign-in.
		const user = await t.db.user.update( { where: { email }, data: { role, emailVerified: true } } )
		await t.asApp()

		return { id: user.id, headers: await signIn( email ) }
	}

	const userIn = ( id : string ) => t.db.user.findUnique( { where: { id } } )

	beforeAll( async() => {
		Object.assign( process.env, {
			BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-42',
			BETTER_AUTH_URL   : 'http://localhost:5173',
			AUTH_SIGNUP       : 'true'
		} )

		t = await createTestDatabase()
		await t.asApp()

		auth = ( await import( './auth' ) ).createAuth( { cookies: false } )
		users = await import( './users' )

		admin = await signUp( 'Ada', 'admin' )
		member = await signUp( 'Grace' )
		await signUp( 'Linus' )
		process.env.AUTH_SIGNUP = 'false'
	}, 60_000 )

	afterAll( async() => {
		await t?.close()
	} )

	it( 'lists the users, paged with a total', async() => {
		const page = await users.listUsers( query( { take: 2 } ) )

		expect( page.total ).toBe( 3 )
		expect( page.rows ).toHaveLength( 2 )
		expect( page.rows[ 0 ] ).toMatchObject( { role: expect.any( String ), banned: false, createdAt: expect.any( String ) } )
	} )

	it( 'searches, filters by role and sorts', async() => {
		expect( ( await users.listUsers( query( { search: 'GRA' } ) ) ).rows.map( ( row ) => row.name ) ).toEqual( [ 'Grace' ] )
		expect( ( await users.listUsers( query( { filters: { role: [ 'admin' ] } } ) ) ).rows.map( ( row ) => row.name ) ).toEqual( [ 'Ada' ] )
		expect( ( await users.listUsers( query( { sort: 'name', dir: 'asc' } ) ) ).rows.map( ( row ) => row.name ) ).toEqual( [ 'Ada', 'Grace', 'Linus' ] )
	} )

	it( 'adds a user, with a role, even with sign-up off', async() => {
		await users.createUser( auth, admin.headers, { name: 'Ken', email: 'ken@example.test', password, role: 'admin' }, 'Ada' )

		const page = await users.listUsers( query( { search: 'ken' } ) )

		expect( page.rows ).toMatchObject( [ { name: 'Ken', role: 'admin' } ] )
	} )

	it( 'changes role, bans and unbans', async() => {
		await users.changeUser( auth, admin.headers, admin.id, member.id, { action: 'set-role', role: 'admin' } )
		expect( ( await userIn( member.id ) )?.role ).toBe( 'admin' )
		await users.changeUser( auth, admin.headers, admin.id, member.id, { action: 'set-role', role: 'member' } )

		await users.changeUser( auth, admin.headers, admin.id, member.id, { action: 'ban' } )
		expect( ( await userIn( member.id ) )?.banned ).toBe( true )
		expect( ( await users.listUsers( query( { filters: { status: [ 'banned' ] } } ) ) ).rows.map( ( row ) => row.name ) ).toEqual( [ 'Grace' ] )
		// Banning ends their sessions.
		expect( await auth.api.getSession( { headers: member.headers } ) ).toBeNull()

		await users.changeUser( auth, admin.headers, admin.id, member.id, { action: 'unban' } )
		expect( ( await userIn( member.id ) )?.banned ).toBe( false )
		expect( ( await users.listUsers( query( { filters: { status: [ 'active' ] } } ) ) ).total ).toBe( 4 )
	} )

	it( 'refuses changes to your own account', async() => {
		await expect( users.changeUser( auth, admin.headers, admin.id, admin.id, { action: 'set-role', role: 'member' } ) ).rejects.toMatchObject( { status: 400 } )
		await expect( users.deleteUser( auth, admin.headers, admin.id, admin.id ) ).rejects.toMatchObject( { status: 400 } )
		expect( ( await userIn( admin.id ) )?.role ).toBe( 'admin' )
	} )

	it( 'leaves a member without user permissions', async() => {
		// The ban ended Grace's earlier session.
		const headers = await signIn( 'grace@example.test' )

		await expect( users.changeUser( auth, headers, member.id, admin.id, { action: 'ban' } ) ).rejects.toThrow()
		expect( ( await userIn( admin.id ) )?.banned ).toBeFalsy()
	} )

	it( 'deletes a user', async() => {
		const linus = ( await users.listUsers( query( { search: 'linus' } ) ) ).rows[ 0 ]

		await users.deleteUser( auth, admin.headers, admin.id, linus.id )
		expect( await userIn( linus.id ) ).toBeNull()
	} )

	// No mail server yet: the invite lands in the dev outbox.
	it( 'invites someone without a password, who gets in by choosing one from the email', async() => {
		const { listOutbox } = await import( './mail/outbox' )

		await users.createUser( auth, admin.headers, { name: 'Kim', email: 'kim@example.test', password: '', role: 'member' }, 'Ada' )
		expect( ( await users.listUsers( query( { filters: { status: [ 'invited' ] } } ) ) ).rows ).toMatchObject( [ { name: 'Kim', invited: true } ] )

		const [ invite ] = listOutbox()

		expect( invite ).toMatchObject( { to: 'kim@example.test', subject: 'Ada invited you to App' } )

		const token = new URL( invite.text.match( /http\S+reset-password\S+/ )![ 0 ] ).searchParams.get( 'token' )!

		await auth.api.resetPassword( { body: { token, newPassword: password } } )

		// Signing in works ( sign-up is on: only a verified email may ) — the invite verified it.
		const headers = await signIn( 'kim@example.test' )

		expect( await auth.api.getSession( { headers } ) ).toMatchObject( { user: { email: 'kim@example.test', emailVerified: true } } )
		expect( ( await users.listUsers( query( { search: 'kim' } ) ) ).rows ).toMatchObject( [ { invited: false } ] )
	} )

	it( 'takes the account back out when the invite can\'t be sent', async() => {
		await t.asOwner()
		await t.db.mailSetting.create( { data: { host: 'smtp.example.test', port: 587, fromName: 'A', fromEmail: 'a@example.test' } } )
		await t.asApp()
		smtp.fail = new Error( 'connection refused' )

		await expect( users.createUser( auth, admin.headers, { name: 'Lee', email: 'lee@example.test', password: '', role: 'member' }, 'Ada' ) ).rejects.toThrow( 'connection refused' )
		expect( ( await users.listUsers( query( { search: 'lee' } ) ) ).total ).toBe( 0 )
	} )
} )
