import { afterEach, describe, expect, it, vi } from 'vitest'
import { appUrl } from './url'

// A request whose Host ( or X-Forwarded-Host ) someone else picked.
vi.mock( '$app/server', () => ( { getRequestEvent: () => ( { url: new URL( 'https://evil.test/anything' ) } ) } ) )

describe( 'appUrl', () => {
	afterEach( () => {
		vi.unstubAllEnvs()
	} )

	it( 'links to BETTER_AUTH_URL, never to the host a request claims', () => {
		vi.stubEnv( 'BETTER_AUTH_URL', 'https://acme.test' )

		expect( appUrl( '/reset-password?token=x' ) ).toBe( 'https://acme.test/reset-password?token=x' )
	} )

	it( 'falls back to the request\'s site without it ( dev )', () => {
		vi.stubEnv( 'BETTER_AUTH_URL', '' )

		expect( appUrl( '/app' ) ).toBe( 'https://evil.test/app' )
	} )
} )
