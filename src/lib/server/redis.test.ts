import { afterAll, describe, expect, it, vi } from 'vitest'

describe( 'redis, unset', () => {
	it( 'answers null and allows everything: the caller carries on', async() => {
		vi.stubEnv( 'REDIS_URL', '' )
		vi.resetModules()

		const { clear, hit, peek, rateLimit, redis } = await import( './redis' )

		expect( redis() ).toBeNull()
		expect( await hit( 'k', 1_000 ) ).toBeNull()
		expect( await peek( 'k' ) ).toBeNull()
		await expect( clear( 'k' ) ).resolves.toBeUndefined()
		expect( await rateLimit( 'k', 0, 1_000 ) ).toEqual( { allowed: true, retryAfterMs: 0 } )
		vi.unstubAllEnvs()
	}, 30_000 )
} )

describe( 'redis, per deployment', () => {
	it( 'puts every key behind the deployment\'s host', async() => {
		vi.stubEnv( 'REDIS_URL', 'redis://127.0.0.1:1' )
		vi.stubEnv( 'BETTER_AUTH_URL', 'https://acme.example.test' )
		vi.resetModules()
		vi.doMock( 'ioredis', () => ( {
			Redis: class {
				constructor( public url : string, public options : { keyPrefix ?: string } ) {}
				on() {
					return this
				}
				connect = async() => {}
			}
		} ) )

		try {
			const { redis } = await import( './redis' )

			expect( ( redis() as unknown as { options : { keyPrefix ?: string } } ).options.keyPrefix ).toBe( 'acme.example.test:' )
		} finally {
			vi.doUnmock( 'ioredis' )
			vi.unstubAllEnvs()
		}
	}, 30_000 )
} )

// Against a real server when there is one ( docker-compose.dev.yml ). Both tests import the
// module cold ( it pulls in the database client ), slow while other files run: long timeouts.
describe.runIf( process.env.REDIS_URL )( 'redis, live', () => {
	const key = `test:${ crypto.randomUUID() }`
	let module : typeof import( './redis' )

	afterAll( async() => {
		await module?.clear( key )
		module?.redis()?.disconnect()
	} )

	it( 'counts in a fixed window, peeks, clears and rate-limits', async() => {
		vi.resetModules()
		module = await import( './redis' )
		await vi.waitFor( () => expect( module.redis()?.status ).toBe( 'ready' ), { timeout: 5_000 } )

		expect( await module.hit( key, 60_000 ) ).toMatchObject( { count: 1 } )
		const second = await module.hit( key, 60_000 )

		expect( second?.count ).toBe( 2 )
		expect( second?.ttlMs ).toBeGreaterThan( 50_000 )
		expect( await module.peek( key ) ).toMatchObject( { count: 2 } )
		expect( ( await module.rateLimit( key, 2, 60_000 ) ).allowed ).toBe( false )

		await module.clear( key )
		expect( await module.peek( key ) ).toEqual( { count: 0, ttlMs: 0 } )
	}, 30_000 )
} )
