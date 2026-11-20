<?php

/*
 * webtrees - linkenhancer (custom module)
 *
 * Copyright (C) 2026 Bernd Schwendinger
 *
 * webtrees: online genealogy application
 * Copyright (C) 2026 webtrees development team.
 *
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program; If not, see <https://www.gnu.org/licenses/>.
 */

declare(strict_types=1);

// Standalone CLI test for the pure MediaId helpers (parse / mode) - no
// webtrees bootstrap, no DB.
// Run: php modules_v4/linkenhancer/tests/test-media-id.php

// Inline SAPI guard (deliberately without CliBootstrap, to stay standalone):
// modules_v4/ is inside the web root, so this file is reachable by URL.
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('CLI only.');
}

require_once __DIR__ . '/../src/Services/MediaId.php';

use Schwendinger\Webtrees\Module\LinkEnhancer\Services\MediaId;

$failures = 0;
$total    = 0;

function check(string $name, $actual, $expected): void {
    global $failures, $total;
    $total++;
    if ($actual === $expected) {
        echo "PASS  {$name}\n";
    } else {
        $failures++;
        echo "FAIL  {$name}\n";
        echo '  expected: ' . var_export($expected, true) . "\n";
        echo '  actual:   ' . var_export($actual, true) . "\n";
    }
}

// --- parse ---
check('P1 parse plain media XREF', MediaId::parse('@M1@'), 'M1');
check('P2 parse individual XREF', MediaId::parse('@I123@'), 'I123');
check('P3 parse UUID (hyphens)', MediaId::parse('@b43cd5ad-695c-4e1f-9c9d-25918d292256@'), 'b43cd5ad-695c-4e1f-9c9d-25918d292256');
check('P4 parse id with dots/dashes/underscore', MediaId::parse('@a.b-c_d@'), 'a.b-c_d');
check('P5 reject empty', MediaId::parse('@@'), null);
check('P6 reject missing closing @', MediaId::parse('@M1'), null);
check('P7 reject missing opening @', MediaId::parse('M1@'), null);
check('P8 reject leading underscore', MediaId::parse('@_foo@'), null);
check('P9 reject inner space', MediaId::parse('@M 1@'), null);
check('P10 reject slash', MediaId::parse('@a/b@'), null);

// --- mode ---
check('M1 short id -> xref', MediaId::mode('M1', true), 'xref');
check('M2 short id -> xref (uid flag irrelevant)', MediaId::mode('I1234567', false), 'xref');
check('M3 17 chars -> xref (below threshold)', MediaId::mode(str_repeat('a', 17), true), 'xref');
check('M4 18 chars + on -> uid', MediaId::mode(str_repeat('a', 18), true), 'uid');
check('M5 18 chars + off -> uid-disabled', MediaId::mode(str_repeat('a', 18), false), 'uid-disabled');
check('M6 real UUID + on -> uid', MediaId::mode('b43cd5ad-695c-4e1f-9c9d-25918d292256', true), 'uid');
check('M7 real UUID + off -> uid-disabled', MediaId::mode('b43cd5ad-695c-4e1f-9c9d-25918d292256', false), 'uid-disabled');
check('M8 explicit threshold (3 >= 2 -> uid)', MediaId::mode('abc', true, 2), 'uid');
check('M9 explicit threshold (3 >= 5 -> xref)', MediaId::mode('abc', true, 5), 'xref');

echo "\n{$total} tests, {$failures} failure(s)\n";
exit($failures === 0 ? 0 : 1);
