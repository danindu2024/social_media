<?php
// api/completions.php — Read/write daily task check state
require_once __DIR__ . '/../config.php';

$method = $_SERVER['REQUEST_METHOD'];
$db     = getDB();

switch ($method) {

    // ── GET ?date=YYYY-MM-DD ──────────────────────────
    // Returns all completion records for a given date as:
    // { member_id: { platform: { action: bool } } }
    case 'GET':
        $date = $_GET['date'] ?? date('Y-m-d');
        $stmt = $db->prepare(
            'SELECT tc.member_id, m.no, tc.platform, tc.action, tc.completed
             FROM task_completions tc
             JOIN members m ON m.id = tc.member_id
             WHERE tc.date = ?'
        );
        $stmt->execute([$date]);
        $rows = $stmt->fetchAll();

        // Build nested structure keyed by member `no` (matches original JS)
        $result = [];
        foreach ($rows as $r) {
            $no  = (int)$r['no'];
            $plt = $r['platform'];
            $act = $r['action'];
            if (!isset($result[$no]))        $result[$no] = [];
            if (!isset($result[$no][$plt]))  $result[$no][$plt] = [];
            $result[$no][$plt][$act] = (bool)$r['completed'];
        }
        jsonResponse($result);
        break;

    // ── POST: single or bulk upsert ───────────────────
    case 'POST':
        $b    = getBody();
        $bulk = isset($_GET['bulk']);

        if ($bulk) {
            // Payload: { date, checks: { no: { platform: { action: bool } } } }
            $date   = $b['date']   ?? date('Y-m-d');
            $checks = $b['checks'] ?? [];

            // Map no → member_id
            $stmt      = $db->query('SELECT id, no FROM members');
            $memberMap = [];
            foreach ($stmt->fetchAll() as $m) $memberMap[(int)$m['no']] = (int)$m['id'];

            $upsert = $db->prepare(
                'INSERT INTO task_completions (member_id, date, platform, action, completed)
                 VALUES (?,?,?,?,?)
                 ON DUPLICATE KEY UPDATE completed=VALUES(completed)'
            );
            $db->beginTransaction();
            foreach ($checks as $no => $plats) {
                $no       = (int)$no;
                $memberId = $memberMap[$no] ?? null;
                if (!$memberId) continue;
                foreach ($plats as $platform => $actions) {
                    foreach ($actions as $action => $done) {
                        $upsert->execute([$memberId, $date, $platform, $action, $done ? 1 : 0]);
                    }
                }
            }
            $db->commit();
            jsonResponse(['success' => true]);

        } else {
            // Single upsert: { no, date, platform, action, completed }
            $no       = (int)($b['no']       ?? 0);
            $date     = $b['date']            ?? date('Y-m-d');
            $platform = $b['platform']        ?? '';
            $action   = $b['action']          ?? '';
            $done     = isset($b['completed']) ? (bool)$b['completed'] : false;

            if (!$no || !$platform || !$action) {
                jsonResponse(['error' => 'no, platform, and action are required'], 422);
            }

            $s = $db->prepare('SELECT id FROM members WHERE no=?');
            $s->execute([$no]);
            $memberId = (int)($s->fetchColumn() ?: 0);

            if (!$memberId) jsonResponse(['error' => 'Member not found'], 404);

            $db->prepare(
                'INSERT INTO task_completions (member_id, date, platform, action, completed)
                 VALUES (?,?,?,?,?)
                 ON DUPLICATE KEY UPDATE completed=VALUES(completed)'
            )->execute([$memberId, $date, $platform, $action, $done ? 1 : 0]);

            jsonResponse(['success' => true]);
        }
        break;

    default:
        jsonResponse(['error' => 'Method not allowed'], 405);
}
