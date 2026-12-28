declare const __PREVIEW__: boolean;
declare const __VERSION__: string;
declare module 'virtual:licenses' {
  export const own: string;
  export const libraries: { name: string; version: string; license: string; text: string }[];
}
