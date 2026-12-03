import { error } from '@sveltejs/kit'
import { BUILT_MODULES, type ModuleId } from '#lib/modules.js'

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
