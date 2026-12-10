import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { clearAlbumCatalogCache } from '../features/albums/albums.service';

// jsdom 未实现 Radix Select 使用的 Pointer Capture 与滚动 API。
if (typeof HTMLElement !== 'undefined' && !HTMLElement.prototype.hasPointerCapture) {
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
}

if (typeof HTMLElement !== 'undefined' && !HTMLElement.prototype.scrollIntoView) {
  HTMLElement.prototype.scrollIntoView = vi.fn();
}

afterEach(() => {
  clearAlbumCatalogCache();
  vi.unstubAllGlobals();
  if (typeof window !== 'undefined') {
    window.localStorage.clear();
  }
});
