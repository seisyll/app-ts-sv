import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { parseRichText } from '#lib/editor/document.js'
import { createTestDatabase, type TestDatabase } from '#lib/test/database.js'
import { defaultMailContent, MAIL_TEMPLATE_KEYS, renderMail } from './templates'

// The SMTP boundary: what would have gone to the server.
const smtp = vi.hoisted( () => ( { options: [] as unknown[], sent: [] as Record<string, unknown>[], fail: null as Error | null } ) )

vi.mock( 'nodemailer', () => ( {
	default: {
		createTransport: ( options : unknown ) => {
			smtp.options.push( options )

			return {
				sendMail: async( mail : Record<string, unknown> ) => {
					if ( smtp.fail )
						throw smtp.fail

					smtp.sent.push( mail )
				}
			}
		}
	}
} ) )

describe( 'renderMail', () => {
	const values = { name: 'Ada', workspace: 'Acme', link: 'https://acme.test/reset?token=abc' }

	it( 'fills the subject, body and text, and ends with the button and its link', () => {
		const mail = renderMail( 'password.reset', { values, baseUrl: 'https://acme.test' } )

		expect( mail.subject ).toBe( 'Reset your Acme password' )
		expect( mail.html ).toContain( 'Hi Ada,' )
		expect( mail.html ).toContain( 'href="https://acme.test/reset?token=abc"' )
		expect( mail.html ).toContain( 'Choose a new password' )
		expect( mail.text ).toContain( 'Hi Ada,' )
		expect( mail.text ).toContain( 'Choose a new password: https://acme.test/reset?token=abc' )
	} )

	it( 'escapes values in the HTML and keeps line breaks out of the subject', () => {
		const mail = renderMail( 'notification', {
			values : { ...values, title: 'Hi\r\nBcc: someone@evil.test', body: '<script>alert(1)</script>' },
			baseUrl: 'https://acme.test'
		} )

		expect( mail.subject ).toBe( 'Hi Bcc: someone@evil.test' )
		expect( mail.html ).not.toContain( '<script>' )
		expect( mail.html ).toContain( '&lt;script&gt;' )
	} )

	it( 'renders a workspace\'s own wording, leaving unknown variables as written', () => {
		const content = { subject: '{{workspace}}: {{nope}}', body: { type: 'doc' as const, content: [ { type: 'paragraph', content: [ { type: 'text', text: 'Yo ' }, { type: 'variable', attrs: { name: 'name' } } ] } ] } }
		const mail = renderMail( 'password.reset', { content, values, baseUrl: 'https://acme.test' } )

		expect( mail.subject ).toBe( 'Acme: {{nope}}' )
		expect( mail.text ).toContain( 'Yo Ada' )
		// The button is the catalog's, whatever the body says.
		expect( mail.html ).toContain( 'Choose a new password' )
	} )

	it( 'has no button without a link', () => {
		expect( renderMail( 'mail.test', { values: { workspace: 'Acme' }, baseUrl: 'https://acme.test' } ).html ).not.toContain( '<a href' )
	} )

	it.each( MAIL_TEMPLATE_KEYS )( '%s: the default body is a valid document', ( key ) => {
		expect( parseRichText( defaultMailContent( key ).body ) ).not.toBeNull()
	} )
} )

// Settings, wording and sending on the database ( PGlite, real migrations ).
describe( 'mail', () => {
	let t : TestDatabase
	let mail : typeof import( './index' )
	let outbox : typeof import( './outbox' )
	const ids : Record<string, string> = {}

	const settings = { host: 'smtp.acme.test', port: 587, security: 'starttls' as const, username: 'robot', password: 'hunter2-hunter2', fromName: 'Acme', fromEmail: 'hello@acme.test' }

	beforeAll( async() => {
		Object.assign( process.env, { BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-42', BETTER_AUTH_URL: 'http://localhost:5173' } )

		t = await createTestDatabase()

		const media = ( kind : 'image' | 'document' ) => t.db.media.create( { data: { kind, name: 'x', mime: 'image/webp', size: 1 } } ).then( ( row ) => row.id )

		ids.ours = await media( 'image' )
		ids.pdf = await media( 'document' )
		await t.asApp()
		mail = await import( './index' )
		outbox = await import( './outbox' )
	}, 60_000 )

	afterAll( async() => {
		await t?.close()
	} )

	afterEach( () => {
		smtp.options.length = smtp.sent.length = 0
		smtp.fail = null
		outbox.clearOutbox()
	} )

	it( 'without a mail server, dev keeps the email in the outbox only', async() => {
		await mail.sendMail( { to: { email: 'ada@acme.test', name: 'Ada' }, template: 'password.reset', values: { link: 'https://acme.test/r' } } )

		expect( smtp.sent ).toEqual( [] )
		expect( outbox.listOutbox() ).toMatchObject( [ { workspace: 'App', to: 'ada@acme.test', subject: 'Reset your App password', sent: false } ] )
		expect( await mail.mailReady() ).toBe( true )
	} )

	it( 'stores the password encrypted and never hands it back', async() => {
		await mail.saveMailSettings( settings )

		const row = await t.db.mailSetting.findUniqueOrThrow( { where: t.ONE_ROW } )

		expect( row.password ).toBeTruthy()
		expect( row.password ).not.toContain( 'hunter2' )
		expect( await mail.loadMailSettings() ).toEqual( { ...settings, password: undefined, hasPassword: true } )
	} )

	it( 'keeps the stored password when the form leaves it blank, and drops it with the username', async() => {
		await mail.saveMailSettings( { ...settings, password: '', fromName: 'Acme Mail' } )
		expect( await mail.loadMailSettings() ).toMatchObject( { fromName: 'Acme Mail', hasPassword: true } )

		await mail.saveMailSettings( { ...settings, username: '', password: '' } )
		expect( await mail.loadMailSettings() ).toMatchObject( { username: '', hasPassword: false } )

		await mail.saveMailSettings( settings )
	} )

	it( 'sends through the workspace\'s server, with the password decrypted', async() => {
		await mail.sendMail( { to: { email: 'ada@acme.test', name: 'Ada' }, template: 'mail.test' } )

		expect( smtp.options ).toMatchObject( [ { host: 'smtp.acme.test', port: 587, secure: false, requireTLS: true, auth: { user: 'robot', pass: 'hunter2-hunter2' } } ] )
		expect( smtp.sent ).toMatchObject( [ { from: { name: 'Acme', address: 'hello@acme.test' }, to: { name: 'Ada', address: 'ada@acme.test' }, subject: 'Test email from App' } ] )
		expect( outbox.listOutbox() ).toMatchObject( [ { sent: true } ] )
	} )

	it( 'passes on the server\'s refusal', async() => {
		smtp.fail = new Error( '535 Authentication failed' )

		await expect( mail.sendMail( { to: { email: 'ada@acme.test' }, template: 'mail.test' } ) ).rejects.toThrow( '535' )
	} )

	it( 'uses the workspace\'s wording in the current language, until reset', async() => {
		const body = { type: 'doc' as const, content: [ { type: 'paragraph', content: [ { type: 'text', text: 'Custom words for ' }, { type: 'variable', attrs: { name: 'name' } } ] } ] }

		await mail.saveMailTemplate( 'password.reset', { subject: 'New password for {{workspace}}', body } )
		expect( await mail.customisedMailTemplates() ).toEqual( new Set( [ 'password.reset' ] ) )

		await mail.sendMail( { to: { email: 'ada@acme.test', name: 'Ada' }, template: 'password.reset', values: { link: 'https://acme.test/r' } } )
		expect( smtp.sent ).toMatchObject( [ { subject: 'New password for App', text: expect.stringContaining( 'Custom words for Ada' ) } ] )

		await mail.resetMailTemplate( 'password.reset' )
		expect( await mail.loadMailTemplate( 'password.reset' ) ).toBeNull()
	} )

	it( 'refuses a file that isn\'t an image, writing nothing', async() => {
		const withImage = ( src : string ) => ( { subject: 'Hi', body: { type: 'doc' as const, content: [ { type: 'paragraph', content: [ { type: 'text', text: 'Look' } ] }, { type: 'image', attrs: { src } } ] } } )
		const shared = () => t.db.media.findMany( { where: { public: true }, select: { id: true } } ).then( ( rows ) => rows.map( ( row ) => row.id ) )

		expect( await mail.saveMailTemplate( 'user.invite', withImage( `/media/${ crypto.randomUUID() }` ) ) ).toBe( false )
		expect( await mail.saveMailTemplate( 'user.invite', withImage( `/media/${ ids.pdf }` ) ) ).toBe( false )
		expect( await mail.loadMailTemplate( 'user.invite' ) ).toBeNull()
		expect( await shared() ).toEqual( [] )

		// The image ( the thumbnail too ) goes public with the wording, no other file.
		expect( await mail.saveMailTemplate( 'user.invite', withImage( `/media/${ ids.ours }/thumb` ) ) ).toBe( true )
		expect( await mail.loadMailTemplate( 'user.invite' ) ).toMatchObject( withImage( `/media/${ ids.ours }/thumb` ) )
		expect( await shared() ).toEqual( [ ids.ours ] )

		// And the email points a recipient at it on the app's origin.
		await mail.sendMail( { to: { email: 'ada@acme.test' }, template: 'user.invite', values: { link: 'https://acme.test/r' } } )
		expect( smtp.sent ).toMatchObject( [ { html: expect.stringContaining( `src="http://localhost:5173/media/${ ids.ours }/thumb"` ) } ] )
	} )

	it( 'links to BETTER_AUTH_URL outside a request', async() => {
		expect( ( await import( '#lib/server/url.js' ) ).appUrl( '/reset-password?token=x' ) ).toBe( 'http://localhost:5173/reset-password?token=x' )
	} )
} )
