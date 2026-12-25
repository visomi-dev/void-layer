import { en } from './en';
import { es } from './es';

export type SiteLocale = 'en' | 'es';
export type SitePage = 'home' | 'architecture' | 'docs' | 'ui' | 'foundations' | 'blog';

export const repositoryUrl = 'https://github.com/visomi-dev/void-layer';
// The gateway serves the game on the same host.
export const playPath = '/play/';
const paths: Record<SitePage, string> = {
  home: '',
  architecture: 'architecture/',
  docs: 'docs/',
  ui: 'ui/',
  foundations: 'foundations/',
  blog: 'blog/',
};

export function sitePath(locale: SiteLocale, page: SitePage): string {
  return `/${locale}/${paths[page]}`;
}

export function isSiteLocale(value: string | undefined): value is SiteLocale {
  return value === 'en' || value === 'es';
}

export const siteCopy = { en, es } as const;
