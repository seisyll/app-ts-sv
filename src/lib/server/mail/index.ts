import { symmetricDecrypt, symmetricEncrypt } from 'better-auth/crypto'
import nodemailer from 'nodemailer'
import { dev } from '$app/env'
import { mediaIdsIn, parseRichText } from '#lib/editor/document.js'
import type { MailSettingsInput, MailTemplateInput } from '#lib/mail.js'
import { m } from '#lib/paraglide/messages.js'
import { getLocale } from '#lib/paraglide/runtime.js'
import { db, ONE_ROW } from '#lib/server/db/index.js'
import { moduleActive } from '#lib/server/modules.js'
import type { MailSetting } from '#lib/server/db/generated/client.js'
import { appUrl } from '#lib/server/url.js'
import { workspaceName } from '#lib/server/workspace.js'
import { record } from './outbox'
import { defaultMailContent, MAIL_TEMPLATES, renderMail, type MailContent, type MailTemplateKey } from './templates'

export { defaultMailContent, isMailTemplateKey, MAIL_TEMPLATE_KEYS, MAIL_TEMPLATES, mailVariables, renderMail, sampleMailValues, type MailTemplateKey } from './templates'

/* ―― » Outgoing mail through the WORKSPACE's own SMTP server ( Settings → Mail ); there is no
        deployment-wide fallback. Without one, mail is "not set up": features that need it
        hide ( forgot password ) or ask for something else ( a password instead of an
        invite ) — except in dev, where everything goes to the outbox ( /hello/mail ).

        ponytail: one SMTP connection per email, sent inside the request that caused it. A
        queue with retries ( and pooled connections ) when volume or slow servers matter. */

// The workspace has no mail server ( and this isn't dev ).
export class MailNotConfiguredError extends Error {
	constructor() {
		super( m.mail_not_configured() )
	}
}

export type MailRecipient = { email : string, name ?: string | null }

// The settings form's view: never the password, only whether one is stored.
export type MailSettingsView = Omit<MailSettingsInput, 'password'> & { hasPassword : boolean }

// BETTER_AUTH_SECRET encrypts stored SMTP passwords; auth refuses to start without it.
// Rotating it makes them unreadable: re-enter the password in Settings → Mail.
const key = () => process.env.BETTER_AUTH_SECRET ?? ''

export async function loadMailSettings() : Promise<MailSettingsView | null> {
	const setting = await db.mailSetting.findFirst()

	return setting && {
		host       : setting.host,
		port       : setting.port,
		security   : setting.security as MailSettingsInput[ 'security' ],
		username   : setting.username ?? '',
		fromName   : setting.fromName,
		fromEmail  : setting.fromEmail,
		hasPassword: !!setting.password
	}
}

export async function saveMailSettings( input : MailSettingsInput ) : Promise<void> {
	const { password, ...rest } = input
	const data = {
		...rest,
		username: input.username || null,
		// Blank keeps the stored password; no username means no login at all.
		...( !input.username ? { password: null } : password ? { password: await symmetricEncrypt( { key: key(), data: password } ) } : {} )
	}

	await db.mailSetting.upsert( { where: ONE_ROW, create: { ...ONE_ROW, ...data }, update: data } )
}

// Can this workspace send mail? Needs the module; then always in dev ( the outbox takes it ),
// otherwise once a mail server is set up.
export async function mailReady() : Promise<boolean> {
	if ( !MODULES.mail || !await moduleActive( 'mail' ) )
		return false

	return dev || !!( await db.mailSetting.findFirst( { select: { id: true } } ) )
}

// The workspace's wording for an email in the current language, or null for the default.
export async function loadMailTemplate( key : MailTemplateKey ) : Promise<MailContent | null> {
	const row = await db.mailTemplate.findFirst( { where: { key, locale: getLocale() }, select: { subject: true, body: true } } )
	// Stored documents were valid when saved; one the schema has since outgrown reads as the default.
	const body = row && parseRichText( row.body )

	return row && body ? { subject: row.subject, body } : null
}

/* ―― » Save the wording in the current language. Its images go public with it, in the same
        transaction: a recipient has no session to fetch them with ( the logo's rule,
        src/lib/server/brand.ts ). Each must be an image in the library —
        false when one isn't, and nothing is written. An image taken out later stays public:
        it may be in use elsewhere, and in emails already sent. */
export async function saveMailTemplate( key : MailTemplateKey, input : MailTemplateInput ) : Promise<boolean> {
	const ids = mediaIdsIn( input.body )

	if ( ids.length && ( !MODULES.media || await db.media.count( { where: { id: { in: ids }, kind: 'image' } } ) !== ids.length ) )
		return false

	const locale = getLocale()
	await db.$transaction( async( tx ) => {
		await tx.media.updateMany( { where: { id: { in: ids } }, data: { public: true } } )
		await tx.mailTemplate.upsert( {
			where : { key_locale: { key, locale } },
			create: { key, locale, ...input },
			update: input
		} )
	} )

	return true
}

// Back to the default ( in the current language ).
export async function resetMailTemplate( key : MailTemplateKey ) : Promise<void> {
	await db.mailTemplate.deleteMany( { where: { key, locale: getLocale() } } )
}

// Which emails this workspace has reworded, in the current language.
export async function customisedMailTemplates() : Promise<Set<string>> {
	const rows = await db.mailTemplate.findMany( { where: { locale: getLocale() }, select: { key: true } } )

	return new Set( rows.map( ( row ) => row.key ) )
}

/* ―― » Send one email from the catalog, worded the workspace's way. `name` and `workspace`
        are filled in for every email. Throws when the server refuses, or with
        MailNotConfiguredError — callers that must not fail ( notifications, password
        resets ) catch it. */
export async function sendMail( { to, template, values = {} } : { to : MailRecipient, template : MailTemplateKey, values ?: Record<string, string> } ) : Promise<void> {
	if ( !MODULES.mail || !await moduleActive( 'mail' ) )
		throw new MailNotConfiguredError()

	const [ setting, content ] = await Promise.all( [ db.mailSetting.findFirst(), MAIL_TEMPLATES[ template ].editable ? loadMailTemplate( template ) : null ] )
	const mail = renderMail( template, {
		content: content ?? defaultMailContent( template ),
		values : { name: to.name ?? '', workspace: workspaceName(), ...values },
		baseUrl: appUrl()
	} )

	if ( dev )
		record( { workspace: workspaceName(), to: to.email, ...mail, sent: !!setting } )

	if ( !setting ) {
		if ( dev )
			return

		throw new MailNotConfiguredError()
	}

	await ( await transport( setting ) ).sendMail( {
		from: { name: setting.fromName, address: setting.fromEmail },
		to  : { name: to.name ?? '', address: to.email },
		...mail
	} )
}

async function transport( setting : MailSetting ) {
	return nodemailer.createTransport( {
		host      : setting.host,
		port      : setting.port,
		secure    : setting.security === 'tls',
		requireTLS: setting.security === 'starttls',
		ignoreTLS : setting.security === 'none',
		auth      : setting.username ? { user: setting.username, pass: setting.password ? await symmetricDecrypt( { key: key(), data: setting.password } ) : '' } : undefined,

		connectionTimeout: 10_000,
		greetingTimeout  : 10_000,
		socketTimeout    : 20_000
	} )
}
