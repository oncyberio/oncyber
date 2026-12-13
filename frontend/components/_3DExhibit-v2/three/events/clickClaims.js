/*
 * Lets something drawn in the scene take a click or tap before the rest of
 * the space sees it ( name tags over the players: a tap on one opens that
 * person's profile, and must not also move the visitor or open the artwork
 * behind it ). A claim runs once per click, never per frame.
 */

/**
 * Window event for a click or tap on a name tag; detail: { sessionId,
 * userId, self, userData }. A window event, so the UI needs no engine import.
 */
export const NAME_TAG_PICKED = 'oncyber:name-tag-picked'

const claims = new Set()

/**
 * @param { ( click: any ) => boolean } claim true when it took the click
 * @returns { () => void } stops claiming
 */
export function claimClicks( claim ){

	claims.add( claim )

	return () => claims.delete( claim )
}

/** True when a claim took this click: then nothing else gets it. */
export function clickClaimed( click ){

	for( const claim of claims ) {

		try {

			if( claim( click ) ) return true

		} catch( error ) {

			console.error( error )
		}
	}

	return false
}
