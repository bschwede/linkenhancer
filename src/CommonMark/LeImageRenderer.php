<?php

declare(strict_types=1);

/*
 * base code taken from: vendor/league/commonmark/src/Extension/CommonMark/Renderer/Inline/ImageRenderer.php
 * This file is part of the league/commonmark package.
 *
 * (c) Colin O'Dell <colinodell@gmail.com>
 *
 * Original code based on the CommonMark JS reference parser (https://bitly.com/commonmark-js)
 *  - (c) John MacFarlane
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
------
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

//namespace League\CommonMark\Extension\CommonMark\Renderer\Inline;
namespace Schwendinger\Webtrees\Module\LinkEnhancer\CommonMark;

use Schwendinger\Webtrees\Module\LinkEnhancer\LinkEnhancerModule;
use Schwendinger\Webtrees\Module\LinkEnhancer\Services\IdResolver;
use Schwendinger\Webtrees\Module\LinkEnhancer\Services\MediaId;
use Fisharebest\Webtrees\Auth;
use Schwendinger\Webtrees\Helpers\ClassName;
use Fisharebest\Webtrees\I18N;
use Schwendinger\Webtrees\Helpers\MoreI18N;
use Fisharebest\Webtrees\Media;
use Fisharebest\Webtrees\MediaFile;
use Fisharebest\Webtrees\Registry;
use Fisharebest\Webtrees\Tree;
use Fisharebest\Webtrees\Validator;
use Fisharebest\Webtrees\Webtrees;
use Psr\Http\Message\ServerRequestInterface;
use League\CommonMark\Extension\CommonMark\Node\Inline\Image;
use League\CommonMark\Node\Inline\Newline;
use League\CommonMark\Node\Node;
use League\CommonMark\Node\NodeIterator;
use League\CommonMark\Node\StringContainerInterface;
use League\CommonMark\Renderer\ChildNodeRendererInterface;
use League\CommonMark\Renderer\NodeRendererInterface;
use League\CommonMark\Util\HtmlElement;
use League\CommonMark\Util\RegexHelper;
use League\CommonMark\Xml\XmlNodeRendererInterface;
use League\Config\ConfigurationAwareInterface;
use League\Config\ConfigurationInterface;

final class LeImageRenderer implements NodeRendererInterface, XmlNodeRendererInterface, ConfigurationAwareInterface
{
    private const DEFAULT_IMAGE_DIM = 200;

    /** @psalm-readonly-allow-private-mutation */
    private ConfigurationInterface $config;

    //+++
    private null|Tree $tree;

    private string $public_url;

    private LinkEnhancerModule $module;

    /** @var array<int, string> */
    private array $img_stdclassnames;

    private string $img_titleclassnames;

    private bool $open_in_new_tab;
    //+++

    public function __construct(LinkEnhancerModule $module, null|Tree $tree)
    {
        $this->module = $module;
        $this->img_stdclassnames = explode(' ', $this->module->getPref($this->module::PREF_MD_IMG_STDCLASS));
        $this->img_titleclassnames = $this->module->getPref($this->module::PREF_MD_IMG_TITLE_STDCLASS);
        $this->open_in_new_tab = $this->module->getPref($this->module::PREF_MD_IMG_OPEN_IN_NEW_TAB, true, true);

        $this->tree = $tree;

        $request = Registry::container()->get(ServerRequestInterface::class);
        $base_url = Validator::attributes($request)->string('base_url');
        $this->public_url = $base_url . '/public/';
    }

    /**
     * Find <img src="#@">-Tags and replace it with reference to corresponding media object in tree. Return html string.
     *
     * Syntax:
     * - wt Media   : ![img alt text](#@id=@XREF@&w=100&h=200&cname=css-classname1+css-classname2 "img title")
     * - Public-file: ![img alt text](#@public=relpath/file.jpg&w=100&h=200&cname=css-classname1+css-classname2 "img title")
     * 
     * @param array<string, string> $attrs
     * @return string
     */
    private function renderEnhancedImageSrc(array $attrs): string
    {
        if (! $this->tree instanceof Tree) { // on admin pages there is no tree parameter
            return '';
        }

        if (! preg_match('/^#@(.+)/', $attrs['src'], $imgmatch)) {
            return '';
        }

        // 1: src-value without hash marker
        $hashvalue = htmlspecialchars_decode($imgmatch[1]);

        parse_str($hashvalue, $params);

        $classnames = isset($params['cname']) ? explode(' ', urldecode($params['cname'])) : [];
        $classnames = array_values(array_filter(array_map(
            static fn (string $c): string => (string) preg_replace('/[^A-Za-z0-9_-]/', '', $c),
            $classnames
        )));
        $classnames = array_merge($classnames, $this->img_stdclassnames);
        $classnames = implode(' ', array_unique($classnames));

        if (!isset($params['id']) && !isset($params['public'])) {
            return view($this->module->name() . '::error-img-svg', [
                'text' => /*I18N: MD img error precondition */ I18N::translate("Neither a media object nor a file from the public directory was specified."),
                'classnames' => $classnames,
            ]);
        }
        if (isset($params['id']) && isset($params['public'])) {
            return view($this->module->name() . '::error-img-svg', [
                'text' => /*I18N: MD img error precondition */ I18N::translate("Only one media object OR one file from the public directory can be specified."),
                'classnames' => $classnames,
            ]);
        }

        $width = isset($params['w']) && preg_match('/^\d+$/', $params['w'], $match) ? intval($params['w']) : self::DEFAULT_IMAGE_DIM;
        $height = isset($params['h']) && preg_match('/^\d+$/', $params['h'], $match) ? intval($params['h']) : self::DEFAULT_IMAGE_DIM;

        if (isset($params['id'])) {
            //--- Media by XREF or UID (Phase-2 UID parity). alt_text and title are
            //    taken from the media object; in webtrees the media title is used
            //    for a[data-title] and img[alt]. A short id is resolved as an XREF
            //    (unchanged); a long id (>= IdResolver::UID_MIN_LENGTH) as a UID,
            //    only while the UID feature is enabled (PREF_UID_ACTIVE).
            $id = MediaId::parse($params['id']);
            if ($id !== null) {
                $record = null;
                $mode = MediaId::mode($id, (bool) $this->module->getPref($this->module::PREF_UID_ACTIVE, true), IdResolver::UID_MIN_LENGTH);
                if ($mode === 'xref') {
                    // short id -> XREF (unchanged behavior)
                    $record = Registry::mediaFactory()->make($id, $this->tree);
                } elseif ($mode === 'uid') {
                    // long id -> UID (DRY via the shared IdResolver)
                    foreach (IdResolver::candidates($id, $this->tree) as $cand) {
                        if ($cand['record'] instanceof Media) {
                            $record = $cand['record'];
                            break;
                        }
                    }
                } else { // uid-disabled
                    return view($this->module->name() . '::error-img-svg', [
                        'text' => /*I18N: MD img error uid disabled */ I18N::translate("UID lookup is disabled - reference the media by its XREF instead") . " - $id",
                        'classnames' => $classnames,
                    ]);
                }

                if ($record instanceof Media) {
                    $xref = $record->xref();
                    try {
                        $record = Auth::checkMediaAccess($record);
                    } catch (\Throwable $exception) {
                        if (ClassName::isInstanceOf($exception, ClassName::EXCEPTION_HTTP_FORBIDDEN)) {
                            return view($this->module->name() . '::error-img-svg', [
                                'text' => $exception->getMessage() . " - XREF $xref",
                                'classnames' => $classnames,
                            ]);
                        }
                        throw $exception;
                    }

                    // image index (1-based): select the Nth displayable (local) image -
                    // the same filter firstImageFile() uses. Omitted or 1 => first (unchanged).
                    $img_index = (isset($params['img']) && preg_match('/^[0-9]+$/', $params['img'])) ? (int) $params['img'] : 1;
                    $displayable = array_values($record->mediaFiles()
                        ->filter(static fn (MediaFile $mf): bool => $mf->isImage() && !$mf->isExternal())
                        ->all());
                    $media_file = $displayable[max($img_index, 1) - 1] ?? null;
                    if ($media_file instanceof MediaFile) {
                        return view($this->module->name() . '::md-img-media', [
                            'media_file' => $media_file,
                            'classnames' => $classnames,
                            'width' => $width,
                            'height' => $height,
                            'titleclassnames' => $this->img_titleclassnames,
                            'open_in_new_tab' => $this->open_in_new_tab,
                        ]);
                    }
                    $count = count($displayable);
                    $err = ($count === 0)
                        ? /*I18N: MD img error crossreference */ I18N::translate("There is no image file available for display.") . " - XREF $xref"
                        : /*I18N: MD img error index out of bounds, %d=index %d=count %s=xref */ I18N::translate("Image %d is not available (only %d) - XREF %s", (string) $img_index, (string) $count, $xref);
                    return view($this->module->name() . '::error-img-svg', [
                        'text' => $err,
                        'classnames' => $classnames,
                    ]);
                } else {
                    return view($this->module->name() . '::error-img-svg', [
                        'text' => MoreI18N::xlate('This media object does not exist or you do not have permission to view it.') . " - $id",
                        'classnames' => $classnames,
                    ]);
                }
            }
        } else {
            //--- public file - alt_text and title are used
            //    alt_text for a[data-title] and img[alt] and visible picture title,
            //    title for img[title]
            $title = $attrs['title'] ?? '';
            $alt_text = $attrs['alt'] ?? '';

            $public_relpath = $params['public'];
            $public_basedir = realpath(Webtrees::ROOT_DIR . 'public');
            if (!$public_basedir) { //(!file_exists($public_file))
                return view($this->module->name() . '::error-img-svg', [
                    'text' => /*I18N: MD img error public folder */ I18N::translate("The public folder does not exist."),
                    'classnames' => $classnames,
                ]);
            }

            $public_file = realpath($public_basedir . DIRECTORY_SEPARATOR . $public_relpath);

            if (!$public_file) { //(!file_exists($public_file))
                return view($this->module->name() . '::error-img-svg', [
                    'text' => /*I18N: MD img error public file, %s the relative filename */ I18N::translate("File ‘%s’ does not exist in the public folder", $public_relpath),
                    'classnames' => $classnames,
                ]);
            }

            if (!str_starts_with($public_file, $public_basedir . DIRECTORY_SEPARATOR)) {
                return view($this->module->name() . '::error-img-svg', [
                    'text' => /*I18N: MD img error public file */ I18N::translate("Only files within the public folder are supported") . " - '$public_relpath'",
                    'classnames' => $classnames,
                ]);
            }

            $public_type = mime_content_type($public_file);
            if (!strstr($public_type, 'image/')) {
                return view($this->module->name() . '::error-img-svg', [
                    'text' => /*I18N: MD img error public file, %s1=rel. filename, %s2=mimetype */ I18N::translate('File \'%1$s\' in the public folder is not an image but \'%2$s\'', $public_relpath, $public_type),
                    'classnames' => $classnames,
                ]);
            }

            return view($this->module->name() . '::md-img-public', [
                'public_url' => $this->public_url . $public_relpath,
                'mime_type' => $public_type,
                'classnames' => $classnames,
                'alt_text' => $alt_text,
                'title' => $title,
                'width' => $width,
                'height' => $height,
                'titleclassnames' => $this->img_titleclassnames,
            ]);
        }

        return '';
    }
    
    /**
     * @param Image $node
     *
     * {@inheritDoc}
     *
     * @psalm-suppress MoreSpecificImplementedParamType
     */
    public function render(Node $node, ChildNodeRendererInterface $childRenderer): string|\Stringable
    {
        Image::assertInstanceOf($node);

        $attrs = $node->data->get('attributes');

        $forbidUnsafeLinks = !$this->config->get('allow_unsafe_links');
        if ($forbidUnsafeLinks && RegexHelper::isLinkPotentiallyUnsafe($node->getUrl())) {
            $attrs['src'] = '';
        } else {
            $attrs['src'] = $node->getUrl();
        }

        $attrs['alt'] = $this->getAltText($node);

        if (($title = $node->getTitle()) !== null) {
            $attrs['title'] = $title;
        }

        $html = $this->renderEnhancedImageSrc($attrs);

        return $html !== '' ? $html : new HtmlElement('img', $attrs, '', true);
    }

    public function setConfiguration(ConfigurationInterface $configuration): void
    {
        $this->config = $configuration;
    }

    public function getXmlTagName(Node $node): string
    {
        return 'image';
    }

    /**
     * @param Image $node
     *
     * @return array<string, scalar>
     *
     * @psalm-suppress MoreSpecificImplementedParamType
     */
    public function getXmlAttributes(Node $node): array
    {
        Image::assertInstanceOf($node);

        return [
            'destination' => $node->getUrl(),
            'title' => $node->getTitle() ?? '',
        ];
    }

    private function getAltText(Image $node): string
    {
        $altText = '';

        foreach ((new NodeIterator($node)) as $n) {
            if ($n instanceof StringContainerInterface) {
                $altText .= $n->getLiteral();
            } elseif ($n instanceof Newline) {
                $altText .= "\n";
            }
        }

        return $altText;
    }
}
