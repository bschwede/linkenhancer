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
 * JSON data endpoint for the MDE object picker - a list of records in the
 * current tree, optionally restricted to one GEDCOM record type.
 *
 * Route: /tree/{tree}/le-record-list
 *
 * Two modes (see plan 20261119_mde-objekt-picker-uid-paritaet, R11):
 *  - ?type=<wt-type>&q=<search>  name search (LIKE over the raw GEDCOM), capped.
 *    type is the wt-type letter (i/f/s/r/n/l) or omitted for "auto" = every
 *    record class the picker offers (INDI, FAM, SOUR, NOTE, REPO, _LOC). Media
 *    are served by the separate le-media-list endpoint.
 *  - ?id=<xref-or-uid>           exact resolution via the shared IdResolver - an
 *    empty result means "not resolvable" so the picker can keep the typed value
 *    and mark it as such.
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

        // The picker sends the wt-type LETTER (i/f/s/r/n/l) or nothing (auto);
        // normalize it to the GEDCOM tag (INDI/FAM/SOUR/REPO/NOTE/_LOC, '' = auto).
        $tag = $this->typeToTag($type);

        if ($id !== '') {
            // exact resolution (XREF or UID, bidirectional) - empty = not resolvable
            return response(['items' => $this->resolveId($id, $tag, $tree)]);
        }

        return response(['items' => $this->search($tag, $q, $tree, $limit)]);
    }

    /**
     * @return array<int, array{xref: string, name: string, rectype: string, uids: list<string>}>
     */
    private function resolveId(string $id, string $tag, object $tree): array
    {
        $items = [];
        foreach (IdResolver::candidates($id, $tree, (int) $tree->id()) as $cand) {
            $record = $cand['record'];
            $rectype = (string) $cand['rectype'];
            if ($tag !== '' && strtoupper($rectype) !== $tag) {
                continue;
            }
            $xref = $record->xref();
            $items[] = [
                'xref'    => $xref,
                'name'    => $this->label($record, $xref),
                'rectype' => $rectype,
                'uids'    => UidIndexService::uidsForRecord((int) $record->tree()->id(), $xref),
            ];
        }
        return $items;
    }

    /**
     * @return array<int, array{xref: string, name: string, rectype: string, uids: list<string>}>
     */
    private function search(string $tag, string $q, object $tree, int $limit): array
    {
        $items = [];
        foreach ($this->tableSpecsForType($tag) as $spec) {
            $p = $spec['prefix'];
            $query = DB::table($spec['table'] . " AS {$p}")
                ->select("{$p}.{$p}_id AS xref", "{$p}.{$p}_file AS file")
                ->where("{$p}.{$p}_file", '=', (int) $tree->id());

            // NOTE/REPO/_LOC share the "other" table - restrict to the subtype(s)
            if ($spec['subtypes'] !== []) {
                $query->whereIn("o_type", $spec['subtypes']);
            }
            if ($q !== '') {
                $query->where("{$p}.{$p}_gedcom", 'like', '%' . $q . '%');
            }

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
            if (count($items) >= $limit) {
                break;
            }
        }
        return array_slice($items, 0, $limit);
    }

    /**
     * The wt-type letter (i/f/s/r/n/l) sent by the picker, mapped to its GEDCOM
     * tag (INDI/FAM/SOUR/REPO/NOTE/_LOC). A value that is already a tag (or any
     * other string) is passed through upper-cased.
     */
    private function typeToTag(string $type): string
    {
        $letter = strtolower($type);
        if (isset(XrefsService::WT_TYPE_TAGS[$letter])) {
            return XrefsService::WT_TYPE_TAGS[$letter];
        }
        return strtoupper($type);
    }

    /**
     * The GEDCOM tables to search for a (normalized) tag. A known tag narrows
     * the search to that one record class; anything else (empty = "auto", or an
     * unrecognized value) searches every record class the wt picker offers
     * (individuals, families, sources, notes, repositories, shared places).
     * Media (OBJE) are deliberately excluded - they use the separate le-media-
     * list endpoint. NOTE/REPO/_LOC share the "other" table and collapse into a
     * single query with an o_type IN (...) filter.
     *
     * @return array<int, array{table: string, prefix: string, subtypes: list<string>}>
     */
    private function tableSpecsForType(string $tag): array
    {
        $tag = strtoupper(trim($tag));
        $known = isset(XrefsService::GEDCOM_TABLES[$tag]) || in_array($tag, XrefsService::GEDCOM_OTHER_SUBTYPES, true);
        $tags = $known ? [$tag] : array_values(XrefsService::WT_TYPE_TAGS);

        $byTable = [];
        foreach ($tags as $t) {
            if (isset(XrefsService::GEDCOM_TABLES[$t])) {
                $def = XrefsService::GEDCOM_TABLES[$t];
                $byTable[$def['table']] ??= ['table' => $def['table'], 'prefix' => $def['prefix'], 'subtypes' => []];
            } elseif (in_array($t, XrefsService::GEDCOM_OTHER_SUBTYPES, true)) {
                $def = XrefsService::GEDCOM_TABLES['OTHER'];
                $byTable[$def['table']] ??= ['table' => $def['table'], 'prefix' => $def['prefix'], 'subtypes' => []];
                $byTable[$def['table']]['subtypes'][] = $t;
            }
        }
        /** @var array<string, array{table: string, prefix: string, subtypes: list<string>}> $byTable */
        return array_values($byTable);
    }

    private function label(GedcomRecord $record, string $xref): string
    {
        $name = (string) $record->fullName();
        return $name !== '' ? strip_tags($name) : $xref; //strip_tags because it is not rendered in picker list
    }
}
