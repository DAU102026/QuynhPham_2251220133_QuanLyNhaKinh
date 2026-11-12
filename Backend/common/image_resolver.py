"""
Utility to resolve and proxy image URLs for plant disease diagnosis.
Supports:
- Direct image URLs (jpg, png, webp, gif)
- Hotlink-protected images (via browser-like headers & Referer spoofing)
- Google Images redirect / query links (extracting 'imgurl')
- Article / Webpage URLs (automatically extracting og:image or main disease image)
"""
import io
import re
import logging
from typing import Optional, Tuple
from urllib.parse import urlparse, parse_qs, urljoin, unquote
from PIL import Image
import requests

logger = logging.getLogger(__name__)

DEFAULT_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
}

IMAGE_EXTENSIONS = ('.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tiff')
IGNORED_PATTERNS = ('logo', 'icon', 'avatar', 'banner-header', 'cta', 'favicon', 'badge', 'widget')


def clean_potential_image_url(url: str) -> str:
    """Extract actual image URL from wrapper/redirect links like Google Images."""
    if not url:
        return ""
    url = url.strip()

    # Google Images search link: https://www.google.com/imgres?imgurl=...
    if 'google.com/imgres' in url or 'google.com/url' in url:
        parsed = urlparse(url)
        qs = parse_qs(parsed.query)
        if 'imgurl' in qs and qs['imgurl']:
            return unquote(qs['imgurl'][0])
        if 'url' in qs and qs['url']:
            return unquote(qs['url'][0])

    return url


def verify_image_bytes(data: bytes) -> Optional[str]:
    """Verify raw bytes represent a valid image; returns MIME type or None."""
    if not data or len(data) < 32:
        return None
    try:
        img = Image.open(io.BytesIO(data))
        fmt = (img.format or "").upper()
        if fmt in ('JPEG', 'JPG'):
            return 'image/jpeg'
        if fmt == 'PNG':
            return 'image/png'
        if fmt == 'WEBP':
            return 'image/webp'
        if fmt in ('BMP', 'TIFF', 'GIF'):
            return f'image/{fmt.lower()}'
        return 'image/jpeg'
    except Exception:
        return None


def resolve_and_fetch_image(raw_url: str, timeout: int = 10) -> Tuple[Optional[str], Optional[bytes], Optional[str]]:
    """
    Given a URL (either direct image or webpage article):
    1. Resolve direct image source.
    2. Fetch bytes with proper anti-hotlinking headers.
    3. Return (resolved_url, image_bytes, content_type).
    """
    clean_url = clean_potential_image_url(raw_url)
    if not clean_url.startswith(('http://', 'https://')):
        # Check if user forgot protocol e.g. "ducthanhco.vn/..."
        if clean_url.startswith(('www.', 'ducthanhco', 'nongnghiep', 'cdn.')):
            clean_url = 'https://' + clean_url
        else:
            return None, None, None

    parsed_origin = urlparse(clean_url)
    custom_headers = dict(DEFAULT_HEADERS)
    custom_headers['Referer'] = f"{parsed_origin.scheme}://{parsed_origin.netloc}/"

    try:
        session = requests.Session()
        session.headers.update(custom_headers)

        resp = session.get(clean_url, timeout=timeout, allow_redirects=True)
        if resp.status_code >= 400:
            logger.warning(f"Failed to fetch {clean_url}: HTTP {resp.status_code}")
            return None, None, None

        content_type = resp.headers.get('Content-Type', '').lower()

        # Case 1: Direct Image Content
        if 'image/' in content_type or any(clean_url.lower().endswith(ext) for ext in IMAGE_EXTENSIONS):
            mime = verify_image_bytes(resp.content)
            if mime:
                return clean_url, resp.content, mime

        # Case 2: Webpage HTML - Extract representative plant/disease image
        html = resp.text
        found_img_url = None

        # 2a. OpenGraph Image: <meta property="og:image" content="..." />
        og_match = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']', html, re.I)
        if not og_match:
            og_match = re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']', html, re.I)

        if og_match:
            found_img_url = og_match.group(1).strip()

        # 2b. Twitter Image: <meta name="twitter:image" content="..." />
        if not found_img_url:
            tw_match = re.search(r'<meta[^>]+(?:name|property)=["\']twitter:image["\'][^>]+content=["\']([^"\']+)["\']', html, re.I)
            if tw_match:
                found_img_url = tw_match.group(1).strip()

        # 2c. Scrape <img> tags from content
        if not found_img_url:
            img_tags = re.findall(r'<img[^>]+src=["\']([^"\']+)["\']', html, re.I)
            for candidate in img_tags:
                candidate_lower = candidate.lower()
                if any(ext in candidate_lower for ext in IMAGE_EXTENSIONS):
                    if not any(ign in candidate_lower for ign in IGNORED_PATTERNS):
                        found_img_url = candidate.strip()
                        break

        if found_img_url:
            abs_url = urljoin(clean_url, found_img_url)
            img_resp = session.get(abs_url, timeout=timeout)
            if img_resp.status_code < 400:
                mime = verify_image_bytes(img_resp.content)
                if mime:
                    return abs_url, img_resp.content, mime

        # Fallback check on raw content if it was image despite HTML Content-Type header
        fallback_mime = verify_image_bytes(resp.content)
        if fallback_mime:
            return clean_url, resp.content, fallback_mime

    except Exception as e:
        logger.error(f"Error resolving image from {clean_url}: {e}")

    return None, None, None
