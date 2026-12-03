import { APP } from '#lib/config.js'

// The workspace's name: WORKSPACE_NAME, set per deployment, else the app's ( APP.name ).
export const workspaceName = () : string => process.env.WORKSPACE_NAME?.trim() || APP.name
