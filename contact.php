<?php
/* Speed Festival — formulaire de contact : reçoit la demande en JSON et l'envoie par e-mail.
   Destinataire : content/general.json → email_contact (jamais fourni par le visiteur). */
declare(strict_types=1);
require __DIR__ . '/admin/lib.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function reponse(array $data, int $code = 200): void { http_response_code($code); echo json_encode($data, JSON_UNESCAPED_UNICODE); exit; }

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') reponse(['erreur' => 'Méthode non autorisée.'], 405);

$d = json_decode((string) file_get_contents('php://input', false, null, 0, 20000), true);
if (!is_array($d)) reponse(['erreur' => 'Requête illisible.'], 400);

/* Piège à robots : ce champ est invisible pour les humains */
if (trim((string) ($d['site_web'] ?? '')) !== '') reponse(['ok' => true]);

function champ(array $d, string $k, int $max): string {
    $v = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', (string) ($d[$k] ?? '')) ?? '');
    return substr($v, 0, $max);
}
$prenom = champ($d, 'prenom', 80);
$nom = champ($d, 'nom', 80);
$email = champ($d, 'email', 120);
$tel = champ($d, 'tel', 25);
$message = champ($d, 'message', 4000);
$types = ['contact' => 'Contact', 'photo' => 'Photo', 'video' => 'Vidéo', 'presse' => 'Presse'];
$type = (string) ($d['type'] ?? 'contact');
if (!isset($types[$type])) $type = 'contact';

$manque = [];
if ($prenom === '') $manque[] = 'prénom';
if ($nom === '') $manque[] = 'nom';
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) $manque[] = 'e-mail valide';
if (!preg_match('/^[0-9 +().-]{6,25}$/', $tel)) $manque[] = 'téléphone';
if (strlen($message) < 5) $manque[] = 'message';
if ($manque) reponse(['erreur' => 'Il manque : ' . implode(', ', $manque) . '.'], 422);
foreach ([$prenom, $nom, $email] as $v) if (preg_match('/[\r\n]/', $v)) reponse(['erreur' => 'Caractères non autorisés.'], 422);

/* Limite anti-abus : 5 messages par heure et par adresse IP */
ensure_dirs();
$fichier = DATA_DIR . '/contact-envois.php';
$log = read_json($fichier, []);
$cle = hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . 'contact');
$recent = array_values(array_filter($log[$cle] ?? [], function ($t) { return $t > time() - 3600; }));
if (count($recent) >= 5) reponse(['erreur' => 'Trop de messages envoyés. Réessaie dans une heure ou écris-nous directement.'], 429);

$general = read_json(SITE_ROOT . '/content/general.json', []);
$dest = (string) ($general['email_contact'] ?? '');
if (!filter_var($dest, FILTER_VALIDATE_EMAIL)) $dest = 'contact@speedfestival.fr';

$hote = strtolower(preg_replace('/:\d+$/', '', (string) ($_SERVER['HTTP_HOST'] ?? 'speedfestival.fr')));
if (!preg_match('/^[a-z0-9.-]+\.[a-z]{2,}$/', $hote)) $hote = 'speedfestival.fr';
$hote = preg_replace('/^www\./', '', $hote);

$enc = function (string $s): string { return '=?UTF-8?B?' . base64_encode($s) . '?='; };
$sujet = $enc('[Site Speed] ' . $types[$type] . ' — ' . $prenom . ' ' . $nom);
$corps = "Nouvelle demande depuis le formulaire du site\r\n\r\n"
    . 'Type : ' . $types[$type] . "\r\n"
    . 'Prénom : ' . $prenom . "\r\n"
    . 'Nom : ' . $nom . "\r\n"
    . 'E-mail : ' . $email . "\r\n"
    . 'Téléphone : ' . $tel . "\r\n\r\n"
    . "Message :\r\n" . str_replace(["\r\n", "\r", "\n"], "\r\n", $message) . "\r\n";
$entetes = 'From: ' . $enc('Site Speed Festival') . ' <noreply@' . $hote . ">\r\n"
    . 'Reply-To: ' . $email . "\r\n"
    . "MIME-Version: 1.0\r\n"
    . "Content-Type: text/plain; charset=UTF-8\r\n"
    . "Content-Transfer-Encoding: 8bit\r\n";

if (!@mail($dest, $sujet, $corps, $entetes)) {
    /* repli : le navigateur ouvre la messagerie du visiteur avec le message prérempli */
    reponse(['erreur' => 'Envoi impossible pour le moment.', 'repli' => true], 502);
}

$recent[] = time();
$log[$cle] = $recent;
foreach ($log as $k => $ts) if (!array_filter($ts, function ($t) { return $t > time() - 3600; })) unset($log[$k]);
write_json($fichier, $log, true);
reponse(['ok' => true]);
