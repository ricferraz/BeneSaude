import { AppBrandIcons, CompanySettings } from '../types';

/**
 * Gera um hash curto determinístico (FNV-1a 32-bit em hex) para cache-busting de ícones e manifest.
 */
export function computeShortHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Deriva automaticamente o Nome Curto (ideal <= 12 caracteres para tela inicial)
 * a partir do Nome do Sistema quando o campo opcional não for preenchido.
 */
export function deriveAppShortName(systemName?: string, explicitShortName?: string): string {
  const custom = typeof explicitShortName === 'string' ? explicitShortName.trim() : '';
  if (custom.length > 0) {
    return custom.slice(0, 20);
  }

  const base = typeof systemName === 'string' ? systemName.trim() : '';
  if (!base) return 'Sistema';
  if (base.length <= 12) return base;

  const words = base.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'Sistema';

  let acc = '';
  for (const word of words) {
    const candidate = acc ? `${acc} ${word}` : word;
    if (candidate.length <= 12) {
      acc = candidate;
    } else {
      break;
    }
  }

  if (acc.length >= 2) {
    return acc;
  }

  return words[0].slice(0, 12);
}

/**
 * Valida se uma origem de imagem é segura (Data URI de imagem ou URL HTTP/HTTPS/relativa).
 */
export function isSafeImageSource(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;

  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[a-z0-9+/=\s]+$/i.test(trimmed)) {
    return true;
  }

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Renderiza uma imagem carregada em um canvas quadrado PNG com ajuste proporcional centralizado.
 */
function renderSquarePng(
  img: HTMLImageElement,
  size: number,
  paddingRatio: number,
  backgroundColor: string | null
): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contexto Canvas 2D indisponível.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (backgroundColor) {
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, size, size);
  } else {
    ctx.clearRect(0, 0, size, size);
  }

  const naturalWidth = img.naturalWidth || img.width || size;
  const naturalHeight = img.naturalHeight || img.height || size;
  const innerSize = size * (1 - paddingRatio * 2);
  const scale = Math.min(innerSize / naturalWidth, innerSize / naturalHeight);
  const drawWidth = naturalWidth * scale;
  const drawHeight = naturalHeight * scale;
  const offsetX = (size - drawWidth) / 2;
  const offsetY = (size - drawHeight) / 2;

  ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);
  return canvas.toDataURL('image/png');
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Falha ao carregar imagem para geração de ícones.'));
    img.src = src;
  });
}

/**
 * Converte um logotipo ou ícone enviado (PNG, JPG, WebP ou SVG) nas variantes quadradas PNG
 * exigidas por navegadores, iOS Safari (180px) e PWA (192px, 512px e maskable 512px).
 * Retorna null caso a URL externa bloqueie leitura via CORS.
 */
export async function generateBrandIconsFromSource(
  imageSource?: string | null
): Promise<AppBrandIcons | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const trimmed = typeof imageSource === 'string' ? imageSource.trim() : '';
  if (!trimmed || !isSafeImageSource(trimmed)) return null;

  try {
    const img = await loadImageElement(trimmed);
    const faviconPng = renderSquarePng(img, 64, 0.04, null);
    const appleTouchPng = renderSquarePng(img, 180, 0.08, '#ffffff');
    const icon192Png = renderSquarePng(img, 192, 0.06, null);
    const icon512Png = renderSquarePng(img, 512, 0.06, null);
    const maskable512Png = renderSquarePng(img, 512, 0.14, '#ffffff');

    const version = computeShortHash(`${icon192Png.length}:${icon192Png.slice(0, 512)}:${icon192Png.slice(-256)}`);

    return {
      version,
      faviconPng,
      appleTouchPng,
      icon192Png,
      icon512Png,
      maskable512Png,
    };
  } catch {
    return null;
  }
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string) {
  let meta = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute(attr, key);
    document.head.appendChild(meta);
  }
  if (meta.getAttribute('content') !== content) {
    meta.setAttribute('content', content);
  }
}

function upsertLinkTag(rel: string, href: string, extraAttrs?: Record<string, string>) {
  let link = document.head.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', rel);
    document.head.appendChild(link);
  }
  if (extraAttrs) {
    Object.entries(extraAttrs).forEach(([k, v]) => {
      if (v) link!.setAttribute(k, v);
      else link!.removeAttribute(k);
    });
  }
  if (link.getAttribute('href') !== href) {
    link.setAttribute('href', href);
  }
}

/**
 * Sincroniza ao vivo o título da aba, metatags iOS/OG, favicon e link do manifest PWA
 * com as configurações atuais do sistema.
 */
export function applyDocumentBranding(
  settings?: Partial<CompanySettings> | null,
  fallbackSystemName = 'Sistema de Gestão'
) {
  if (typeof document === 'undefined') return;

  const systemName = (settings?.systemName || '').trim() || fallbackSystemName;
  const shortName = deriveAppShortName(systemName, settings?.appShortName);
  const rawIconSource = (settings?.appIconUrl || '').trim() || (settings?.logoUrl || '').trim();
  const hasCustomIcon = Boolean(settings?.appIcons?.faviconPng || settings?.appIcons?.icon192Png || rawIconSource);

  const iconVersion =
    settings?.appIcons?.version ||
    (rawIconSource ? computeShortHash(rawIconSource.slice(0, 1024)) : 'default');
  const manifestVersion = computeShortHash(`${systemName}|${shortName}|${iconVersion}`);

  // 1. Título da aba do navegador (exclusivamente o Nome do Sistema configurado)
  if (document.title !== systemName) {
    document.title = systemName;
  }

  // 2. Metatags de aplicativo iOS e compartilhamento
  upsertMetaTag('name', 'apple-mobile-web-app-title', shortName);
  upsertMetaTag('property', 'og:title', systemName);
  upsertMetaTag('name', 'description', `Sistema de gestão ${systemName}`);
  upsertMetaTag('property', 'og:description', `Sistema de gestão ${systemName}`);

  // 3. Favicon da aba (atualização imediata com data URI quando disponível, ou rota dinâmica)
  if (settings?.appIcons?.faviconPng) {
    upsertLinkTag('icon', settings.appIcons.faviconPng, { type: 'image/png' });
  } else if (hasCustomIcon) {
    upsertLinkTag('icon', `/api/brand/icon/favicon.png?v=${iconVersion}`, { type: 'image/png' });
  } else {
    upsertLinkTag('icon', '/icon.svg', { type: 'image/svg+xml' });
  }

  // 4. Apple Touch Icon (180x180 PNG)
  const appleHref = hasCustomIcon
    ? `/api/brand/icon/apple-touch-icon.png?v=${iconVersion}`
    : '/apple-touch-icon.png';
  upsertLinkTag('apple-touch-icon', appleHref, { sizes: '180x180' });

  // 5. Link do manifest dinâmico com versionamento para sinalizar mudança ao navegador
  upsertLinkTag('manifest', `/manifest.json?v=${manifestVersion}`);
}
