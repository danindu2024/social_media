<?php
// api/members.php — CRUD for members
require_once __DIR__ . '/../config.php';

$method = $_SERVER['REQUEST_METHOD'];
$db     = getDB();

switch ($method) {

    // ── GET: list all members ─────────────────────────
    case 'GET':
        $sql  = 'SELECT id, no, name, occ, district, sup_name, phone FROM members ORDER BY no ASC';
        $stmt = $db->query($sql);
        $rows = $stmt->fetchAll();
        // Cast `no` to int for JS compatibility
        foreach ($rows as &$r) $r['no'] = (int)$r['no'];
        jsonResponse($rows);
        break;

    // ── POST: add new member ──────────────────────────
    case 'POST':
        $b = getBody();
        $name     = trim($b['name']     ?? '');
        $district = trim($b['district'] ?? '');
        $occ      = $b['occ']           ?? 'DO';
        $sup      = trim($b['sup_name'] ?? '');
        $phone    = trim($b['phone']    ?? '');

        if (!$name || !$district) {
            jsonResponse(['error' => 'Name and district are required'], 422);
        }

        // Auto-assign next `no`
        $maxNo = (int)$db->query('SELECT COALESCE(MAX(no),0) FROM members')->fetchColumn();
        $no    = $maxNo + 1;

        $stmt = $db->prepare('INSERT INTO members (no,name,occ,district,sup_name,phone) VALUES (?,?,?,?,?,?)');
        $stmt->execute([$no, $name, $occ, $district, $sup, $phone]);
        $id = (int)$db->lastInsertId();
        jsonResponse(['id' => $id, 'no' => $no, 'name' => $name, 'occ' => $occ,
                      'district' => $district, 'sup_name' => $sup, 'phone' => $phone], 201);
        break;

    // ── PUT: update a member ──────────────────────────
    case 'PUT':
        $id = (int)($_GET['id'] ?? 0);
        if (!$id) jsonResponse(['error' => 'Missing id'], 422);

        $b = getBody();
        $name     = trim($b['name']     ?? '');
        $district = trim($b['district'] ?? '');
        $occ      = $b['occ']           ?? 'DO';
        $sup      = trim($b['sup_name'] ?? '');
        $phone    = trim($b['phone']    ?? '');

        if (!$name || !$district) {
            jsonResponse(['error' => 'Name and district are required'], 422);
        }

        $stmt = $db->prepare('UPDATE members SET name=?,occ=?,district=?,sup_name=?,phone=? WHERE id=?');
        $stmt->execute([$name, $occ, $district, $sup, $phone, $id]);
        jsonResponse(['success' => true]);
        break;

    // ── DELETE: remove a member ───────────────────────
    case 'DELETE':
        $id = (int)($_GET['id'] ?? 0);
        if (!$id) jsonResponse(['error' => 'Missing id'], 422);
        $db->prepare('DELETE FROM members WHERE id=?')->execute([$id]);
        jsonResponse(['success' => true]);
        break;

    default:
        jsonResponse(['error' => 'Method not allowed'], 405);
}
