import { signUpEnabled } from '#lib/server/auth.js'
import { CLIENT, MODULE_IDS } from '#lib/modules.js'
import { requirePermission } from '#lib/server/guards.js'
import { jobStatus } from '#lib/server/jobs/index.js'
import { activeModules } from '#lib/server/modules.js'
import type { PageServerLoad } from './$types'

// Admin-only: a member gets a 404, as if the page didn't exist.
export const load : PageServerLoad = async( event ) => {
	await requirePermission( event, { settings: [ 'update' ] } )

	const active = await activeModules()

	return {
		signUp : signUpEnabled(),
		client : CLIENT,
		// on: in this build; absent: not.
		modules: MODULE_IDS.map( ( id ) => ( { id, state: active.includes( id ) ? 'on' : 'absent' } as const ) ),
		// The deployment's scheduled jobs and how their last runs went.
		jobs   : await jobStatus().catch( () => null )
	}
}
