<?php
// api/report.php — Aggregated report for a given date
require_once __DIR__ . '/../config.php';

$db   = getDB();
$date = $_GET['date'] ?? date('Y-m-d');

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    jsonResponse(['error' => 'Method not allowed'], 405);
}

// All members + their completion count for the date
$stmt = $db->prepare(
    'SELECT m.id, m.no, m.name, m.occ, m.district, m.sup_name,
            COALESCE(SUM(tc.completed),0) AS done_count,
            SUM(CASE WHEN tc.platform="fb" AND tc.completed=1 THEN 1 ELSE 0 END) AS fb,
            SUM(CASE WHEN tc.platform="ig" AND tc.completed=1 THEN 1 ELSE 0 END) AS ig,
            SUM(CASE WHEN tc.platform="li" AND tc.completed=1 THEN 1 ELSE 0 END) AS li,
            SUM(CASE WHEN tc.platform="yt" AND tc.completed=1 THEN 1 ELSE 0 END) AS yt
     FROM members m
     LEFT JOIN task_completions tc ON tc.member_id = m.id AND tc.date = ?
     GROUP BY m.id
     ORDER BY m.no ASC'
);
$stmt->execute([$date]);
$members = $stmt->fetchAll();

// Aggregate totals
$totalFb = $totalIg = $totalLi = $totalYt = $fullCount = $partialCount = 0;
$supMap  = [];

foreach ($members as &$m) {
    $m['no']         = (int)$m['no'];
    $m['done_count'] = (int)$m['done_count'];
    $m['fb']         = (int)$m['fb'];
    $m['ig']         = (int)$m['ig'];
    $m['li']         = (int)$m['li'];
    $m['yt']         = (int)$m['yt'];

    $totalFb += $m['fb'];
    $totalIg += $m['ig'];
    $totalLi += $m['li'];
    $totalYt += $m['yt'];

    if ($m['done_count'] === 12) $fullCount++;
    elseif ($m['done_count'] > 0) $partialCount++;

    $sup = $m['sup_name'] ?: '—';
    if (!isset($supMap[$sup])) {
        $supMap[$sup] = ['name' => $sup, 'total' => 0, 'done' => 0, 'fb' => 0, 'ig' => 0, 'li' => 0, 'yt' => 0];
    }
    $supMap[$sup]['total']++;
    if ($m['done_count'] === 12) $supMap[$sup]['done']++;
    $supMap[$sup]['fb'] += $m['fb'];
    $supMap[$sup]['ig'] += $m['ig'];
    $supMap[$sup]['li'] += $m['li'];
    $supMap[$sup]['yt'] += $m['yt'];
}

// Sort supervisors by done count desc
usort($supMap, fn($a,$b) => $b['done'] - $a['done']);

jsonResponse([
    'date'     => $date,
    'totals'   => [
        'members'  => count($members),
        'full'     => $fullCount,
        'partial'  => $partialCount,
        'pending'  => count($members) - $fullCount - $partialCount,
        'fb'       => $totalFb,
        'ig'       => $totalIg,
        'li'       => $totalLi,
        'yt'       => $totalYt,
    ],
    'supervisors' => array_values($supMap),
    'members'     => $members,
]);
