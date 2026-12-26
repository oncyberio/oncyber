-- Diagnostic signal: expected fallbacks vs network/queue bottlenecks.
SELECT properties.game AS game, properties.release AS release,
  properties.gameBuild AS build, properties.device AS device, properties.directPolicy AS policy,
  count() AS windows,
  sum(toFloat64OrZero(toString(properties.fallback_policy))) AS intentional_room,
  sum(toFloat64OrZero(toString(properties.fallback_spectator))) AS spectator,
  sum(toFloat64OrZero(toString(properties.fallback_reliableOrder))) AS ordering,
  sum(toFloat64OrZero(toString(properties.fallback_noPeer))) AS no_peer,
  sum(toFloat64OrZero(toString(properties.fallback_notReady))) AS not_ready,
  sum(toFloat64OrZero(toString(properties.fallback_encoding))) AS encoding,
  sum(toFloat64OrZero(toString(properties.fallback_sendFailed))) AS send_failed,
  round(100 * sum(toFloat64OrZero(toString(properties.peerReadyMs))) / nullIf(sum(toFloat64OrZero(toString(properties.peerObservedMs))), 0), 2) AS ready_peer_pct,
  round(100 * sum(toFloat64OrZero(toString(properties.peerSlowMs))) / nullIf(sum(toFloat64OrZero(toString(properties.peerObservedMs))), 0), 2) AS slow_peer_pct,
  round(100 * sum(toFloat64OrZero(toString(properties.peerBufferedMs))) / nullIf(sum(toFloat64OrZero(toString(properties.peerObservedMs))), 0), 2) AS buffered_peer_pct,
  round(100 * sum(toFloat64OrZero(toString(properties.peerUnavailableMs))) / nullIf(sum(toFloat64OrZero(toString(properties.peerObservedMs))), 0), 2) AS unavailable_peer_pct,
  max(toFloat64OrZero(toString(properties.peakPeerBufferedBytes))) AS peak_buffer_bytes,
  sum(toFloat64OrZero(toString(properties.peerResets))) AS peer_resets,
  sum(toFloat64OrZero(toString(properties.localDropped))) AS local_rate_drops,
  sum(toFloat64OrZero(toString(properties.remoteDropped))) AS server_rate_drops,
  sum(toFloat64OrZero(toString(properties.peerStatsStalled))) AS pending_stats_windows
FROM events
WHERE event = 'game health' AND properties.kind = 'transport'
  AND toFloat64OrZero(toString(properties.transportSchema)) = 1
  AND properties.gameEnvironment = 'dev'
  AND timestamp >= now() - INTERVAL 28 DAY
GROUP BY game, release, build, device, policy
ORDER BY windows DESC LIMIT 500
