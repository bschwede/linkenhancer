<?php

declare(strict_types=1);

/*
 * webtrees - linkenhancer (custom module)
 *
 * Copyright (C) 2026 Bernd Schwendinger
 *
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program; If not, see <https://www.gnu.org/licenses/>.
 */

namespace Schwendinger\Webtrees\Module\LinkEnhancer\Services;

/**
 * Parse and classify the "#@id=@…@" media reference (an XREF or a UID).
 *
 * Pure helpers shared by the image renderer and the record/media list handlers
 * - no Registry/DB - so they are unit-testable standalone (see tests/).
 */
final class MediaId
{
    /**
     * Parse a "#@id=@…@" style media reference value into the bare id (an XREF
     * or a UID), or null when the value is not a well-formed @…@ reference.
     * The character set admits XREFs and hyphenated UUIDs (Phase-2 UID parity).
     */
    public static function parse(string $id_value): ?string
    {
        if (preg_match('/^@([A-Za-z0-9][A-Za-z0-9._-]*)@$/', $id_value, $m)) {
            return $m[1];
        }
        return null;
    }

    /**
     * Classify a bare media id by length and the UID feature flag into the
     * resolution mode: 'xref' (shorter than $uid_min_length), 'uid' (long id +
     * feature on) or 'uid-disabled' (long id + feature off).
     *
     * @param int $uid_min_length threshold for "UID-like"; production passes
     *                            IdResolver::UID_MIN_LENGTH explicitly (the
     *                            default mirrors it, for standalone testing).
     */
    public static function mode(string $id, bool $uid_active, int $uid_min_length = 18): string
    {
        return strlen($id) < $uid_min_length
            ? 'xref'
            : ($uid_active ? 'uid' : 'uid-disabled');
    }
}
