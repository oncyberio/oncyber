import { Schema, type, MapSchema } from "@colyseus/schema";

import { ExtendedMapSchema } from "../../../utils/ExtendedMapSchema";

import { Player } from "./CyberPlayerState";

export class CyberState extends Schema {
    @type({ map: Player }) players = new MapSchema<Player>();

    @type("number") numOfUsers: number = 0;

    @type("int64") serverTime: number = 0;

    public extendedPlayers = new ExtendedMapSchema<Player>(this.players);
}
