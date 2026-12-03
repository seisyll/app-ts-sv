import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '#lib/test/database.js'

const DAY = 86_400_000

// The scheduled jobs ( PGlite, real migrations, as the app's role ).
describe( 'jobs', () => {
	let t : TestDatabase
	let jobs : typeof import( './index' )
	let catalog : typeof import( './catalog' )

	beforeAll( async() => {
		// No Redis: the lock steps aside and every run goes ahead.
		delete process.env.REDIS_URL
		t = await createTestDatabase()

		const user = await t.db.user.create( { data: { name: 'U', email: 'u@example.test' } } )
		const ago = ( days : number ) => new Date( Date.now() - days * DAY )

		await t.db.signInEvent.createMany( { data: [ 100, 91, 89, 1 ].map( ( days ) => ( { at: ago( days ), email: user.email, outcome: 'success', method: 'password' } ) ) } )
		await t.db.session.createMany( { data: [ -1, 1 ].map( ( days, index ) => ( { userId: user.id, token: `token-${ index }`, expiresAt: ago( days ) } ) ) } )
		await t.db.verification.create( { data: { identifier: 'reset-password:x', value: user.id, expiresAt: ago( 1 ) } } )

		await t.asApp()
		jobs = await import( './index' )
		catalog = await import( './catalog' )
	}, 60_000 )

	afterAll( async() => {
		await t?.close()
	} )

	const job = ( name : string ) => catalog.JOBS.find( ( candidate ) => candidate.name === name )!

	it( 'purges sign-in attempts past 90 days', async() => {
		expect( await jobs.runJob( job( 'signins.purge' ) ) ).toBe( true )
		expect( await t.db.signInEvent.count() ).toBe( 2 )
	} )

	it( 'removes expired sessions and tokens, and keeps live sessions', async() => {
		await jobs.runJob( job( 'auth.expired' ) )

		expect( await t.db.session.count() ).toBe( 1 )
		expect( await t.db.verification.count() ).toBe( 0 )
	} )

	it( 'keeps each run\'s outcome, a failure included, and says when each runs next', async() => {
		await jobs.runJob( { name: 'broken', label: () => 'Broken', schedule: '0 0 * * *', run: () => Promise.reject( new Error( 'disk full' ) ) } )

		const status = await jobs.jobStatus()
		const broken = await t.db.jobRun.findUnique( { where: { name: 'broken' } } )

		expect( status.find( ( row ) => row.name === 'signins.purge' )?.last ).toMatchObject( { ok: true, count: 2 } )
		expect( status.find( ( row ) => row.name === 'auth.expired' )?.last ).toMatchObject( { ok: true, count: 2 } )
		expect( status.every( ( row ) => row.next && Date.parse( row.next ) > Date.now() ) ).toBe( true )
		expect( broken ).toMatchObject( { ok: false, error: 'disk full' } )
	} )
} )
