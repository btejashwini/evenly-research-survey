/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SURVEY_MODE?: string;
  readonly VITE_SUBMIT_URL?: string;
  readonly VITE_ALLOW_LIVE_IN_DEV?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
