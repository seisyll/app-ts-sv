import { error, redirect } from '@sveltejs/kit'
import type { Handle } from '@sveltejs/kit/hooks'
import { moduleDefinition, routeIsUnder, routeOwner } from '#config/modules.js'
import { BUILT_MODULES, isBuilt, type ModuleId } from '#lib/modules.js'

/* ―― » Modules for this deployment: what the build ships ( config/modules.ts; a client config
        that leaves out a module another one requires fails the build ). Off in the build, a
        module's routes are 404 stubs and `MODULES.<id>` guards drop its code. */
export async function activeModules() : Promise<ModuleId[]> {
	return BUILT_MODULES
}

export const moduleActive = async( id : ModuleId ) : Promise<boolean> => ( await activeModules() ).includes( id )

// A page or endpoint the module doesn't own but can't work without it.
export async function requireModule( id : ModuleId ) : Promise<void> {
	if ( !await moduleActive( id ) )
		error( 404, 'Not found' )
}

/* ―― » A route of a module the build leaves out: 404, or the module's whenOff. The build's
        stubs ( config/vite.ts ) answer the same through a load function, but a route that
        is only a page component has none, and its stub renders nothing: this catches it.
        The playground goes by the build's stubs alone. */
export const handleModules : Handle = async( { event, resolve } ) => {
	const owner = routeOwner( event.route.id )

	if ( owner && !routeIsUnder( event.route.id!, '/(dev)' ) && !isBuilt( owner ) ) {
		const whenOff = moduleDefinition( owner ).whenOff

		if ( whenOff )
			redirect( 307, whenOff )

		error( 404, 'Not found' )
	}

	return resolve( event )
}
