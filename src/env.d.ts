/// <reference types="vite/client" />
import type { AgyStudioApi } from './types/ipc';

declare global {
  interface Window {
    agyStudio: AgyStudioApi;
  }
}
