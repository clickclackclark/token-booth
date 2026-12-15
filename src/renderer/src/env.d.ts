import type { TokenBoothApi } from '../../preload';

declare global {
  interface Window {
    tokenBooth: TokenBoothApi;
  }
}
