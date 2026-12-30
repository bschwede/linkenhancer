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

namespace Schwendinger\Webtrees\Module\LinkEnhancer;

use Fisharebest\Webtrees\I18N;
use Fisharebest\Webtrees\Webtrees;
use Schwendinger\Webtrees\Helpers\Functions;
use Schwendinger\Webtrees\Helpers\MoreI18N;
use Fisharebest\Webtrees\Registry;
use Fisharebest\Webtrees\Session;
use Fisharebest\Webtrees\Validator;
use Fisharebest\Webtrees\Module\AbstractModule;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Exception;

enum WebRessource
{
    case CssAndJs;
    case Css;
    case Js;
}

class LinkEnhancerUtils { // misc helper functions
    public const CACHE_TTL_1D = 86400;
    public const INLINE_CSS_MAX_BYTES = 500;

    /**
     * Wrapper for init javascript with try-catch-wrapper
     * 
     * @param string $docReadyJs  execute on document ready
     * @param string $initJs      execute directly
     * @return string
     */
    public static function getJavascriptWrapper(string $docReadyJs, string $initJs): string
    {
        $js = '';
        $js .= $initJs ? "try {{$initJs}} catch(e){console.error('LE-Mod Init Error:', e);}" : '';
        $js .= $docReadyJs ? "document.addEventListener('DOMContentLoaded', function(event) {try {{$docReadyJs}} catch(e){console.error('LE-Mod doc ready Init Error:', e);}});" : '';
        return $js ? "<script>$js</script>" : '';
    }

    /**
     * translate title items of the json string
     *
     * @return string
     */
    public static function getWthbLinksJsonStringTranslated(string $jsonString): string
    {
        $json = json_decode($jsonString, true);
        if (!$json) return '';
        
        $translation = self::getWthbLinksTranslations();

        $fnmap = function($item) use ($translation) {
            if ($item['title'] ?? false) {
                $item['title'] = $translation[$item['title']] ?? false ? $translation[$item['title']] : $item['title'];
            }
            return $item;
        };

        $result = json_encode(array_map($fnmap, $json));
        return ($result ? $result : $jsonString);
    }


    /**
     * array of I18N strings needed for by javascript routines
     *
     * @return array<string, string>
     */
    public static function getWthbLinksTranslations(): array
    {
        // see also: LinkEnhancerModule::STD_WTHB_LINKS_JSON
        return [
            "webtrees FAQ"                       => I18N::translate('webtrees FAQ'),
            "webtrees Forum"                     => I18N::translate('webtrees Forum'),
            "webtrees Forum - ask a question (account necessary)" => I18N::translate('webtrees Forum') . ' - ' . I18N::translate('ask a question (account necessary)'),
            "CompGen Discourse"                  => I18N::translate('CompGen Discourse'),
            "CompGen Discourse - ask a question (account necessary)" => I18N::translate('CompGen Discourse') . ' - ' . I18N::translate('ask a question (account necessary)'),
            "GitHub - webtrees issues"           => I18N::translate('GitHub - webtrees issues'),
            "GitHub - webtrees related projects" => I18N::translate('GitHub - webtrees related projects'),
        ];
    }

    /**
     * array of I18N strings needed by javascript routines
     *
     * @return array<string, string>
     */
    public static function getJsI18N(string $component, AbstractModule $module): array
    {
        return match(strtolower($component)) {
            'mde' => [
                    // MDE
                    'bold'             => /*I18N: JS MDE */ I18N::translate('bold'),
                    'italic'           => /*I18N: JS MDE */ I18N::translate('italic'),
                    'strikethrough'    => /*I18N: JS MDE */ I18N::translate('strikethrough'),
                    'format as code'   => /*I18N: JS MDE */ I18N::translate('format as code'),
                    'highlight'        => /*I18N: JS MDE */ I18N::translate('highlight'),
                    'Level 1 heading'  => /*I18N: JS MDE */ I18N::translate('Level %s heading', '1'),
                    'Bulleted list'    => /*I18N: JS MDE */ I18N::translate('Bulleted list'),
                    'Numbered list'    => /*I18N: JS MDE */ I18N::translate('Numbered list'),
                    'quote'            => /*I18N: JS MDE blockquote */ I18N::translate('quote'),
                    'Insert link'      => /*I18N: JS MDE */ I18N::translate('Insert link'),
                    'Insert image'     => /*I18N: JS MDE */ I18N::translate('Insert image'),
                    'Edit link reference' => /*I18N: JS MDE ref dialog title (edit mode) */ I18N::translate('Edit link reference'),
                    'Edit image reference' => /*I18N: JS MDE ref dialog title (edit mode) */ I18N::translate('Edit image reference'),
                    'hr'               => /*I18N: JS MDE */ I18N::translate('Horizontal rule'),
                    'Undo'             => /*I18N: JS MDE */ I18N::translate('Undo'),
                    'Redo'             => /*I18N: JS MDE */ I18N::translate('Redo'),
                    'Help'             => MoreI18N::xlate('Help'),
                    'Link destination' => /*I18N: JS MDE */ I18N::translate('Link destination'),
                    'Insert table'     => /*I18N: JS MDE */ I18N::translate('Insert table'),
                    'queryTableCnR'    => /*I18N: JS MDE */ I18N::translate('How many columns and rows should the table have (input: [number] [number])?'),
                    'paste flat'       => /*I18N: JS MDE */ I18N::translate('Paste (flatten lines)'),
                    'paste markdown'   => /*I18N: JS MDE */ I18N::translate('Paste as Markdown'),
                    // reference dialog (link + image)
                    'Link text'        => /*I18N: JS MDE ref dialog */ I18N::translate('Link text'),
                    'Link format'      => /*I18N: JS MDE ref dialog (radiogroup aria-label) */ I18N::translate('Link format'),
                    'Image source'     => /*I18N: JS MDE ref dialog (radiogroup aria-label) */ I18N::translate('Image source'),
                    'Plain URL'        => /*I18N: JS MDE ref dialog */ I18N::translate('Plain URL'),
                    'Enhanced (webtrees)' => /*I18N: JS MDE ref dialog */ I18N::translate('Enhanced (webtrees link)'),
                    'Add target'       => /*I18N: JS MDE ref dialog */ I18N::translate('Add target'),
                    'Additional key=value pairs (raw)' => /*I18N: JS MDE ref dialog */ I18N::translate('Additional key=value pairs (raw)'),
                    'Auto'             => /*I18N: JS MDE ref dialog */ I18N::translate('Auto'),
                    'Reference (%s)'      => /*I18N: JS MDE ref dialog - %s = target-specific term, substituted in JS (XREF / UID) */ I18N::translate('Reference (%s)', '%s'),
                    'Tree'             => /*I18N: JS MDE ref dialog */ MoreI18N::xlate('Tree'),
                    'Record type'      => /*I18N: JS MDE ref dialog */ I18N::translate('Record type'),
                    'Alt text'         => /*I18N: JS MDE ref dialog */ I18N::translate('Alt text'),
                    'GEDCOM Media'     => /*I18N: JS MDE ref dialog */ I18N::translate('GEDCOM Media'),
                    'Public file (relative path)' => /*I18N: JS MDE ref dialog */ I18N::translate('Public file (relative path)'),
                    'Standard (URL)'    => /*I18N: JS MDE ref dialog */ I18N::translate('Standard (URL)'),
                    'Relative path'    => /*I18N: JS MDE ref dialog */ I18N::translate('Relative path'),
                    'Width'            => /*I18N: JS MDE ref dialog */ I18N::translate('Width'),
                    'Height'           => /*I18N: JS MDE ref dialog */ MoreI18N::xlate('Height'),
                    'CSS classes (space-separated)' => /*I18N: JS MDE ref dialog */ I18N::translate('CSS classes (space-separated)'),
                    'Image #'           => /*I18N: JS MDE ref dialog - 1-based index of the media object's image */ I18N::translate('Image #'),
                    'No object was found with this identifier. The value is kept as-is.' => /*I18N: JS MDE ref dialog - picker, unresolvable reference */ I18N::translate('No object was found with this identifier. The value is kept as-is.'),
                    'Identifier'         => /*I18N: JS MDE ref dialog - picker, XREF/UID choice (radiogroup aria-label) */ I18N::translate('Identifier'),
                    'Look up identifier' => /*I18N: JS MDE ref dialog - picker, exact lookup button (label/aria-label) */ I18N::translate('Look up identifier'),
                    'Title'            => /*I18N: JS MDE ref dialog */ MoreI18N::xlate('Title'),
                    'Insert'           => /*I18N: JS MDE ref dialog */ I18N::translate('Insert'),
                    'Cancel'           => /*I18N: JS MDE ref dialog */ MoreI18N::xlate('cancel'),
                    'Fields marked with * are required' => /*I18N: JS MDE ref dialog */ I18N::translate('Fields marked with * are required'),
                ],

            'le' => [
                    // enhanced links 
                    'cross-reference'  => /*I18N: JS enhanced link */ I18N::translate('Cross-reference'),
                    'oofb'             => /*I18N: JS enhanced link, %s name of location */ I18N::translate('Online Local heritage book of %s at CompGen', '%s'),
                    'gov'              => /*I18N: JS enhanced link */ I18N::translate('Historic Geo Information System (GOV)'),
                    'gedbas'           => /*I18N: JS enhanced link */ I18N::translate('GEDBAS (Genealogical Database - collected personal data)'),
                    'www'              => /*I18N: JS enhanced link */ I18N::translate('wer-wir-waren.at'),
                    'ewp'              => /*I18N: JS enhanced link */ I18N::translate('Residents database - Family research in West Prussia'),
                    'Interactive tree' => MoreI18N::xlate('Interactive tree'),
                    'syntax error'     => /*I18N: JS enhanced link */ I18N::translate('Syntax error'),
                    'param error'      => /*I18N: JS enhanced link */ I18N::translate('Unknown parameter keys'),
                    'wt-help1'         => /*I18N: JS enhanced link wt1 - %s=rectypes*/ I18N::translate('standard link to note (available record types: %s) with XREF in active tree', '%s'),
                    'wt-help2'         => /*I18N: JS enhanced link wt2 */ I18N::translate('link to record type individual with XREF from "othertree" and also link to'),
                    'wt-help3'         => /*I18N: JS enhanced link wt3 */ I18N::translate('link to record without given record type - access via redirect url'),
                    'osm-help1'        => /*I18N: JS enhanced link osm1 */ I18N::translate('zoom/lat/lon for locating map'),
                    'osm-help2'        => /*I18N: JS enhanced link osm2 */ I18N::translate('same as before with additional marker'),
                    'osm-help3'        => /*I18N: JS enhanced link osm3 */ I18N::translate('show also node/way/relation, see also'),
                    'osm-help4'        => /*I18N: JS enhanced link osm4 */ I18N::translate('show also node/way/relation - alternative notation'),
                    'ofb-help1'        => /*I18N: JS enhanced link ofb1 */ I18N::translate('link to Online Local heritage book at CompGen with given uid'),
                    'wp-help1'         => /*I18N: JS enhanced link wp1 */ I18N::translate('open the article in the german wikipedia'),
                    'wp-help2'         => /*I18N: JS enhanced link wp2 */ I18N::translate('open the english version of the article'),
                    'wp-help3'         => /*I18N: JS enhanced link wp3 */ I18N::translate('you can address every subdomain instance of wikipedia.org'),
                    'mw-help-curid'    => /*I18N: JS enhanced link wp4 - address by stable page id*/ I18N::translate('address the page by its stable page ID (survives renaming)'),
                    'mw-help-oldid'    => /*I18N: JS enhanced link wp5 - address by revision id*/ I18N::translate('address the article by revision ID (freezes a given state)'),
                    'mw-help-diff'     => /*I18N: JS enhanced link wp6 - show a diff*/ I18N::translate('show a diff (one revision vs. its predecessor, or two revisions)'),
                    'gw-help1'         => /*I18N: JS enhanced link gw1 */ I18N::translate('open the article in the GenWiki'),
                    'open-person-dataset' => /*I18N: JS enhanced link */ I18N::translate('open a person record'),
                    'gedbas-help1'     => /*I18N: JS enhanced link gedbas1 */ I18N::translate('open person record with given number'),
                    'gedbas-help2'     => /*I18N: JS enhanced link gedbas2 */ I18N::translate('open person record with UID'),
                    'gedbas-help3'     => /*I18N: JS enhanced link gedbas3 */ I18N::translate('open person record with UID') . ' (' . I18N::translate('without database number') . ')',
                    'des-vl'           => I18N::translate('Data Entry System (DES)') . ' - ' . I18N::translate('Casualty lists'),
                    'gov-help1'        => /*I18N: JS enhanced link gov1 */ I18N::translate('open object record'),
                    'ak-help1'         => /*I18N: JS enhanced link ak1 */ I18N::translate('open the article in the Altes Köln Wiki'),
                ],
            
            'wthb' => [
                    'help_title_wthb'   => I18N::translate('Webtrees manual'),
                    'help_title_ext'    => MoreI18N::xlate('Help'),
                    'cfg_title'         => /*I18N: wthb link user setting title */ I18N::translate('Webtrees manual link - user setting'),
                    'tocnsearch'        => I18N::translate("Full-text search") . ' / ' . I18N::translate('Table of contents'),
                    'wtcorehelp'        => I18N::translate("webtrees help topics (included)"),
                    'startpage'         => I18N::translate("start page"),
                    'tocFilter'         => I18N::translate("Search…"),
                    'tocFilterClear'    => I18N::translate("Clear filter"),
                ],
            
            'img' => [
                    'limitheight'   => I18N::translate('Limit cell height'),
                ],
            
            default => []
        };
    }

    /**
     * Markdown examples for help screen
     *
     * @param string $base_url
     * @return array<int, array{md: string, html: string, out?: string}>
     */
    public static function getMarkdownHelpExamples(
        string $base_url, 
        bool $mdext_active = false,
        bool $mdext_highlight_active = false,
        bool $mdext_strike_active = false,
        bool $mdext_dl_active = false,
        bool $mdext_fn_active = false
    ): array
    {
        $public_url = $base_url . '/public/apple-touch-icon.png';

        $tablemarkup = "<table>\n  "
            . "<tr>\n    <th class=\"left\">Title 1</th>\n    <th class=\"center\">Title 2</th>\n    <th class=\"right\">Title 3</th>\n  </tr>\n  <tr>\n    "
            . "<td class=\"left\">Text 1</td>\n    <td class=\"center\">Text 2</td>\n    <td class=\"right\">Text 3</td>\n  </tr>\n</table>";
        $mdsyntax = [
            [
                'md' => '*' . I18N::translate('italic') . '*',
                'html' => '<em>' . I18N::translate('italic') . '</em>'
            ],
            [
                'md' => '**' . I18N::translate('bold') . '**',
                'html' => '<strong>' . I18N::translate('bold') . '</strong>'
            ],
            [
                'md' => '`' . I18N::translate('format as code') . '`',
                'html' => '<code>' . I18N::translate('format as code') . '</code>'
            ]
        ];
        if ($mdext_active && $mdext_strike_active) {
            array_push($mdsyntax,
                [
                    'md' => '~~' . I18N::translate('strikethrough') . '~~',
                    'html' => '<del>' . I18N::translate('strikethrough') . '</del>'
                ],
            );
        }
        if ($mdext_active && $mdext_highlight_active) {
            array_push(
                $mdsyntax,
                [
                    'md' => '==' . I18N::translate('highlight') . '==',
                    'html' => '<mark>' . I18N::translate('highlight') . '</mark>'
                ],
            );
        }
        array_push($mdsyntax,
            [
                'md' => '# ' . I18N::translate('Level %s heading', '1'),
                'html' => '<h1>' . I18N::translate('Level %s heading', '1') . '</h1>'
            ],
            [
                'md' => '## ' . I18N::translate('Level %s heading', '2') . "\n\n"
                    . I18N::translate('and so on until level %s', '6'),
                'html' => '<h2>' . I18N::translate('Level %s heading', '2') . '</h2>'
            ],
            [
                'md' => str_repeat('- ' . I18N::translate('Bulleted list') . "\n", 2),
                'html' => "<ul>\n" . str_repeat('  <li>' . I18N::translate('Bulleted list') . "</li>\n", 2) . '</ul>'
            ],
            [
                'md' => str_repeat('1. ' . I18N::translate('Numbered list') . "\n", 2),
                'html' => "<ol>\n" . str_repeat('  <li>' . I18N::translate('Numbered list') . "</li>\n", 2) . '</ol>'
            ]
        );
        if ($mdext_active && $mdext_dl_active) {
            array_push($mdsyntax,
                [
                    'md' => I18N::translate('Term') . "\n: "
                        . MoreI18N::xlate('Definition'),
                    'html' => "<dl>\n  <dt>" . I18N::translate('Term') . "</dt>\n  <dd>" 
                        . MoreI18N::xlate('Definition') . "</dd>\n</dl>"
                ]
            );
        }
        if ($mdext_active && $mdext_fn_active) {
            array_push($mdsyntax,
                [
                    'md' => I18N::translate('Text with a footnote reference') . "[^note1]\n\n[^note1]: " . I18N::translate('Footnote text'),
                    'html' => "<p>" . I18N::translate('Text with a footnote reference') . "<sup id=\"fnref_note1__\"><a class=\"footnote-ref\" href=\"#\">1</a></sup></p>\n\n<div class=\"footnotes\"><hr>\n<ol>\n  <li id=\"fn_note1__\" class=\"footnote\"><p>" . I18N::translate('Footnote text') . " <a class=\"footnote-backref\" href=\"#\">↩</a></p></li>\n</ol></div>"
                ]
            );
        }
        array_push($mdsyntax,
            [
                'md' => '[' . I18N::translate('Insert link') . '](#anchor)',
                'html' => '<a href="#anchor">' . I18N::translate('Insert link') . '</a>'
            ],
            [
                'md' => '![' . I18N::translate('Insert image') . '](webtrees.png)',
                'html' => '<img src="webtrees.png" alt="' . I18N::translate('Insert image') . '" />',
                'out' => '<img src="' . $public_url . '" width="100">'
            ],
            [
                'md' => I18N::translate('Horizontal rule') . "\n\n---",
                'html' => I18N::translate('Horizontal rule') . "\n<hr>"
            ],
            [
                'md' => I18N::translate('Insert table') . "\n\n|Title 1  | Title 2 |  Title 3|\n|:----    |  :---:  |     ---:|\n|Text 1   |  Text2  |    Text3|\n",
                'html' => $tablemarkup,
                'out' => '<div class="md-example">' . $tablemarkup . '</div>'
            ],
            [
                'md' => '> ' . I18N::translate('quote'),
                'html' => '<blockquote>' . I18N::translate('quote') . "</blockquote>"
            ]
        );
        return $mdsyntax;
    }


    /**
     * returns informations for active route of current request; needed for context help
     *
     * @param ServerRequestInterface|null $request
     *
     * @return array<string, mixed>
     */
    public static function getActiveRoute(ServerRequestInterface|null $request = null): array
    {
        $request ??= Registry::container()->get(ServerRequestInterface::class);

        $route = $request->getAttribute('route');
        if (!$route) {
            return [];
        }

        $info = Functions::describeRoute($route);

        $info['handler_key'] = Functions::canonicalHandlerKey($info['handler']);

        if (Functions::wtIsAtLeast2_3()) {
            // 2.3: matched route tokens live on the request (Router middleware), not on the route
            $info['attr'] = Functions::routeParams($route, $request);
        }

        return $info;
    }


    /**
     * is it a request for an admin backend page
     *
     * @param ServerRequestInterface $request
     * @return bool
     */
    public static function isAdminPage(ServerRequestInterface|null $request = null): bool
    {
        if (!$request) {
            $request = Registry::container()->get(ServerRequestInterface::class);
        }

        $activeRouteInfo = self::getActiveRoute($request);

        if (array_key_exists('path', $activeRouteInfo)
            && array_key_exists('extras', $activeRouteInfo)
        ) {
            $action = strtolower(($request->getAttribute('action') ?? ''));
            return (str_starts_with($activeRouteInfo['path'], '/admin') 
            || str_contains($activeRouteInfo['extras'], 'AuthAdministrator')
            || (str_contains($activeRouteInfo['extras'], 'AuthManager') && !str_contains($activeRouteInfo['path'], '/tree-page-'))
            || (str_starts_with($activeRouteInfo['path'], '/module') && str_starts_with($action, 'admin')));
        }
        return false;
    }


    /**
     * include bundle-{infix}.min.[css|js] from ressource folder depending on given bundle shortcuts
     * css files smaler than 500 Bytes are included directly, otherwise per link- and script-tag (js)
     * @param AbstractModule $module   methods assetUrl (ModuleCustomTrait) and resourcesFolder (AbstractModule) are used
     * @param array<int, string> $bundleShortcuts
     * @return string
     */
    public static function getIncludeWebressourceString(AbstractModule $module, array $bundleShortcuts, WebRessource $resType): string
    {
        if (!$bundleShortcuts) {
            return '';
        }
        $includeRes = '';
        asort($bundleShortcuts);
        $bundleShortcutsCss = match ($resType) { //array_filter($bundleShortcuts, function ($var) { return $var !== 'wthb'; }); // wthb support - only js
                WebRessource::Js => null,
                default => $bundleShortcuts
        };
        $bundleShortcutsJs = match ($resType) { //array_filter($bundleShortcuts, fn($var) => $var !== 'img'); // markdown image support - only css
                WebRessource::Css => null,
                default => $bundleShortcuts
        };

        // CSS
        if ($bundleShortcutsCss) {
            $infix = implode("-", $bundleShortcutsCss);
            $assetFile = $module->resourcesFolder() . "css/bundle-{$infix}.min.css";
            if (file_exists($assetFile)) {
                if (filesize($assetFile) > self::INLINE_CSS_MAX_BYTES) {
                    $includeRes .= '<link rel="stylesheet" type="text/css" href="' . $module->assetUrl("css/bundle-{$infix}.min.css") . '">';
                } else {
                    $includeRes .= '<style>' . file_get_contents($assetFile) . '</style>';
                }
            }
        }

        // Javascript
        if ($bundleShortcutsJs) {
            $infix = implode("-", $bundleShortcutsJs);
            $includeRes .= '<script src="' . $module->assetUrl("js/bundle-{$infix}.min.js") . '"></script>';
        }
        return $includeRes;
    }


    /** @return array<string, string> */
    public static function getSearchEngines(): array
    {
        // key   = Displayname without whitespaces, in lower case prepended with 'icon-' it's the css class name for background icon to be displayed
        // value = search engine url, append search terms uriencoded
        return [
            'GenWiki' => 'https://wiki.genealogy.net/index.php?title=Spezial%3ASuche&profile=advanced&fulltext=1&ns0=1&ns6=1&search=%22Webtrees+Handbuch%22+',
            'Startpage' => 'https://www.startpage.com/do/search?query=site:wiki.genealogy.net+"Webtrees%20Handbuch"+AND+',
            'Ecosia' => 'https://www.ecosia.org/search?q=site%3Agenealogy.net%20%22webtrees%20handbuch%22%20AND%20',
            'mojeek' => 'https://www.mojeek.com/search?q=inurl%3Agenealogy.net+%22Webtrees+Handbuch%22+',
            'Qwant' => 'https://www.qwant.com/?t=web&q=site%3Awiki.genealogy.net+%22Webtrees+Handbuch%22+AND+',
            'Perplexity' => 'https://www.perplexity.ai/search/?q=site:wiki.genealogy.net%20inurl:%22Webtrees%20Handbuch%22+',
            'DuckDuckGo' => 'https://duckduckgo.com/?q=site:wiki.genealogy.net+inurl:"Webtrees%20Handbuch"+',
            'Google' => 'https://www.google.com/search?q=site:wiki.genealogy.net+"webtrees+Handbuch"+AND+',
        ];
    }

    /**
     * checks if language set in request is the same as set in I18N. if they are different, sets request language in I18N.
     * @param ServerRequestInterface $request
     *
     * @return string   previous language tag or empty string if the same
     */    
    public static function checkRequestLanguage(ServerRequestInterface $request):string {
        $language_session = Session::get('language');
        $language = Validator::attributes($request)->string('language', $language_session);
        $prev_language_tag = '';
        if (
            preg_match('/^[a-z]{2}(?:-[a-zA-Z]{1,10})?$/', $language) // only accept codes like "de-DE"
            && I18N::languageTag() !== $language
        ) {
            try {
                $language_tag = I18N::languageTag();
                I18N::init($language);
                $prev_language_tag = $language_tag;
            } catch (Exception $e) { // language code not found - silently use session language
            }
        }
        return $prev_language_tag;
    }

    public static function getCachedResponse(string $content, bool $immutable = true):ResponseInterface {
        return response($content)
            ->withHeader('Cache-Control', 'public, max-age=' . self::CACHE_TTL_1D . ', immutable')
            ->withHeader('Expires', gmdate('D, d M Y H:i:s', time() + self::CACHE_TTL_1D) . ' GMT') // force caching for Firefox
            ->withHeader('ETag', md5($content));
    }


    public static function insertNoYesInlineRadiobuttons(string $id, string $value): string
    {
        return view('components/radios-inline', [
            'id' => $id,
            'name' => $id,
            'options' => [
                MoreI18N::xlate('no'),
                MoreI18N::xlate('yes')
            ],
            'selected' => (int) $value
        ]);
    }    
}