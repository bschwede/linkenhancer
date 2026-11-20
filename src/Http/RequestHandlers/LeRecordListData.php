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

namespace Schwendinger\Webtrees\Module\LinkEnhancer\Http\RequestHandlers;

use Fisharebest\Webtrees\Auth;
use Fisharebest\Webtrees\DB;
use Fisharebest\Webtrees\GedcomRecord;
use Fisharebest\Webtrees\Http\Exceptions\HttpException;
use Fisharebest\Webtrees\Module\ModuleTabInterface;
use Fisharebest\Webtrees\Registry;
use Fisharebest\Webtrees\Validator;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\RequestHandlerInterface;
use Schwendinger\Webtrees\Helpers\ClassName;
use Schwendinger\Webtrees\Helpers\Functions;
use Schwendinger\Webtrees\Module\LinkEnhancer\LinkEnhancerModule;
use Schwendinger\Webtrees\Module\LinkEnhancer\Services\IdResolver;
use Schwendinger\Webtrees\Module\LinkEnhancer\Services\UidIndexService;
use Schwendinger\Webtrees\Module\LinkEnhancer\Services\XrefsService;

use function in_array;
use function response;
use function strtoupper;
use function trim;

/**
 * JSON data endpoint for the MDE object picker - a list of records of a given
 * GEDCOM type (INDI, FAM, SOUR, REPO, NOTE, ...) in the current tree.
 *
 * Route: /tree/{tree}/le-record-list
 *
 * Two modes (see plan 20261119_mde-objekt-picker-uid-paritaet, R11):
 *  - ?type=INDI&q=<search>  name search (LIKE over the raw GEDCOM), capped.
 *  - ?id=<xref-or-uid>      exact resolution via the shared IdResolver - an
 *                            empty result means "not resolvable" so the picker
 *                            can keep the typed value and mark it as such.
 *
 * Every returned record carries its UIDs (uidsForRecord) for the dialog's
 * XREF/UID choice. Only records the user may view are returned
 * (Auth::checkRecordAccess).
 */
final class LeRecordListData implements RequestHandlerInterface
{
    private const DEFAULT_LIMIT = 50;

    private const MAX_LIMIT = 100;

    public function handle(ServerRequestInterface $request): ResponseInterface
    {
        $tree = Validator::attributes($request)->tree();
        $user = Validator::attributes($request)->user();

        $module = Registry::container()->get(LinkEnhancerModule::class);
        $denied = ClassName::get(ClassName::EXCEPTION_HTTP_FORBIDDEN);
        if (!$module instanceof LinkEnhancerModule
            || !Functions::moduleAllowsUserAccess($module->accessLevel($tree, ModuleTabInterface::class), Auth::accessLevel($tree, $user))) {
            throw new $denied();
        }

        $params = Validator::queryParams($request);
        $type   = trim((string) $params->string('type', ''));
        $q      = trim((string) $params->string('q', ''));
        $id     = trim((string) $params->string('id', ''));
        $limit  = min(self::MAX_LIMIT, max(1, (int) $params->integer('limit', self::DEFAULT_LIMIT)));

        if ($id !== '') {
            // exact resolution (XREF or UID, bidirectional) - empty = not resolvable
            return response(['items' => $this->resolveId($id, $type, $tree, $denied)]);
        }

        return response(['items' => $this->search($type, $q, $tree, $limit)]);
    }

    /**
     * @return array<int, array{xref: string, name: string, rectype: string, uids: list<string>}>
     */
    private function resolveId(string $id, string $type, object $tree, string $denied): array
    {
        $items = [];
        foreach (IdResolver::candidates($id, $tree, (int) $tree->id()) as $cand) {
            $record = $cand['record'];
            $rectype = (string) $cand['rectype'];
            if ($type !== '' && strtoupper($rectype) !== strtoupper($type)) {
                continue;
            }
            $xref = $record->id();
            $items[] = [
                'xref'    => $xref,
                'name'    => $this->label($record, $xref),
                'rectype' => $rectype,
                'uids'    => UidIndexService::uidsForRecord((int) $record->file(), $xref),
            ];
        }
        return $items;
    }

    /**
     * @return array<int, array{xref: string, name: string, rectype: string, uids: list<string>}>
     */
    private function search(string $type, string $q, object $tree, int $limit): array
    {
        $tbl = XrefsService::GEDCOM_TABLES[strtoupper($type)] ?? null;
        if ($tbl === null && in_array(strtoupper($type), XrefsService::GEDCOM_OTHER_SUBTYPES, true)) {
            $tbl = XrefsService::GEDCOM_TABLES['OTHER'];
        }
        if ($tbl === null) {
            return [];
        }

        $p   = $tbl['prefix'];
        $pre = DB::prefix('');
        $query = DB::table($tbl['table'] . " AS {$p}")
            ->select("{$pre}{$p}.{$p}_id AS xref", "{$pre}{$p}.{$p}_file AS file")
            ->where("{$p}.{$p}_file", '=', (int) $tree->id());

        // NOTE/REPO/_LOC share the "other" table - restrict to the subtype
        if (in_array(strtoupper($type), XrefsService::GEDCOM_OTHER_SUBTYPES, true)) {
            $query->where("{$pre}o_type", '=', strtoupper($type));
        }
        if ($q !== '') {
            $query->where("{$p}.{$p}_gedcom", 'like', '%' . $q . '%');
        }

        $items = [];
        foreach ($query->limit($limit)->get() as $row) {
            $xref = (string) $row->xref;
            $record = Registry::gedcomRecordFactory()->make($xref, $tree);
            if (!$record instanceof GedcomRecord) {
                continue;
            }
            try {
                Auth::checkRecordAccess($record, false);
            } catch (HttpException) {
                continue;
            }
            $items[] = [
                'xref'    => $xref,
                'name'    => $this->label($record, $xref),
                'rectype' => (string) $record->tag(),
                'uids'    => UidIndexService::uidsForRecord((int) $row->file, $xref),
            ];
        }
        return $items;
    }

    private function label(GedcomRecord $record, string $xref): string
    {
        $name = (string) $record->fullName();
        return $name !== '' ? $name : $xref;
    }
}
