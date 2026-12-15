/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public half of the web push key pair. Phone notifications stay hidden without it. */
  readonly VITE_VAPID_PUBLIC_KEY?: string;
}
