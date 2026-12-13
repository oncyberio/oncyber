import { Object3D } from 'three'

import { ATLAS_EVENTS } from '@3factory/atlas/constants'

import Wrapper from './wrapper.js'

import Emitter from '@3emitter'

import Events from '@3events'

import Players from "@3factory/player"

import PipeLineMesh from '@3abstract/pipelinemesh'

import Camera from '@3camera'

import Renderer from '@3renderer'

import { APP_STATES, CANVAS, CURRENT_STATE, EDIT_MODE, IS_TOUCH, IS_VR, LOD_VRM_VISIBILITY } from '@3constants'

import { claimClicks } from '../../../events/clickClaims.js'

import { Vector3 } from 'three'

import { DEFAULT_PLAYER_AVATAR_PICTURE } from '../constants.js'

import { createNameTags } from '@features/name-tags/nameTags'

/*
 * Name tags over the players: the shared tags ( features/name-tags ), the
 * same as the lobby's, drawn as sharp distance field text in one instanced
 * draw. The username atlas still hands each player a block whose wrapper
 * carries the tag's position, visibility and opacity ( chat bubbles move
 * and fade it ); the tag itself is written here every frame from those.
 */

const MAX_TAGS = 64

const MAX_DISTANCE = Math.min( 50, LOD_VRM_VISIBILITY )

export default class InstanceUserName extends Object3D {

	constructor( atlas ){

		super()

		this.atlas = atlas

		this.onBlockDataEvent = this.onBlockData.bind(this)

		this.atlas.on(ATLAS_EVENTS.BLOCK_DATA, this.onBlockDataEvent )

		this.onBlockRemoveEvent = this.onBlockRemove.bind(this)

		this.atlas.on(ATLAS_EVENTS.REMOVE_BLOCK, this.onBlockRemoveEvent )

		this.tags = createNameTags( this, MAX_TAGS, {

			// hidden only when the camera is inside the head ( first person )
			closeFade: [ 0.8, 1.4 ],

			fallbackPhoto: DEFAULT_PLAYER_AVATAR_PICTURE,

			createMesh: ( geometry, material, occlusionMaterial ) => new PipeLineMesh( geometry, material, {

				occlusionMaterial,

				visibleOnMirror: false
			})
		})

		this.tags.mesh.matrixAutoUpdate = false

		this.shown = []

		// after the players and the camera moved, before the frame draws
		this.updateEvent = this.update.bind(this)

		Emitter.on(Events.DUSK_UPDATE, this.updateEvent)

		// a click or tap on a tag opens that person ( see onClick )
		this.stopClaiming = claimClicks( ( click ) => this.onClick( click ) )
	}

	rayDirection = new Vector3()

	/** One id per tag: the player's session, or "self" for this visitor. */
	tagId( player ){

		if( player === Players.main ) return 'self'

		return player.sessionId || player.userId || player.uuid || ''
	}

	/*
	 * Runs once per click, never per frame: finds the tag under the pointer
	 * from the positions the last frame drew. A tag hidden behind a wall
	 * doesn't count, so it can't take a tap meant for an artwork.
	 */
	onClick( click ){

		const result = this.pickFromClick( click )

		if( typeof window !== 'undefined' ) window.__nameTagPick = { result: result, count: this.tags.count, at: Date.now(), n: click?.normalized, reason: this.reason }

		return result
	}

	pickFromClick( click ){

		this.reason = 'start'

		if( EDIT_MODE || IS_VR || click == null || click.isVR || click.multitouch ) return false

		if( !this.visible || this.tags.count === 0 ) return false

		// mouse look ( pointer locked ) clicks at the centre: not a pick
		if( typeof document !== 'undefined' && document.pointerLockElement ) return false

		const camera = Camera.current

		const width = CANVAS?.clientWidth || 0

		const height = CANVAS?.clientHeight || 0

		if( camera == null || !width || !height || click.normalized == null ) return false

		this.reason = 'picking ' + width + 'x' + height + ' persp ' + !!camera.isPerspectiveCamera

		const x = ( click.normalized.x + 1 ) / 2 * width

		const y = ( click.normalized.y + 1 ) / 2 * height

		const eye = camera.getWorldPosition( this.rayDirection.clone() )

		const id = this.tags.pick( camera, x, y, width, height, IS_TOUCH ? 10 : 4, ( tag ) => {

			const direction = this.rayDirection.set( tag.x - eye.x, tag.y - eye.y, tag.z - eye.z )

			const distance = direction.length()

			if( distance < 1e-3 ) return true

			direction.divideScalar( distance )

			const hit = Camera.intersectRay?.( eye, direction )

			return !hit?.position || hit.position.distanceTo( eye ) >= distance - 0.25
		})

		if( !id ) return false

		const player = this.shown.find( ( item ) => this.tagId( item.player ) === id )?.player

		if( player == null ) return false

		Emitter.emit( Events.CUSTOM, {

			type: Events.NAME_TAG_PICKED,

			value: {

				sessionId: player.sessionId || '',

				userId: player.userId || '',

				self: player === Players.main,

				userData: {

					username: player.userData?.username || '',

					walletId: player.userData?.walletId || '',

					avatar: player.nameTagPhoto || player.userData?.avatar || '',
				},
			}
		})

		return true
	}

	onBlockRemove( block ){

		if( block.wrapper ) {

			block.wrapper = null
		}
	}

	onBlockData( blocks ){

		let i = 0

		while( i < blocks.length ) {

			const block = blocks[i]

			if( block.wrapper == null ) {

				block.wrapper = new Wrapper()
			}

			i++
		}
	}

	update(){

		const tags = this.tags

		tags.begin()

		const camera = Camera.current

		// Looking at an artwork's details, the art is the subject: no tags
		// over it, the visitor's own included.
		const viewingArt =
			CURRENT_STATE === APP_STATES.TRANSITION ||
			CURRENT_STATE === APP_STATES.EXPOSITION

		if( !this.visible || camera == null || viewingArt ) {

			tags.end( camera || Camera.mainCamera, 0 )

			return
		}

		const main = Players.main?.position

		const shown = this.shown

		shown.length = 0

		for( const player of Players.instances ) {

			const wrapper = player.username?.wrapper

			const position = wrapper?.position

			if( !player.visible || !wrapper?.visible || position == null ) continue

			let distance = 0

			if( main && !wrapper.ignoreLOD ) {

				distance = Math.hypot( position.x - main.x, position.y - main.y, position.z - main.z )

				if( distance >= MAX_DISTANCE ) continue
			}

			shown.push( { player, wrapper, distance } )
		}

		// a full space keeps the nearest
		if( shown.length > MAX_TAGS ) shown.sort( ( a, b ) => a.distance - b.distance )

		for( const { player, wrapper } of shown ) {

			const photo = player.nameTagTextOnly ? "" : ( player.nameTagPhoto || DEFAULT_PLAYER_AVATAR_PICTURE )

			tags.show(

				this.tagId( player ),

				player.userData?.username || "",

				photo,

				wrapper.position.x,

				wrapper.position.y,

				wrapper.position.z,

				false,

				wrapper.opacity ?? 1
			)
		}

		// in VR there is no single screen to keep a size on: world size
		const presenting = Renderer.xr?.isPresenting === true

		tags.end( camera, presenting ? 0 : ( CANVAS?.clientHeight || 0 ) )
	}

	dispose(){

		this.atlas.off(ATLAS_EVENTS.BLOCK_DATA, this.onBlockDataEvent )

		this.atlas.off(ATLAS_EVENTS.REMOVE_BLOCK, this.onBlockRemoveEvent )

		Emitter.off(Events.DUSK_UPDATE, this.updateEvent )

		this.stopClaiming?.()

		this.tags.dispose()
	}
}
