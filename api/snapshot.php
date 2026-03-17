<?php
// api/snapshot.php — Save/read daily aggregated snapshots
require_once __DIR__ . '/../config.php';

$method = $_SERVER['REQUEST_METHOD'];
$db     = getDB();

switch ($method) {

    // ── GET: list snapshots (last 90 days) ────────────
    case 'GET':
        $stmt = $db->query(
            'SELECT date, fb_total, ig_total, li_total, yt_total, fully_completed, sup_data
             FROM daily_snapshots
             ORDER BY date DESC
             LIMIT 90'
        );
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['fb_total']        = (int)$r['fb_total'];
            $r['ig_total']        = (int)$r['ig_total'];
            $r['li_total']        = (int)$r['li_total'];
            $r['yt_total']        = (int)$r['yt_total'];
            $r['fully_completed'] = (int)$r['fully_completed'];
            $r['sup_data']        = $r['sup_data'] ? json_decode($r['sup_data'], true) : [];
        }
        jsonResponse($rows);
        break;

    // ── POST: save today's snapshot ───────────────────
    // Payload: { date, fb, ig, li, yt, full, supData }
    case 'POST':
        $b    = getBody();
        $date = $b['date']    ?? date('Y-m-d');
        $fb   = (int)($b['fb']   ?? 0);
        $ig   = (int)($b['ig']   ?? 0);
        $li   = (int)($b['li']   ?? 0);
        $yt   = (int)($b['yt']   ?? 0);
        $full = (int)($b['full'] ?? 0);
        $supData = json_encode($b['supData'] ?? []);

        $db->prepare(
            'INSERT INTO daily_snapshots (date, fb_total, ig_total, li_total, yt_total, fully_completed, sup_data)
             VALUES (?,?,?,?,?,?,?)
             ON DUPLICATE KEY UPDATE
               fb_total=VALUES(fb_total),
               ig_total=VALUES(ig_total),
               li_total=VALUES(li_total),
               yt_total=VALUES(yt_total),
               fully_completed=VALUES(fully_completed),
               sup_data=VALUES(sup_data)'
        )->execute([$date, $fb, $ig, $li, $yt, $full, $supData]);

        jsonResponse(['success' => true]);
        break;

    default:
        jsonResponse(['error' => 'Method not allowed'], 405);
}
