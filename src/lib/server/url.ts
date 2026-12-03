import { getRequestEvent } from '$app/server'

// Links that leave the app ( emails ) point at the site's public URL, BETTER_AUTH_URL
// ( required in production ), never at the Host a request claims: whoever sends the request
// picks that, and a password-reset link would carry its token to them. Without it ( dev ):
// the site the request came to.
export function appUrl( path = '/' ) : string {
	let origin = process.env.BETTER_AUTH_URL

	if ( !origin ) {
		try {
			origin = getRequestEvent().url.origin
		} catch {
			origin = 'http://localhost:5173'
		}
	}

	return new URL( path, origin ).href
}
