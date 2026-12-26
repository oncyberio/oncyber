-- Noncanonical diagnostic: compare like cohorts, with sample counts.
SELECT
  properties.game AS game, properties.release AS release,
  properties.gameBuild AS build, properties.device AS device,
  properties.roomType AS room_type, properties.directPolicy AS policy,
  multiIf(toFloat64OrZero(toString(properties.peakMatchSeats)) <= 1, '0-1',
          toFloat64OrZero(toString(properties.peakMatchSeats)) <= 4, '2-4', '5-8+') AS seats,
  count() AS windows, uniqExact(distinct_id) AS sampled_dev_visits,
  sum(toFloat64OrZero(toString(properties.probeSamples))) AS probe_samples,
  sum(toFloat64OrZero(toString(properties.roomProbeSamples))) AS room_probe_samples,
  quantileExact(0.5)(toFloat64OrNull(toString(properties.peerRttP95Ms))) AS median_peer_window_p95_ms,
  quantileExact(0.5)(toFloat64OrNull(toString(properties.peerJitterP95Ms))) AS median_peer_window_jitter_p95_ms,
  quantileExact(0.5)(toFloat64OrNull(toString(properties.roomRttP95Ms))) AS median_room_window_p95_ms,
  sum(toFloat64OrZero(toString(properties.probeMisses))) AS missed_probes,
  sum(toFloat64OrZero(toString(properties.poseIntervals))) AS pose_samples,
  round(100 * sum(toFloat64OrZero(toString(properties.poseLateIntervals))) /
      nullIf(sum(toFloat64OrZero(toString(properties.poseIntervals))), 0), 2) AS late_pose_pct,
  sum(toFloat64OrZero(toString(properties.frameSamples))) AS frame_samples,
  quantileExact(0.5)(toFloat64OrNull(toString(properties.frameP95Ms))) AS median_frame_window_p95_ms,
  countIf(toFloat64OrNull(toString(properties.frameP95Ms)) > 33
      AND toFloat64OrNull(toString(properties.peerRttP95Ms)) <= 150) AS slow_frames_only_windows,
  countIf(toFloat64OrNull(toString(properties.frameP95Ms)) <= 33
      AND toFloat64OrNull(toString(properties.peerRttP95Ms)) > 150) AS slow_peer_only_windows,
  countIf(toFloat64OrNull(toString(properties.frameP95Ms)) > 33
      AND toFloat64OrNull(toString(properties.peerRttP95Ms)) > 150) AS both_slow_windows,
  sum(toFloat64OrZero(toString(properties.peerHostStalls))) AS browser_stalled_ticks,
  sum(toFloat64OrZero(toString(properties.roomDisconnects))) AS room_drops,
  sum(toFloat64OrZero(toString(properties.roomReconnects))) AS room_reconnects,
  max(toFloat64OrNull(toString(properties.roomReconnectMaxMs))) AS longest_reconnect_ms
FROM events
WHERE event = 'game health' AND properties.kind = 'transport'
  AND toFloat64OrZero(toString(properties.transportSchema)) = 1
  AND properties.gameEnvironment = 'dev'
  AND timestamp >= now() - INTERVAL 28 DAY
GROUP BY game, release, build, device, room_type, policy, seats
ORDER BY windows DESC LIMIT 500
