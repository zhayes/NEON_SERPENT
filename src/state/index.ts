/**
 * Public save-v1 surface. The engine must not import this barrel (or any file
 * under src/state); only the React shell and tests may.
 */
export * from './save-schema';
export * from './migrations';
export * from './persistence';
export * from './progression';
export * from './meta-store';