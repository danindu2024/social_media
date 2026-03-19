<?php
// api/employees.php — CRUD for supervisors/employees
require_once __DIR__ . '/../config.php';

$method = $_SERVER['REQUEST_METHOD'];
$db     = getDB();

switch ($method) {

    // ── GET: list all employees ───────────────────────
    case 'GET':
        $sql  = 'SELECT e.id, e.name, e.email, e.phone,
                        COUNT(m.id) AS member_count
                 FROM employees e
                 LEFT JOIN members m ON m.sup_name = e.name
                 GROUP BY e.id
                 ORDER BY e.name ASC';
        $rows = $db->query($sql)->fetchAll();
        foreach ($rows as &$r) $r['member_count'] = (int)$r['member_count'];
        jsonResponse($rows);
        break;

    // ── POST: add new employee ────────────────────────
    case 'POST':
        $b     = getBody();
        $name  = trim($b['name']  ?? '');
        $email = trim($b['email'] ?? '');
        $phone = trim($b['phone'] ?? '');

        if (!$name) jsonResponse(['error' => 'Name is required'], 422);

        try {
            $stmt = $db->prepare('INSERT INTO employees (name,email,phone) VALUES (?,?,?)');
            $stmt->execute([$name, $email ?: null, $phone ?: null]);
            $id = (int)$db->lastInsertId();
            jsonResponse(['id' => $id, 'name' => $name, 'email' => $email, 'phone' => $phone, 'member_count' => 0], 201);
        } catch (PDOException $e) {
            if ($e->getCode() == 23000) {
                jsonResponse(['error' => 'An employee with this name already exists'], 409);
            }
            throw $e;
        }
        break;

    // ── PUT: update an employee ───────────────────────
    case 'PUT':
        $id    = (int)($_GET['id'] ?? 0);
        if (!$id) jsonResponse(['error' => 'Missing id'], 422);

        $b        = getBody();
        $oldName  = trim($b['old_name'] ?? '');
        $name     = trim($b['name']     ?? '');
        $email    = trim($b['email']    ?? '');
        $phone    = trim($b['phone']    ?? '');

        if (!$name) jsonResponse(['error' => 'Name is required'], 422);

        try {
            $db->beginTransaction();
            // Update employee record
            $db->prepare('UPDATE employees SET name=?,email=?,phone=? WHERE id=?')
               ->execute([$name, $email ?: null, $phone ?: null, $id]);
            // If name changed, update sup_name on members too to keep them in sync
            if ($oldName && $oldName !== $name) {
                $db->prepare('UPDATE members SET sup_name=? WHERE sup_name=?')
                   ->execute([$name, $oldName]);
            }
            $db->commit();
            jsonResponse(['success' => true]);
        } catch (PDOException $e) {
            $db->rollBack();
            if ($e->getCode() == 23000) {
                jsonResponse(['error' => 'An employee with this name already exists'], 409);
            }
            throw $e;
        }
        break;

    // ── DELETE: remove an employee ────────────────────
    case 'DELETE':
        $id = (int)($_GET['id'] ?? 0);
        if (!$id) jsonResponse(['error' => 'Missing id'], 422);
        $db->prepare('DELETE FROM employees WHERE id=?')->execute([$id]);
        jsonResponse(['success' => true]);
        break;

    default:
        jsonResponse(['error' => 'Method not allowed'], 405);
}
