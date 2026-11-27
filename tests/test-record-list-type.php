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

// Standalone CLI test for the picker's type-mapping logic (typeToTag /
// tableSpecsForType) - the part of LeRecordListData that decides which GEDCOM
// tables a wt-type letter (or "auto") searches. No webtrees bootstrap, no DB.
//
// The real XrefsService pulls in the webtrees DB stack at load time and is not
// loadable standalone, so a minimal stub of the three constants it reads is
// defined here. The PSR request-handler interface is stubbed with the exact
// PSR-7 signature so LeRecordListData's `handle()` stays compatible.
// Run: php modules_v4/linkenhancer/tests/test-record-list-type.php

namespace Psr\Http\Message {
    interface ServerRequestInterface {}
    interface ResponseInterface {}
}

namespace Psr\Http\Server {
    interface RequestHandlerInterface {
        public function handle(\Psr\Http\Message\ServerRequestInterface $request): \Psr\Http\Message\ResponseInterface;
    }
}

namespace Schwendinger\Webtrees\Module\LinkEnhancer\Services {
    // Minimal stub - mirrors the real XrefsService constants the mapping reads.
    final class XrefsService {
        public const WT_TYPE_TAGS = [
            'i' => 'INDI', 'f' => 'FAM', 's' => 'SOUR', 'r' => 'REPO', 'n' => 'NOTE', 'l' => '_LOC',
        ];
        public const GEDCOM_TABLES = [
            'INDI'  => ['table' => 'individuals', 'prefix' => 'i', 'typestr' => "'INDI'"],
            'FAM'   => ['table' => 'families', 'prefix' => 'f', 'typestr' => "'FAM'"],
            'OBJE'  => ['table' => 'media', 'prefix' => 'm', 'typestr' => "'OBJE'"],
            'SOUR'  => ['table' => 'sources', 'prefix' => 's', 'typestr' => "'SOUR'"],
            'OTHER' => ['table' => 'other', 'prefix' => 'o', 'typestr' => '`o_type`'],
        ];
        public const GEDCOM_OTHER_SUBTYPES = ['NOTE', 'REPO', '_LOC'];
    }
}

namespace {
    if (PHP_SAPI !== 'cli') {
        http_response_code(403);
        exit('CLI only.');
    }

    require_once __DIR__ . '/../src/Http/RequestHandlers/LeRecordListData.php';

    use Schwendinger\Webtrees\Module\LinkEnhancer\Http\RequestHandlers\LeRecordListData;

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

    $ref = new ReflectionClass(LeRecordListData::class);
    $obj = $ref->newInstanceWithoutConstructor();
    $typeToTag = $ref->getMethod('typeToTag');
    $typeToTag->setAccessible(true);
    $specs = $ref->getMethod('tableSpecsForType');
    $specs->setAccessible(true);

    // --- typeToTag: wt-type letter -> GEDCOM tag (the core mismatch) ---
    check('letter i -> INDI', $typeToTag->invoke($obj, 'i'), 'INDI');
    check('letter f -> FAM', $typeToTag->invoke($obj, 'f'), 'FAM');
    check('letter s -> SOUR', $typeToTag->invoke($obj, 's'), 'SOUR');
    check('letter r -> REPO', $typeToTag->invoke($obj, 'r'), 'REPO');
    check('letter n -> NOTE', $typeToTag->invoke($obj, 'n'), 'NOTE');
    check('letter l -> _LOC', $typeToTag->invoke($obj, 'l'), '_LOC');
    check('uppercase letter I -> INDI', $typeToTag->invoke($obj, 'I'), 'INDI');
    check('empty (auto) -> empty', $typeToTag->invoke($obj, ''), '');
    check('tag passthrough INDI', $typeToTag->invoke($obj, 'INDI'), 'INDI');
    check('lower tag indi -> INDI', $typeToTag->invoke($obj, 'indi'), 'INDI');
    check('unknown garbage upper-cased', $typeToTag->invoke($obj, 'xx'), 'XX');

    // --- tableSpecsForType: a known tag -> a single table ---
    $ind = $specs->invoke($obj, 'INDI');
    check('INDI -> 1 spec', count($ind), 1);
    check('INDI table', $ind[0]['table'] ?? null, 'individuals');
    check('INDI prefix', $ind[0]['prefix'] ?? null, 'i');
    check('INDI no subtype', $ind[0]['subtypes'] ?? null, []);

    $repo = $specs->invoke($obj, 'REPO');
    check('REPO -> other table', $repo[0]['table'] ?? null, 'other');
    check('REPO subtype', $repo[0]['subtypes'] ?? null, ['REPO']);

    $loc = $specs->invoke($obj, '_LOC');
    check('_LOC -> other table', $loc[0]['table'] ?? null, 'other');
    check('_LOC subtype', $loc[0]['subtypes'] ?? null, ['_LOC']);

    $obje = $specs->invoke($obj, 'OBJE');
    check('OBJE -> media table (explicit tag)', $obje[0]['table'] ?? null, 'media');

    // --- tableSpecsForType: auto (empty / unknown) -> every picker class ---
    $auto = $specs->invoke($obj, '');
    $tables = array_column($auto, 'table');
    sort($tables);
    check('auto -> 4 tables', count($auto), 4);
    check('auto tables (no media)', $tables, ['families', 'individuals', 'other', 'sources']);
    $other = null;
    foreach ($auto as $s) {
        if ($s['table'] === 'other') {
            $other = $s;
        }
    }
    check('auto other has all 3 subtypes', $other['subtypes'] ?? null, ['REPO', 'NOTE', '_LOC']);

    $garbage = $specs->invoke($obj, 'NOTATAG');
    check('unknown tag falls back to auto (4 tables)', count($garbage), 4);

    echo "\n{$total} checks, {$failures} failure(s)\n";
    exit($failures === 0 ? 0 : 1);
}
