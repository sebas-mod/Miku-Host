// Metro selecciona local-store.native.ts o local-store.web.ts por plataforma.
// Este barrel permite que TypeScript y ESLint resuelvan el módulo sin duplicar almacenamiento.
export * from "./local-store.native";
