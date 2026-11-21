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
use Fisharebest\Webtrees\Http\Exceptions\HttpException;
use Fisharebest\Webtrees\Media;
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

use function response;
use function trim;

/**
 * JSON data endpoint for the MDE object picker - a list of media objects
 * (OBJE) in the current tree.
 *
 * Route: /tree/{tree}/le-media-list
 *
 * Two modes (see plan 20261119_mde-objekt-picker-uid-paritaet, R11):
 *  - ?q=<search>   name search (LIKE over the raw GEDCOM), capped.
 *  - ?id=<xref-or-uid>  exact resolution via the shared IdResolver, filtered
 *                        to Media - empty = "not resolvable".
 *
 * Each item carries its UIDs (for the XREF/UID choice) and, when the record
 * has displayable image files, the count (imgcount) for the optional image
 * index (plan 20261119_mde-objekt-picker-uid-paritaet, section 8). Only media
 * the user may view are returned (Auth::checkMediaAccess).
 */
final class LeMediaListData implements RequestHandlerInterface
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
        $q      = trim((string) $params->string('q', ''));
        $id     = trim((string) $params->string('id', ''));
        $limit  = min(self::MAX_LIMIT, max(1, (int) $params->integer('limit', self::DEFAULT_LIMIT)));

        if ($id !== '') {
            return response(['items' => $this->resolveId($id, $tree)]);
        }

        return response(['items' => $this->search($q, $tree, $limit)]);
    }

    /**
     * @return array<int, array{xref: string, name: string, uids: list<string>, imgcount: int}>
     */
    private function resolveId(string $id, object $tree): array
    {
        $items = [];
        foreach (IdResolver::candidates($id, $tree, (int) $tree->id()) as $cand) {
            $record = $cand['record'];
            if (!$record instanceof Media) {
                continue;
            }
            $xref = $record->xref();
            $items[] = [
                'xref'     => $xref,
                'name'     => $this->label($record, $xref),
                'uids'     => UidIndexService::uidsForRecord((int) $record->tree()->id(), $xref),
                'imgcount' => $this->imageCount($record),
            ];
        }
        return $items;
    }

    /**
     * @return array<int, array{xref: string, name: string, uids: list<string>, imgcount: int}>
     */
    private function search(string $q, object $tree, int $limit): array
    {
        $tbl = XrefsService::GEDCOM_TABLES['OBJE']; // media
        $p   = $tbl['prefix'];
        $pre = DB::prefix('');
        $query = DB::table($tbl['table'] . " AS {$p}")
            ->select("{$pre}{$p}.{$p}_id AS xref", "{$pre}{$p}.{$p}_file AS file")
            ->where("{$p}.{$p}_file", '=', (int) $tree->id());
        if ($q !== '') {
            $query->where("{$p}.{$p}_gedcom", 'like', '%' . $q . '%');
        }

        $items = [];
        foreach ($query->limit($limit)->get() as $row) {
            $xref = (string) $row->xref;
            $record = Registry::mediaFactory()->make($xref, $tree);
            if (!$record instanceof Media) {
                continue;
            }
            try {
                Auth::checkMediaAccess($record);
            } catch (HttpException) {
                continue;
            }
            $items[] = [
                'xref'     => $xref,
                'name'     => $this->label($record, $xref),
                'uids'     => UidIndexService::uidsForRecord((int) $row->file, $xref),
                'imgcount' => $this->imageCount($record),
            ];
        }
        return $items;
    }

    private function label(Media $record, string $xref): string
    {
        $title = (string) $record->fullName();
        if ($title !== '') {
            return strip_tags($title);
        }
        $file = (string) $record->firstImageFile()->filename();
        return $file !== '' ? strip_tags($file) : $xref;
    }

    /**
     * Number of displayable (local, image) files - the same filter the image
     * renderer uses (Media::firstImageFile). 0/1 means the image index is
     * irrelevant for the picker sub-selection.
     */
    private function imageCount(Media $record): int
    {
        return (int) $record->mediaFiles()
            ->filter(static fn (object $mf): bool => $mf instanceof \Fisharebest\Webtrees\MediaFile
                && $mf->isImage()
                && !$mf->isExternal())
            ->count();
    }
}
