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
 * @param { ( click: any, peek?: boolean ) => boolean } claim true when it took
 * the click; with `peek` it only says whether it would, and does nothing
 * @returns { () => void } stops claiming
 */
export function claimClicks( claim ){

	claims.add( claim )

	return () => claims.delete( claim )
}

/** True when a claim took this click: then nothing else gets it. */
export function clickClaimed( click ){

	return ask( click, false )
}

/**
 * Would a claim take a click where the mouse just went down? A space takes
 * the mouse on that press ( pointer lock ), and from then on a click comes
 * from the centre of the screen: a press on a name tag has to leave the
 * mouse free, or the tag can never be clicked.
 * @param { MouseEvent } [ press ]
 * @param { Element } [ canvas ]
 */
export function pressClaimed( press, canvas ){

	const click = clickAt( press, canvas )

	return !!click && ask( click, true )
}

/**
 * Offers the claims a click the engine doesn't hear: while the mouse is
 * free, a layer of HTML ( web pages in the scene ) lies over the canvas and
 * gets the mouse instead. True when a claim took it.
 * @param { MouseEvent } event
 * @param { Element } [ canvas ]
 */
export function offerClick( event, canvas ){

	const click = clickAt( event, canvas )

	return !!click && ask( click, false )
}

/** Where a mouse event is on the canvas, measured as the mediator does. */
function clickAt( event, canvas ){

	const rect = canvas?.getBoundingClientRect?.()

	if( !event || !rect?.width || !rect.height ) return null

	return {

		normalized: {

			x: ( event.clientX - rect.left ) / rect.width * 2 - 1,

			y: ( event.clientY - rect.top ) / rect.height * 2 - 1,
		}
	}
}

function ask( click, peek ){

	for( const claim of claims ) {

		try {

			if( claim( click, peek ) ) return true

		} catch( error ) {

			console.error( error )
		}
	}

	return false
}
