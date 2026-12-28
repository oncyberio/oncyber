-- Observed client traffic rates, not provider egress or a bill.
SELECT properties.game AS game, properties.release AS release,
  properties.gameBuild AS build, properties.device AS device,
  properties.directPolicy AS policy, count() AS windows,
  uniqExact(distinct_id) AS sampled_dev_visits,
  round(sum(toFloat64OrZero(toString(properties.windowMs))) / 3600000, 3) AS observed_hours,
  sum(toFloat64OrZero(toString(properties.peerStatsSamples))) AS rtc_stats_samples,
  sum(toFloat64OrZero(toString(properties.peerStatsUnavailable))) AS unavailable_stats,
  sum(toFloat64OrZero(toString(properties.peerStatsUnobserved))) AS unobserved_links,
  round(sum(toFloat64OrZero(toString(properties.roomMatchReceivedBytes))) / 1000000 / nullIf(sum(toFloat64OrZero(toString(properties.windowMs))) / 3600000, 0), 2) AS room_match_rx_MB_per_hour,
  round(sum(toFloat64OrZero(toString(properties.roomPhysicsReceivedBytes))) / 1000000 / nullIf(sum(toFloat64OrZero(toString(properties.windowMs))) / 3600000, 0), 2) AS room_physics_rx_MB_per_hour,
  round(sum(toFloat64OrZero(toString(properties.roomLegacyReceivedBytes))) / 1000000 / nullIf(sum(toFloat64OrZero(toString(properties.windowMs))) / 3600000, 0), 2) AS room_legacy_rx_MB_per_hour,
  round(sum(toFloat64OrZero(toString(properties.matchDirectSentBytes))) / 1000000 / nullIf(sum(toFloat64OrZero(toString(properties.windowMs))) / 3600000, 0), 2) AS match_direct_tx_MB_per_hour,
  round(sum(toFloat64OrZero(toString(properties.matchTurnSentBytes))) / 1000000 / nullIf(sum(toFloat64OrZero(toString(properties.windowMs))) / 3600000, 0), 2) AS match_turn_tx_MB_per_hour,
  round(sum(toFloat64OrZero(toString(properties.matchUnknownSentBytes))) / 1000000 / nullIf(sum(toFloat64OrZero(toString(properties.windowMs))) / 3600000, 0), 2) AS match_unknown_tx_MB_per_hour,
  round(sum(toFloat64OrZero(toString(properties.voiceDirectSentBytes))) / 1000000 / nullIf(sum(toFloat64OrZero(toString(properties.windowMs))) / 3600000, 0), 2) AS voice_direct_tx_MB_per_hour,
  round(sum(toFloat64OrZero(toString(properties.voiceTurnSentBytes))) / 1000000 / nullIf(sum(toFloat64OrZero(toString(properties.windowMs))) / 3600000, 0), 2) AS voice_turn_tx_MB_per_hour,
  round(sum(toFloat64OrZero(toString(properties.voiceUnknownSentBytes))) / 1000000 / nullIf(sum(toFloat64OrZero(toString(properties.windowMs))) / 3600000, 0), 2) AS voice_unknown_tx_MB_per_hour
FROM events
WHERE event = 'game health' AND properties.kind = 'transport'
  AND toFloat64OrZero(toString(properties.transportSchema)) = 1
  AND properties.gameEnvironment = 'dev'
  AND timestamp >= now() - INTERVAL 28 DAY
  AND (toFloat64OrZero(toString(properties.peakPeers)) >= 2 OR toFloat64OrZero(toString(properties.peakMatchSeats)) >= 2)
GROUP BY game, release, build, device, policy
ORDER BY windows DESC LIMIT 500
